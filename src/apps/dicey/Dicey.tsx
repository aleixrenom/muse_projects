import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { AppHeader } from "../../shared/components/AppHeader";
import {
  EraseIcon,
  RaceFlagIcon,
  SendIcon,
} from "../../shared/components/icons";
import { useTheme } from "../../shared/theme/ThemeProvider";
import {
  playCorrectSound,
  playKeyTapSound,
  playWrongSound,
} from "./diceySounds";
import "./dicey.css";

/** One sum to solve: a d20 roll plus a d10 roll. */
interface DiceySum {
  d20: number;
  d10: number;
}

/** The verdict shown after sending an answer, or `null` while typing. */
type Verdict = "correct" | "wrong" | null;

/** One sent answer in the recent-history list above the operation. */
interface HistoryEntry {
  /** Stable identity, so entries drift up instead of remounting. */
  id: number;
  /** Static text of the operation as sent, e.g. "14 + 7 = 20". */
  text: string;
  /** Green for correct, red for wrong. */
  verdict: Exclude<Verdict, null>;
}

/** How long the correct verdict stays on screen before the next sum. */
const CORRECT_VERDICT_MS = 1000;
/** How long the wrong verdict stays before the answer clears for a retry. */
const WRONG_VERDICT_MS = 750;
/** The largest possible answer is 20 + 10, so two digits always suffice. */
const MAX_ANSWER_DIGITS = 2;
/**
 * History entries kept in state, newest first. Three are visible; the
 * fourth is kept only while it fades out above them, so entries
 * disappear by drifting away rather than vanishing.
 */
const HISTORY_ENTRIES_KEPT = 4;
/**
 * Seconds allowed per attempt in timer mode. Fixed for now; a future
 * option may let the user change it.
 */
const TIMER_MS = 3000;
/** How long the race-flag "Go!" mark stays up when timer mode starts. */
const GO_MARK_MS = 700;

/** Keypad rows, top to bottom, as laid out on a calculator. */
const KEYPAD_ROWS: string[][] = [
  ["7", "8", "9"],
  ["4", "5", "6"],
  ["1", "2", "3"],
];

