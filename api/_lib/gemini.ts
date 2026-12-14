/**
 * Server-only Gemini client for structured output.
 *
 * One job: send a prompt (optionally with an image) plus a JSON schema,
 * get back parsed JSON matching that schema. Receipt extraction and
 * the future grocery chatbot both build on this, so model choice,
 * error handling and env checks live in exactly one place.
 *
 * Required env: GEMINI_API_KEY. Optional: GEMINI_MODEL (primary,
 * defaults to a fast, cheap vision-capable model) and
 * GEMINI_FALLBACK_MODEL (retried once when the primary fails
 * transiently — e.g. "high demand" spikes; set it to an empty string
 * to disable the fallback).
 *
 * Never import this from browser code (`src/`): the API key must stay
 * on the server.
 */

// gemini-2.5-flash was retired for new users (2026-12); Google's
// error message pointed at this replacement.
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
// Stronger multimodal model, used only when the primary is busy or
// unreachable, so its higher cost rarely applies.
const DEFAULT_FALLBACK_MODEL = "gemini-3.8-flash";
const API_BASE = "https://generativelanguage.googleapis.com/v1beta";

// Two attempts must fit the 60s Vercel function budget alongside
// auth and validation, so each attempt gets its own timeout.
const ATTEMPT_TIMEOUT_MS = 25_000;

// Provider statuses worth one retry on another model. Auth and
// invalid-request errors (400/401/403/404) are excluded: they would
// fail identically, and a retired-model 404 must surface clearly
// instead of being masked by the fallback.
const TRANSIENT_STATUSES = new Set([429, 500, 502, 503, 504]);

/** An image to send alongside the prompt, base64-encoded. */
export interface GeminiImageInput {
  /** e.g. "image/jpeg" */
  mimeType: string;
  /** Base64 data without a data: prefix. */
  base64Data: string;
}

/** Options for {@link generateStructuredJson}. */
export interface StructuredJsonOptions {
  /** Instructions + input text for the model. */
  prompt: string;
  /** JSON schema the response must match (Gemini responseSchema). */
  responseSchema: Record<string, unknown>;
  /** Optional image, e.g. a receipt photo. */
  image?: GeminiImageInput;
  // No temperature/topP/topK options: gemini-3.5-flash-lite rejects
  // custom sampling parameters, so the model's defaults apply. The
  // fallback request is identical, sampling included.
}

/** Typed failure from the Gemini call, safe to surface to the client. */
export class GeminiError extends Error {
  readonly status: number;
  /** True when retrying on another model might succeed. */
  readonly transient: boolean;

  constructor(status: number, message: string, transient = false) {
    super(message);
    this.name = "GeminiError";
    this.status = status;
    this.transient = transient;
  }
}

function readApiKey(): string {
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey === undefined || apiKey === "") {
    throw new GeminiError(
      500,
      "Server is not configured: GEMINI_API_KEY is missing.",
    );
  }
  return apiKey;
}

interface ModelConfig {
  primary: string;
  /** Null when the fallback is disabled or equals the primary. */
  fallback: string | null;
}

function readModelConfig(): ModelConfig {
  const primary = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;
  const fallbackEnv = process.env.GEMINI_FALLBACK_MODEL;
  // Unset means "use the default fallback"; explicitly empty disables
  // it. (An empty GEMINI_MODEL, by contrast, just means the default
  // primary — .env.example ships it blank.)
  const fallback =
    fallbackEnv === undefined
      ? DEFAULT_FALLBACK_MODEL
      : fallbackEnv.trim() || null;
  return { primary, fallback: fallback === primary ? null : fallback };
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  error?: { message?: string };
}

/** One generateContent attempt against one model. */
async function requestStructuredJson<T>(
  apiKey: string,
  model: string,
  options: StructuredJsonOptions,
): Promise<T> {
  const parts: Array<Record<string, unknown>> = [{ text: options.prompt }];
  if (options.image !== undefined) {
    parts.push({
      inlineData: {
        mimeType: options.image.mimeType,
        data: options.image.base64Data,
      },
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
  let response: Response;
  try {
    response = await fetch(
      `${API_BASE}/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: options.responseSchema,
          },
        }),
        signal: controller.signal,
      },
    );
  } catch (error) {
    // Timeout (our abort) and network failures are transient: the
    // other model may well answer.
    const timedOut = error instanceof Error && error.name === "AbortError";
    throw new GeminiError(
      502,
      timedOut
        ? "Gemini took too long to respond. Please try again."
        : "Could not reach Gemini. Please try again.",
      true,
    );
  } finally {
    clearTimeout(timeout);
  }

  const payload = (await response.json().catch(() => ({}))) as GeminiResponse;
  if (!response.ok) {
    throw new GeminiError(
      502,
      payload.error?.message ?? `Gemini request failed (${response.status}).`,
      TRANSIENT_STATUSES.has(response.status),
    );
  }

  const text = payload.candidates?.[0]?.content?.parts
    ?.map((part) => part.text ?? "")
    .join("");
  if (text === undefined || text.trim() === "") {
    throw new GeminiError(502, "Gemini returned an empty response.");
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    throw new GeminiError(502, "Gemini returned invalid JSON.");
  }
}

/**
 * Asks Gemini for JSON matching `responseSchema` and returns it parsed.
 * If the primary model fails transiently (busy, rate-limited,
 * unreachable, timed out), the identical request is retried once on
 * the fallback model. Callers are responsible for validating the
 * shape further (the schema constrains the model, but the result is
 * still untrusted input).
 *
 * @throws {GeminiError} On missing env, HTTP failure, an empty/blocked
 *   response, or unparseable JSON.
 */
export async function generateStructuredJson<T>(
  options: StructuredJsonOptions,
): Promise<T> {
  const apiKey = readApiKey();
  const { primary, fallback } = readModelConfig();

  try {
    return await requestStructuredJson<T>(apiKey, primary, options);
  } catch (error) {
    if (!(error instanceof GeminiError) || !error.transient || !fallback) {
      throw error;
    }
    try {
      return await requestStructuredJson<T>(apiKey, fallback, options);
    } catch (fallbackError) {
      if (fallbackError instanceof GeminiError && fallbackError.transient) {
        throw new GeminiError(
          502,
          "Both Gemini models are busy or unavailable right now. " +
            "Please try again later.",
          true,
        );
      }
      // A non-transient fallback failure (e.g. retired model) is a
      // configuration problem: surface it as-is, naming the model.
      if (fallbackError instanceof GeminiError) {
        throw new GeminiError(
          fallbackError.status,
          `Fallback model ${fallback} failed: ${fallbackError.message}`,
        );
      }
      throw fallbackError;
    }
  }
}
