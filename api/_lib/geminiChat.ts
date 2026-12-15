import { GeminiError } from "./gemini.js";

/**
 * Server-only Gemini client for the Grocer chatbot: a function-
 * calling conversation loop over generateContent.
 *
 * The model receives tool declarations; when it asks for a tool, the
 * caller's executor runs it (read-only aggregates over the user's own
 * data) and the result goes back as a functionResponse part. The
 * model's turn is echoed back verbatim — Gemini 3 parts carry a
 * thoughtSignature that must survive the round trip or the follow-up
 * request is rejected.
 *
 * Model choice is chat-specific: a stronger flash model by default
 * (GEMINI_CHAT_MODEL, default gemini-3.8-flash) with the extraction
 * model as transient fallback (GEMINI_CHAT_FALLBACK_MODEL, default
 * gemini-3.5-flash-lite; set empty to disable). A transient failure
 * anywhere in the loop retries the whole loop once on the fallback:
 * tools are read-only, so re-running them is safe.
 *
 * Never import this from browser code (`src/`).
 */

const DEFAULT_CHAT_MODEL = "gemini-3.8-flash";
const DEFAULT_CHAT_FALLBACK_MODEL = "gemini-3.5-flash-lite";
const API_BASE = "https://generativelanguage.googleapis.com/v1beta";

// Each attempt gets its own timeout; a full loop (a few tool rounds)
// plus one fallback retry must fit the 60s function budget.
const ATTEMPT_TIMEOUT_MS = 20_000;

// Same transient set as the structured-output client: busy/rate-
// limited/unavailable statuses worth one retry on another model.
// Auth and invalid-request errors would fail identically.
const TRANSIENT_STATUSES = new Set([429, 500, 502, 503, 504]);

/** One conversation turn sent by the client. */
export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/** A tool the model may call, in Gemini functionDeclaration shape. */
export interface ChatToolDeclaration {
  name: string;
  description: string;
  /** OpenAPI-subset schema: uppercase types (OBJECT, STRING, ...). */
  parameters: Record<string, unknown>;
}

/** A tool call the model asked for. */
export interface ChatToolCall {
  name: string;
  args: Record<string, unknown>;
}

/**
 * Runs one tool call and returns a JSON-object result for the model.
 * Must not throw for ordinary bad arguments: return an `{ error }`
 * object instead, so the model can correct itself.
 */
export type ChatToolExecutor = (
  call: ChatToolCall,
) => Promise<Record<string, unknown>>;

/** Options for {@link runGeminiChat}. */
export interface GeminiChatOptions {
  systemInstruction: string;
  /** Conversation so far; the last turn is the new question. */
  turns: ChatTurn[];
  tools: ChatToolDeclaration[];
  executeTool: ChatToolExecutor;
  /** Maximum tool rounds before the model must answer in text. */
  maxToolRounds?: number;
}

/** A raw Gemini content part, echoed back exactly as received. */
type GeminiPart = Record<string, unknown>;

interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

interface GeminiChatResponse {
  candidates?: Array<{
    content?: { parts?: GeminiPart[] };
    finishReason?: string;
  }>;
  error?: { message?: string };
}

interface ChatModelConfig {
  primary: string;
  /** Null when the fallback is disabled or equals the primary. */
  fallback: string | null;
}

function readChatModelConfig(): ChatModelConfig {
  const primary = process.env.GEMINI_CHAT_MODEL?.trim() || DEFAULT_CHAT_MODEL;
  const fallbackEnv = process.env.GEMINI_CHAT_FALLBACK_MODEL;
  // Unset means "use the default fallback"; explicitly empty disables
  // it (same convention as GEMINI_FALLBACK_MODEL for extraction).
  const fallback =
    fallbackEnv === undefined
      ? DEFAULT_CHAT_FALLBACK_MODEL
      : fallbackEnv.trim() || null;
  return { primary, fallback: fallback === primary ? null : fallback };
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

/** One generateContent attempt; returns the model's content parts. */
async function requestModelTurn(
  apiKey: string,
  model: string,
  options: GeminiChatOptions,
  contents: GeminiContent[],
  allowTools: boolean,
): Promise<GeminiPart[]> {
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
          systemInstruction: { parts: [{ text: options.systemInstruction }] },
          contents,
          tools: [{ functionDeclarations: options.tools }],
          // After the tool-round budget, force a text answer instead
          // of failing the question.
          toolConfig: {
            functionCallingConfig: { mode: allowTools ? "AUTO" : "NONE" },
          },
        }),
        signal: controller.signal,
      },
    );
  } catch (error) {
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

  const payload = (await response
    .json()
    .catch(() => ({}))) as GeminiChatResponse;
  if (!response.ok) {
    throw new GeminiError(
      502,
      payload.error?.message ?? `Gemini request failed (${response.status}).`,
      TRANSIENT_STATUSES.has(response.status),
    );
  }
  const parts = payload.candidates?.[0]?.content?.parts;
  if (parts === undefined || parts.length === 0) {
    throw new GeminiError(502, "Gemini returned an empty response.");
  }
  return parts;
}

