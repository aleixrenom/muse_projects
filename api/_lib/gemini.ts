/**
 * Server-only Gemini client for structured output.
 *
 * One job: send a prompt (optionally with a document) plus a JSON schema,
 * get back parsed JSON matching that schema. Receipt extraction and
 * the future grocery chatbot both build on this, so model choice,
 * error handling and env checks live in exactly one place.
 *
 * Required env: GEMINI_API_KEY. Optional model chain:
 * GEMINI_MODELS (comma-separated, tried in order), or the legacy
 * GEMINI_MODEL primary plus GEMINI_FALLBACK_MODEL (one model or a
 * comma-separated list; set empty to disable fallbacks). A model is
 * only skipped on transient failure (busy, rate-limited,
 * unreachable, timed out) — except that a broken *fallback* model
 * (e.g. retired, 404) is skipped too, while a broken primary
 * surfaces immediately so misconfiguration is not masked.
 *
 * Never import this from browser code (`src/`): the API key must stay
 * on the server.
 */

// gemini-2.5-flash was retired for new users (2026-12); Google's
// error message pointed at this replacement.
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
// Fallbacks, used only when earlier models are busy or
// unreachable. The second Flash-Lite comes next: it has its own
// free-tier quota pool (~500 requests/day vs ~20 for the Flash
// models), so it answers when they are exhausted. The stronger
// Flash models follow for quality when they have capacity.
const DEFAULT_FALLBACK_MODELS = [
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.6-flash",
];
const API_BASE = "https://generativelanguage.googleapis.com/v1beta";

// The whole chain must fit the 60s Vercel function budget alongside
// auth and validation. Each model gets an equal slice of the time
// remaining when its turn comes (so a slow first model cannot starve
// the fallbacks, and instant "busy" failures hand their slice on),
// and no single request runs longer than the cap.
export const MODEL_CHAIN_DEADLINE_MS = 50_000;
const ATTEMPT_TIMEOUT_CAP_MS = 20_000;
/** Below this much remaining time, another attempt is pointless. */
const MIN_ATTEMPT_MS = 750;

// Provider statuses worth one retry on another model. Auth and
// invalid-request errors (400/401/403/404) are excluded: they would
// fail identically, and a retired-model 404 must surface clearly
// instead of being masked by the fallback.
const TRANSIENT_STATUSES = new Set([429, 500, 502, 503, 504]);

/** A document (image or PDF) to send with the prompt, base64-encoded. */
export interface GeminiDocumentInput {
  /** e.g. "image/jpeg" or "application/pdf" */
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
  /** Optional document, e.g. a receipt photo or PDF. */
  document?: GeminiDocumentInput;
  // No temperature/topP/topK options: gemini-3.5-flash-lite rejects
  // custom sampling parameters, so the model's defaults apply. The
  // fallback request is identical, sampling included.
}

/** Why a Gemini attempt failed, for honest user-facing wording. */
export type GeminiErrorKind =
  | "busy"
  | "timeout"
  | "unreachable"
  | "unavailable"
  | "other";

/** Typed failure from the Gemini call, safe to surface to the client. */
export class GeminiError extends Error {
  readonly status: number;
  /** True when retrying on another model might succeed. */
  readonly transient: boolean;
  readonly kind: GeminiErrorKind;