/** A random integer from `min` to `max`, both inclusive. */
function randomInteger(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

/** Rolls a fresh sum, avoiding an exact repeat of the previous one. */
function rollSum(previous: DiceySum | null): DiceySum {
  let next = { d20: randomInteger(1, 20), d10: randomInteger(1, 10) };
  let attempts = 0;
  while (
    previous !== null &&
    next.d20 === previous.d20 &&
    next.d10 === previous.d10 &&
    attempts < 12
  ) {
    next = { d20: randomInteger(1, 20), d10: randomInteger(1, 10) };
    attempts++;
  }
  return next;
}

/**
 * Dicey Sums: practise quick addition for TTRPG dice rolls.
 *
 * A d20 roll plus a d10 roll floats above a round-button keypad; type
 * the result and send it. Correct answers flash a green tick and move
 * on to the next sum; wrong answers shake with a red cross, clear, and
 * let you retry the same sum. Every send floats up immediately into a
 * faded history of the last three operations above the current one —
 * green if correct, red if wrong, showing the answer as typed, so a
 * retried operation can appear several times. No counters are shown —
 * the streak is tracked only so the feedback line can call it out.
 *
 * The operation is underlined, and the underline is secretly a timer
 * bar: clicking the operation starts timer mode with a race-flag
 * "Go!" mark and gives {@link TIMER_MS} per attempt, the bar shrinking
 * as time runs out. Sending an answer resets it for the next attempt,
 * starting only once that attempt is playable; running out counts as
 * a wrong answer, history entry and all. Clicking the operation again
 * stops timer mode immediately, leaving the typed answer untouched.
 * Physical keyboards work too: digits, Backspace and Enter.
 *
 * Keys act on pointer-down, not click, so every tap responds the moment
 * a finger lands — the preview this was ported from felt laggy on
 * mobile largely because feedback waited for pointer release, layered
 * backdrop blur over every key, and set up audio on the tap itself.
 */
export function Dicey() {
  const { isThemeDrawerOpen } = useTheme();
  const [sum, setSum] = useState<DiceySum>(() => rollSum(null));
  const [answer, setAnswer] = useState("");
  const [verdict, setVerdict] = useState<Verdict>(null);
  // Consecutive correct answers, for the feedback line only.
  const [streakCount, setStreakCount] = useState(0);
  // Bumped per sum so the equation's entrance animation replays each round.
  const [sumRound, setSumRound] = useState(0);
  // Bumped when Send is pressed with no answer, to replay the nudge.
  const [emptySendCount, setEmptySendCount] = useState(0);
  // Recent history, newest first; session-only, starts empty on reload.
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const nextHistoryIdRef = useRef(0);
  const verdictTimerRef = useRef<number | null>(null);
  // Timer mode: on/off, the "Go!" mark, and a counter bumped whenever a
  // timed attempt begins (restarts the bar animation and the timeout).
  const [timerMode, setTimerMode] = useState(false);
  const [showGoMark, setShowGoMark] = useState(false);
  const [timerAttempt, setTimerAttempt] = useState(0);
  const goTimerRef = useRef<number | null>(null);
  // Latest values for the timer timeout, which must not restart just
  // because the user typed a digit.
  const sumRef = useRef(sum);
  const answerRef = useRef(answer);
  const timerModeRef = useRef(timerMode);
  useEffect(() => {
    sumRef.current = sum;
    answerRef.current = answer;
    timerModeRef.current = timerMode;
  });

  const isLocked = verdict !== null;

  // Never leave a verdict timer running after the page goes away.
  useEffect(() => {
    return () => {
      if (verdictTimerRef.current !== null) {
        window.clearTimeout(verdictTimerRef.current);
      }
      if (goTimerRef.current !== null) {
        window.clearTimeout(goTimerRef.current);
      }
    };
  }, []);

  /** Appends a digit to the answer, replacing a lone leading zero. */
  const pressDigit = (digit: string) => {
    if (isLocked || answer.length >= MAX_ANSWER_DIGITS) return;
    setAnswer(answer === "0" ? digit : answer + digit);
    playKeyTapSound();
  };

  /** Deletes the last digit typed. */
  const eraseDigit = () => {
    if (isLocked || answer === "") return;
    setAnswer(answer.slice(0, -1));
    playKeyTapSound();
  };

  /** Moves on to a fresh sum after a correct answer. */
  const startNextSum = () => {
    setSum((previous) => rollSum(previous));
    setAnswer("");
    setVerdict(null);
    setEmptySendCount(0);
    setSumRound((round) => round + 1);
    // The reset timer starts now, with the full time to answer.
    if (timerModeRef.current) {
      setTimerAttempt((attempt) => attempt + 1);
    }
  };

  /** Clears a wrong answer so the same sum can be retried. */
  const clearAnswerForRetry = () => {
    setAnswer("");
    setVerdict(null);
    // The reset timer restarts for the retry, timeouts included.
    if (timerModeRef.current) {
      setTimerAttempt((attempt) => attempt + 1);
    }
  };

  /** Floats one operation up into the recent history. */
  const recordHistory = (
    text: string,
    entryVerdict: Exclude<Verdict, null>,
  ) => {
    const historyEntry: HistoryEntry = {
      id: nextHistoryIdRef.current++,
      text,
      verdict: entryVerdict,
    };
    setHistory((previous) =>
      [historyEntry, ...previous].slice(0, HISTORY_ENTRIES_KEPT),
    );
  };

  /** Applies a correct/wrong verdict: mark, streak, sound, next step. */
  const applyVerdict = (sentVerdict: Exclude<Verdict, null>) => {
    setShowGoMark(false);
    setVerdict(sentVerdict);
    if (sentVerdict === "correct") {
      setStreakCount((count) => count + 1);
      playCorrectSound();
      verdictTimerRef.current = window.setTimeout(
        startNextSum,
        CORRECT_VERDICT_MS,
      );
    } else {
      setStreakCount(0);
      playWrongSound();
      verdictTimerRef.current = window.setTimeout(
        clearAnswerForRetry,
        WRONG_VERDICT_MS,
      );
    }
  };

  /** Checks the typed answer against the sum. */
  const sendAnswer = () => {
    if (isLocked) return;
    if (answer === "") {
      setEmptySendCount((count) => count + 1);
      return;
    }
    const sentAnswer = Number.parseInt(answer, 10);
    const sentVerdict: Exclude<Verdict, null> =
      sentAnswer === sum.d20 + sum.d10 ? "correct" : "wrong";
    // Float the operation up into the history right away, alongside the
    // tick/cross, showing the answer exactly as sent.
    recordHistory(`${sum.d20} + ${sum.d10} = ${sentAnswer}`, sentVerdict);
    applyVerdict(sentVerdict);
  };

  /** Time ran out: counts as a wrong answer, digits and all. */
  const handleTimerTimeout = () => {
    const currentSum = sumRef.current;
    const typedAnswer = answerRef.current;
    recordHistory(
      `${currentSum.d20} + ${currentSum.d10} = ${typedAnswer === "" ? "?" : typedAnswer}`,
      "wrong",
    );
    applyVerdict("wrong");
  };

  // The countdown itself. Runs only while timer mode is on and an
  // attempt is playable; sending an answer clears it via the verdict.
  useEffect(() => {
    if (!timerMode || verdict !== null) return;
    const timeoutId = window.setTimeout(handleTimerTimeout, TIMER_MS);
    return () => window.clearTimeout(timeoutId);
    // handleTimerTimeout reads refs, so typing must not restart this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerMode, verdict, timerAttempt]);

  /**
   * Clicking the operation toggles timer mode. Starting shows the
   * race-flag "Go!" mark and begins the countdown immediately (or once
   * the current verdict clears); stopping is instant and quiet, and
   * leaves the typed answer exactly as written.
   */
  const toggleTimerMode = () => {
    if (timerMode) {
      setTimerMode(false);
      setShowGoMark(false);
      if (goTimerRef.current !== null) {
        window.clearTimeout(goTimerRef.current);
      }
      return;
    }
    setTimerMode(true);
    setShowGoMark(true);
    if (goTimerRef.current !== null) {
      window.clearTimeout(goTimerRef.current);
    }
    goTimerRef.current = window.setTimeout(
      () => setShowGoMark(false),
      GO_MARK_MS,
    );
    if (verdict === null) {
      setTimerAttempt((attempt) => attempt + 1);
    }
  };

  // Physical keyboard support. Re-registered on every render so the
  // handler always sees the current sum and answer; ignored while the
  // theme drawer is open, where keys belong to the drawer.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isThemeDrawerOpen) return;
      if (event.key >= "0" && event.key <= "9") {
        pressDigit(event.key);
      } else if (event.key === "Backspace") {
        event.preventDefault();
        eraseDigit();
      } else if (event.key === "Enter") {
        // Enter on a focused button already activates it natively;
        // handling it here too would send the answer twice.
        const target = event.target;
        if (target instanceof HTMLElement && target.closest("button")) return;
        sendAnswer();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  });

  const feedbackText =
    verdict === "correct"
      ? streakCount >= 3
        ? `Correct — ${streakCount} in a row!`
        : "Correct!"
      : verdict === "wrong"
        ? "Not quite — try again."
        : "";

  return (
    <div className="dicey-page">
      <div className="dicey-blob dicey-blob-a" aria-hidden="true" />
      <div className="dicey-blob dicey-blob-b" aria-hidden="true" />
      <div className="dicey-blob dicey-blob-c" aria-hidden="true" />
      <AppHeader appName="Dicey Sums" />

      <main className="dicey-main">
        <section
          className={`dicey-sum${verdict === null ? "" : ` ${verdict}`}`}
          aria-label={`What is ${sum.d20} plus ${sum.d10}?`}
        >
          <RecentHistory history={history} />

          {/* Clicking anywhere on the operation toggles timer mode.
              The stage is what the verdict and "Go!" marks centre on,
              so they land right on top of the equation. */}
          <button
            type="button"
            className="dicey-operation"
            aria-pressed={timerMode}
            aria-label={
              timerMode
                ? "Stop timer mode"
                : "Start timer mode: three seconds per answer"
            }
            onClick={toggleTimerMode}
          >
            <span className="dicey-operation-stage">
              {/* Keyed by round so the entrance animation replays per sum,
                  without the sum area remounting after a wrong verdict. */}
              <span key={sumRound} className="dicey-equation" aria-hidden="true">
                <span className="dicey-operand">{sum.d20}</span>
                <span className="dicey-operator">+</span>
                <span className="dicey-operand">{sum.d10}</span>
                <span className="dicey-operator">=</span>
                <span
                  key={emptySendCount}
                  className={
                    "dicey-answer-slot" +
                    (answer === "" ? " empty" : "") +
                    (emptySendCount > 0 ? " nudge" : "")
                  }
                >
                  {answer === "" ? "?" : answer}
                </span>
              </span>

              {verdict !== null && <VerdictMark verdict={verdict} />}
              {showGoMark && verdict === null && <GoMark />}
            </span>

            {/* The underline that was a timer bar all along: full when
                timer mode is off or a verdict is showing, shrinking
                right-to-left while an attempt is being timed. */}
            <span className="dicey-timer-bar" aria-hidden="true">
              <span
                key={timerAttempt}
                className={
                  "dicey-timer-bar-fill" +
                  (timerMode && verdict === null ? " running" : "")
                }
              />
            </span>
          </button>

          <p
            className={`dicey-feedback${verdict === null ? "" : ` ${verdict}`}`}
            aria-live="polite"
          >
            {feedbackText}
          </p>
        </section>

        <div className="dicey-keypad" role="group" aria-label="Number keypad">
          {KEYPAD_ROWS.flat().map((digit) => (
            <KeypadKey
              key={digit}
              label={digit}
              onPress={() => pressDigit(digit)}
            >
              {digit}
            </KeypadKey>
          ))}
          <KeypadKey
            label="Erase last digit"
            className="erase"
            onPress={eraseDigit}
          >
            <EraseIcon />
          </KeypadKey>
          <KeypadKey label="0" onPress={() => pressDigit("0")}>
            0
          </KeypadKey>
          <KeypadKey label="Send answer" className="send" onPress={sendAnswer}>
            <SendIcon />
          </KeypadKey>
        </div>
      </main>
    </div>
  );
}

/**
 * The faded recent-history list floating above the current operation.
 *
 * Entries are absolutely positioned by age — newest closest to the
 * operation, older ones higher and fainter — and CSS transitions on
 * transform and opacity make them drift upwards as new entries arrive.
 * The container always reserves three lines, so the operation and
 * keypad never jump as the history fills. Decorative for screen
 * readers: the feedback line already announces each verdict.
 */
function RecentHistory({ history }: { history: HistoryEntry[] }) {
  return (
    <div className="dicey-history" aria-hidden="true">
      {history.map((entry, age) => (
        <div
          key={entry.id}
          className={`dicey-history-entry ${entry.verdict} age-${age}`}
        >
          {entry.text}
        </div>
      ))}
    </div>
  );
}

/** The race-flag "Go!" mark that pops over the operation at timer start. */
function GoMark() {
  return (
    <span className="dicey-go" aria-hidden="true">
      <span className="dicey-go-badge">
        <RaceFlagIcon />
        Go!
      </span>
    </span>
  );
}

/** Props for {@link VerdictMark}. */
interface VerdictMarkProps {
  /** Which verdict to draw: a green tick or a red cross. */
  verdict: Exclude<Verdict, null>;
}

/** The big animated tick or cross that pops over the sum. */
function VerdictMark({ verdict }: VerdictMarkProps) {
  const markPath =
    verdict === "correct"
      ? "M30 52 L45 66 L72 36"
      : "M34 34 L66 66 M66 34 L34 66";
  return (
    <div className={`dicey-verdict ${verdict}`} aria-hidden="true">
      <svg viewBox="0 0 100 100">
        <circle className="dicey-verdict-ring" cx="50" cy="50" r="46" />
        <path className="dicey-verdict-mark" d={markPath} />
      </svg>
    </div>
  );
}

/** Props for {@link KeypadKey}. */
interface KeypadKeyProps {
  /** Accessible label; digit keys use the digit itself. */
  label: string;
  /** Extra class for the erase and send keys. */
  className?: string;
  /** What the key does when pressed. */
  onPress: () => void;
  /** Visible key face: a digit or an icon. */
  children: ReactNode;
}

/**
 * One keypad key. Acts on pointer-down so taps feel immediate, and on
 * click only when it came from the keyboard (`detail === 0`), so a
 * pointer press never fires twice.
 */
function KeypadKey({ label, className, onPress, children }: KeypadKeyProps) {
  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    onPress();
  };
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0) onPress();
  };
  return (
    <button
      type="button"
      className={`dicey-key${className === undefined ? "" : ` ${className}`}`}
      aria-label={label}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
    >
      {children}
    </button>
  );
}