/** Tool calls contained in a model turn (usually zero or one). */
function toolCallsIn(parts: GeminiPart[]): Array<ChatToolCall & { id?: string }> {
  const calls: Array<ChatToolCall & { id?: string }> = [];
  for (const part of parts) {
    const call = part.functionCall as
      | { name?: unknown; args?: unknown; id?: unknown }
      | undefined;
    if (call === undefined || typeof call.name !== "string") continue;
    calls.push({
      name: call.name,
      args:
        typeof call.args === "object" && call.args !== null
          ? (call.args as Record<string, unknown>)
          : {},
      ...(typeof call.id === "string" ? { id: call.id } : {}),
    });
  }
  return calls;
}

/** Plain text of a model turn, ignoring tool-call parts. */
function textIn(parts: GeminiPart[]): string {
  return parts
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();
}

/** The full tool loop against one model; returns the final reply. */
async function runChatLoop(
  apiKey: string,
  model: string,
  options: GeminiChatOptions,
): Promise<string> {
  const maxToolRounds = options.maxToolRounds ?? 4;
  // Merge consecutive same-role turns (e.g. a question retried after
  // an error, then a new one) into one content with several parts.
  const contents: GeminiContent[] = [];
  for (const turn of options.turns) {
    const role = turn.role === "assistant" ? "model" : "user";
    const last = contents[contents.length - 1];
    if (last !== undefined && last.role === role) {
      last.parts.push({ text: turn.content });
    } else {
      contents.push({ role, parts: [{ text: turn.content }] });
    }
  }

  for (let round = 0; ; round += 1) {
    const parts = await requestModelTurn(
      apiKey,
      model,
      options,
      contents,
      round < maxToolRounds,
    );
    const calls = toolCallsIn(parts);
    if (calls.length === 0) {
      const reply = textIn(parts);
      if (reply === "") {
        throw new GeminiError(502, "Gemini returned an empty response.");
      }
      return reply;
    }

    // Echo the model turn verbatim (thoughtSignature included), then
    // answer every call in one user turn of functionResponse parts.
    contents.push({ role: "model", parts });
    const responseParts: GeminiPart[] = [];
    for (const call of calls) {
      const result = await options.executeTool({
        name: call.name,
        args: call.args,
      });
      responseParts.push({
        functionResponse: {
          name: call.name,
          response: result,
          ...(call.id !== undefined ? { id: call.id } : {}),
        },
      });
    }
    contents.push({ role: "user", parts: responseParts });
  }
}

/**
 * Runs a chat question through the tool loop and returns the reply
 * text. On a transient failure the whole loop is retried once on the
 * fallback model (tools are read-only, so this is safe).
 *
 * @throws {GeminiError} On missing env, HTTP failure, or an
 *   empty/blocked response.
 */
export async function runGeminiChat(
  options: GeminiChatOptions,
): Promise<string> {
  const apiKey = readApiKey();
  const { primary, fallback } = readChatModelConfig();

  try {
    return await runChatLoop(apiKey, primary, options);
  } catch (error) {
    if (!(error instanceof GeminiError) || !error.transient || !fallback) {
      throw error;
    }
    try {
      return await runChatLoop(apiKey, fallback, options);
    } catch (fallbackError) {
      if (fallbackError instanceof GeminiError && fallbackError.transient) {
        throw new GeminiError(
          502,
          "Both Gemini models are busy or unavailable right now. " +
            "Please try again later.",
          true,
        );
      }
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
