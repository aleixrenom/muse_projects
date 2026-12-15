import {
  GeminiError,
  MODEL_CHAIN_DEADLINE_MS,
  attemptTimeoutMs,
  readModelChain,
  runWithModelChain,
} from "./gemini.js";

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
 * Model choice is chat-specific: a chain of flash models tried in
 * order (GEMINI_CHAT_MODELS comma-separated, or legacy
 * GEMINI_CHAT_MODEL + GEMINI_CHAT_FALLBACK_MODEL; defaults
 * gemini-3.8-flash → gemini-3.6-flash → gemini-4-hydrogen →
 * gemini-3.5-flash-lite → gemini-3.1-flash-lite; the Flash-Lite
 * models trail because they are weaker, but each has its own
 * ~500/day free-tier quota pool vs ~20/day for Flash). A
 * transient failure anywhere in the loop retries the whole loop
 * on the next model: tools are read-only,
 * so re-running them is safe. The chain shares one deadline (see
 * runWithModelChain) so later models always get a real chance.
 *
 * Never import this from browser code (`src/`).
 */

const DEFAULT_CHAT_MODEL = "gemini-3.8-flash";
const DEFAULT_CHAT_FALLBACK_MODELS = [
  "gemini-3.6-flash",
  "gemini-4-hydrogen",
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
];
const API_BASE = "https://generativelanguage.googleapis.com/v1beta";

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
  /**
   * Absolute deadline for the whole model chain (epoch ms). The
   * caller sets it from the request start so auth/data loading
   * counts against the same 60s function budget.
   */
  deadlineAt?: number;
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

/** Chat model chain; see readModelChain in gemini.ts. */
function readChatModelChain(): string[] {
  return readModelChain({
    listEnv: "GEMINI_CHAT_MODELS",
    primaryEnv: "GEMINI_CHAT_MODEL",
    fallbackEnv: "GEMINI_CHAT_FALLBACK_MODEL",
    defaultPrimary: DEFAULT_CHAT_MODEL,
    defaultFallbacks: DEFAULT_CHAT_FALLBACK_MODELS,
  });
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
  sliceDeadlineAt: number,
): Promise<GeminiPart[]> {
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
      timedOut ? "timeout" : "unreachable",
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
      TRANSIENT_STATUSES.has(response.status) ? "busy" : "unavailable",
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
  sliceDeadlineAt: number,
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
      sliceDeadlineAt,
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
 * text. On a transient failure the whole loop is retried on the
 * next model in the chain (tools are read-only, so this is safe),
 * within one overall deadline.
 *
 * @throws {GeminiError} On missing env, HTTP failure, or an
 *   empty/blocked response.
 */
export async function runGeminiChat(
  options: GeminiChatOptions,
): Promise<string> {
  const apiKey = readApiKey();
  const models = readChatModelChain();
  const deadlineAt = options.deadlineAt ?? Date.now() + MODEL_CHAIN_DEADLINE_MS;
  return runWithModelChain(models, deadlineAt, (model, sliceDeadlineAt) =>
    runChatLoop(apiKey, model, options, sliceDeadlineAt),
  );
}
