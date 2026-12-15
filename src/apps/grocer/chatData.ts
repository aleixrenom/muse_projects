import { requireSupabaseClient } from "../../shared/db/supabaseClient";

/**
 * Grocer chatbot data layer (phase 3): sending questions to the chat
 * endpoint, and reading/writing the persistent context note.
 *
 * Conversations live only in component state for the session. The
 * context note is the one persisted piece: it is stored per user in
 * Supabase under row-level security, edited through the Context
 * button, and only ever written after the user's explicit Save tap
 * (including when the bot proposed the new text).
 */

/** Maximum characters in the context note (mirrors the database). */
export const MAX_CONTEXT_CHARS = 2000;

/** One conversation message, as sent to the chat endpoint. */
export interface ChatMessageInput {
  role: "user" | "assistant";
  content: string;
}

/** A context update the bot proposes; nothing is saved yet. */
export interface ContextProposal {
  context: string;
  reason: string;
}

/** The chat endpoint's answer. */
export interface ChatAnswer {
  reply: string;
  contextProposal?: ContextProposal;
}

/** The stored context note, or why it cannot be used yet. */
export interface ContextNoteState {
  context: string;
  /** False before migration 0004 has been run in Supabase. */
  available: boolean;
}

const CONTEXT_UNAVAILABLE_MESSAGE =
  "Context storage is not set up yet: run supabase/migrations/" +
  "0004_grocer_chat_context.sql in the Supabase SQL editor, then reopen this.";

/** True when a Supabase error means the context table is missing. */
function isMissingContextTable(message: string): boolean {
  return (
    message.includes("grocer_user_context") &&
    (message.includes("does not exist") ||
      message.includes("schema cache") ||
      message.includes("Could not find"))
  );
}

/**
 * Sends the session conversation to the chat endpoint with the
 * current session token and returns the reply (plus any context
 * proposal for the user to approve).
 */
export async function sendGrocerChat(
  messages: ChatMessageInput[],
  accessToken: string,
): Promise<ChatAnswer> {
  const response = await fetch("/api/grocer-chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    // The endpoint caps history; send only the recent turns,
    // starting from a user question.
    body: JSON.stringify({
      messages: messages
        .slice(-20)
        .filter((message, index) => index > 0 || message.role === "user"),
    }),
  });
  const payload = (await response.json().catch(() => null)) as
    | (ChatAnswer & { error?: string })
    | null;
  if (!response.ok || payload === null || typeof payload.reply !== "string") {
    throw new Error(payload?.error ?? "Grocer chat failed. Try again.");
  }
  return payload;
}

/**
 * Reads the user's context note. Before migration 0004 runs, the
 * table is missing: that is reported as unavailable (with an empty
 * note) instead of an error, so chat still works.
 */
export async function fetchContextNote(): Promise<ContextNoteState> {
  const supabase = requireSupabaseClient();
  const { data, error } = await supabase
    .from("grocer_user_context")
    .select("context")
    .limit(1);
  if (error !== null) {
    if (isMissingContextTable(error.message)) {
      return { context: "", available: false };
    }
    throw new Error(error.message);
  }
  const row = (data ?? [])[0] as { context?: string } | undefined;
  return { context: row?.context ?? "", available: true };
}

/**
 * Saves the context note (insert or update the user's one row).
 * Only ever called from an explicit Save tap in the UI.
 */
export async function saveContextNote(
  userId: string,
  context: string,
): Promise<void> {
  const trimmed = context.trim();
  if (trimmed.length > MAX_CONTEXT_CHARS) {
    throw new Error(
      `Context is ${trimmed.length} characters; the limit is ${MAX_CONTEXT_CHARS}.`,
    );
  }
  const supabase = requireSupabaseClient();
  const { error } = await supabase.from("grocer_user_context").upsert(
    {
      owner_id: userId,
      context: trimmed,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "owner_id" },
  );
  if (error !== null) {
    throw new Error(
      isMissingContextTable(error.message)
        ? CONTEXT_UNAVAILABLE_MESSAGE
        : error.message,
    );
  }
}

export { CONTEXT_UNAVAILABLE_MESSAGE };