  constructor(
    status: number,
    message: string,
    transient = false,
    kind: GeminiErrorKind = transient ? "busy" : "other",
  ) {
    super(message);
    this.name = "GeminiError";
    this.status = status;
    this.transient = transient;
    this.kind = kind;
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

/**
 * Parses a model chain from env. A comma-separated list variable
 * (e.g. GEMINI_MODELS) wins when set and non-empty. Otherwise the
 * legacy primary variable (or its default) heads the chain and the
 * legacy fallback variable supplies the rest: unset means the
 * default fallbacks, a value is one model or a comma-separated
 * list, and explicitly empty disables fallbacks. Duplicates are
 * dropped, order preserved.
 */
export function readModelChain(config: {
  listEnv: string;
  primaryEnv: string;
  fallbackEnv: string;
  defaultPrimary: string;
  defaultFallbacks: string[];
}): string[] {
  const splitList = (value: string): string[] =>
    value
      .split(",")
      .map((model) => model.trim())
      .filter((model) => model !== "");

  const listValue = process.env[config.listEnv];
  let chain: string[];
  if (listValue !== undefined && listValue.trim() !== "") {
    chain = splitList(listValue);
  } else {
    const primary =
      process.env[config.primaryEnv]?.trim() || config.defaultPrimary;
    const fallbackValue = process.env[config.fallbackEnv];
    const fallbacks =
      fallbackValue === undefined
        ? config.defaultFallbacks
        : splitList(fallbackValue);
    chain = [primary, ...fallbacks];
  }
  return [...new Set(chain)];
}

/** Extraction model chain; see {@link readModelChain}. */
function readExtractionModelChain(): string[] {
  return readModelChain({
    listEnv: "GEMINI_MODELS",
    primaryEnv: "GEMINI_MODEL",
    fallbackEnv: "GEMINI_FALLBACK_MODEL",
    defaultPrimary: DEFAULT_MODEL,
    defaultFallbacks: DEFAULT_FALLBACK_MODELS,
  });
}

/**
 * Timeout for one request inside a model's slice of the chain
 * deadline. Throws a transient timeout error when the slice is
 * already spent, so the chain moves on instead of starting a
 * request that cannot finish.
 */
export function attemptTimeoutMs(sliceDeadlineAt: number): number {
  const remaining = sliceDeadlineAt - Date.now();
  if (remaining < MIN_ATTEMPT_MS) {
    throw new GeminiError(
      502,
      "Gemini took too long to respond. Please try again.",
      true,
      "timeout",
    );
  }
  return Math.min(ATTEMPT_TIMEOUT_CAP_MS, remaining);
}

/** User-facing summary when every model in the chain failed. */
function chainFailureError(failures: GeminiError[]): GeminiError {
  const kinds = new Set(failures.map((failure) => failure.kind));
  const timedOut = kinds.has("timeout");
  const busy = kinds.has("busy");
  let message: string;
  if (timedOut && !busy && kinds.size === 1) {
    message =
      "Gemini models timed out before answering. Please try again.";
  } else if (busy && timedOut) {
    message =
      "Gemini models are busy or timed out right now. " +
      "Please try again later.";
  } else if (busy) {
    message =
      "All Gemini models are busy or unavailable right now. " +
      "Please try again later.";
  } else if (kinds.has("unreachable") && kinds.size === 1) {
    message = "Could not reach Gemini. Please try again.";
  } else {
    message =
      "Gemini models are unavailable right now. Please try again later.";
  }
  return new GeminiError(502, message, true, timedOut ? "timeout" : "busy");
}

/**
 * Runs `attempt` against each model in order until one succeeds.
 * Each model gets an equal slice of the time left until
 * `deadlineAt`; `attempt` receives its slice deadline and must
 * bound its requests with {@link attemptTimeoutMs}. Transient
 * failures move to the next model. A non-transient failure of the
 * primary surfaces immediately (misconfiguration must not be
 * masked); a non-transient fallback failure is recorded and the
 * chain continues, since one retired fallback should not block
 * the models behind it.
 */
export async function runWithModelChain<T>(
  models: string[],
  deadlineAt: number,
  attempt: (model: string, sliceDeadlineAt: number) => Promise<T>,
): Promise<T> {
  const failures: GeminiError[] = [];
  for (let index = 0; index < models.length; index += 1) {
    const model = models[index] as string;
    const remaining = deadlineAt - Date.now();
    if (remaining < MIN_ATTEMPT_MS) {
      failures.push(
        new GeminiError(502, "Gemini timed out.", true, "timeout"),
      );
      break;
    }
    const sliceDeadlineAt =
      Date.now() + remaining / (models.length - index);
    try {
      return await attempt(model, sliceDeadlineAt);
    } catch (error) {
      if (!(error instanceof GeminiError)) throw error;
      if (!error.transient && index === 0) throw error;
      failures.push(error);
    }
  }
  throw chainFailureError(failures);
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
  sliceDeadlineAt: number,
): Promise<T> {
  const parts: Array<Record<string, unknown>> = [{ text: options.prompt }];
  if (options.document !== undefined) {
    parts.push({
      inlineData: {
        mimeType: options.document.mimeType,
        data: options.document.base64Data,
      },
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    attemptTimeoutMs(sliceDeadlineAt),
  );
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
      timedOut ? "timeout" : "unreachable",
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
      TRANSIENT_STATUSES.has(response.status) ? "busy" : "unavailable",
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
 * If a model fails transiently (busy, rate-limited, unreachable,
 * timed out), the identical request is retried on the next model
 * in the chain, within one overall deadline. Callers are
 * responsible for validating the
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
  const models = readExtractionModelChain();
  return runWithModelChain(
    models,
    Date.now() + MODEL_CHAIN_DEADLINE_MS,
    (model, sliceDeadlineAt) =>
      requestStructuredJson<T>(apiKey, model, options, sliceDeadlineAt),
  );
}
