/**
 * Dicey's tiny soft sounds, synthesised with WebAudio — no audio files.
 *
 * The context is created lazily on the first sound, and every sound is
 * deferred to the next task so the tap that triggered it paints first:
 * audio setup must never make a key feel laggy. Sound is a bonus, never
 * a blocker, so every failure is swallowed.
 */

let audioContext: AudioContext | null = null;

/** Returns the shared audio context, creating and resuming it if needed. */
function getAudioContext(): AudioContext | null {
  if (audioContext === null) {
    const AudioContextConstructor =
      window.AudioContext ??
      (window as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (AudioContextConstructor === undefined) return null;
    audioContext = new AudioContextConstructor();
  }
  if (audioContext.state === "suspended") {
    void audioContext.resume();
  }
  return audioContext;
}

/** Plays one short tone, starting `delaySeconds` from now. */
function playTone(
  frequency: number,
  durationSeconds: number,
  type: OscillatorType,
  gain: number,
  delaySeconds = 0,
): void {
  try {
    const context = getAudioContext();
    if (context === null) return;
    const startTime = context.currentTime + delaySeconds;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startTime);
    envelope.gain.setValueAtTime(0.0001, startTime);
    envelope.gain.exponentialRampToValueAtTime(gain, startTime + 0.012);
    envelope.gain.exponentialRampToValueAtTime(
      0.0001,
      startTime + durationSeconds,
    );
    oscillator.connect(envelope);
    envelope.connect(context.destination);
    oscillator.start(startTime);
    oscillator.stop(startTime + durationSeconds + 0.05);
  } catch {
    // Sound is a bonus, never a blocker.
  }
}

/** Runs a sound after the current tap has had a chance to paint. */
function playAfterPaint(play: () => void): void {
  window.setTimeout(play, 0);
}

/** Soft tap for a digit or erase key. */
export function playKeyTapSound(): void {
  playAfterPaint(() => playTone(620, 0.06, "triangle", 0.03));
}

/** Little rising arpeggio for a correct answer. */
export function playCorrectSound(): void {
  playAfterPaint(() => {
    playTone(523.25, 0.12, "sine", 0.06);
    playTone(659.25, 0.12, "sine", 0.06, 0.07);
    playTone(783.99, 0.2, "sine", 0.07, 0.14);
  });
}

/** Low buzz for a wrong answer. */
export function playWrongSound(): void {
  playAfterPaint(() => {
    playTone(196, 0.22, "sawtooth", 0.035);
    playTone(147, 0.28, "sawtooth", 0.03, 0.05);
  });
}
