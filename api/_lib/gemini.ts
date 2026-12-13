/**
 * Server-only Gemini client for structured output.
 *
 * One job: send a prompt (optionally with an image) plus a JSON schema,
 * get back parsed JSON matching that schema. Receipt extraction and
 * the future grocery chatbot both build on this, so model choice,
 * error handling and env checks live in exactly one place.
 *
 * Required env: GEMINI_API_KEY. Optional: GEMINI_MODEL
 * (defaults to a fast, cheap vision-capable model).
 *
 * Never import this from browser code (`src/`): the API key must stay
 * on the server.
 */

// gemini-2.5-flash was retired for new users (2026-12); Google's
// error message pointed at this replacement.
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const API_BASE = "https://generativelanguage.googleapis.com/v1beta";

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
  // custom sampling parameters, so the model's defaults apply.
}

/** Typed failure from the Gemini call, safe to surface to the client. */
export class GeminiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "GeminiError";
    this.status = status;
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

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  error?: { message?: string };
}

/**
 * Asks Gemini for JSON matching `responseSchema` and returns it parsed.
 * Callers are responsible for validating the shape further (the schema
 * constrains the model, but the result is still untrusted input).
 *
 * @throws {GeminiError} On missing env, HTTP failure, an empty/blocked
 *   response, or unparseable JSON.
 */
export async function generateStructuredJson<T>(
  options: StructuredJsonOptions,
): Promise<T> {
  const apiKey = readApiKey();
  const model = process.env.GEMINI_MODEL ?? DEFAULT_MODEL;

  const parts: Array<Record<string, unknown>> = [{ text: options.prompt }];
  if (options.image !== undefined) {
    parts.push({
      inlineData: {
        mimeType: options.image.mimeType,
        data: options.image.base64Data,
      },
    });
  }

  const response = await fetch(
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
    },
  );

  const payload = (await response.json().catch(() => ({}))) as GeminiResponse;
  if (!response.ok) {
    throw new GeminiError(
      502,
      payload.error?.message ?? `Gemini request failed (${response.status}).`,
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
