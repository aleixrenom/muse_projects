import { ApiAuthError, requireAuthenticatedUser } from "./_lib/auth.js";
import { GeminiError } from "./_lib/gemini.js";
import {
  ChatValidationError,
  answerGrocerChat,
  validateChatTurns,
} from "./_lib/grocerChat.js";
import { checkRateLimit } from "./_lib/rateLimit.js";

/**
 * POST /api/grocer-chat — the Grocer chatbot (phase 3).
 *
 * Body: JSON `{ messages: [{ role: "user" | "assistant", content }] }`
 * with the session-only conversation; the last message is the new
 * question. Requires a Supabase session token; rate-limited per user
 * because AI calls cost money. Returns `{ reply, contextProposal? }`.
 * Conversations are not stored; the only persisted chat state is the
 * user's context note, written client-side after their Save tap.
 */

const RATE_LIMIT = { limit: 30, windowMs: 60 * 60 * 1000 };

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function errorResponse(status: number, message: string): Response {
  return jsonResponse(status, { error: message });
}

export async function POST(request: Request): Promise<Response> {
  let accessToken: string;
  let userId: string;
  try {
    const user = await requireAuthenticatedUser(request);
    accessToken = user.accessToken;
    userId = user.id;
  } catch (error) {
    if (error instanceof ApiAuthError) {
      return errorResponse(error.status, error.message);
    }
    return errorResponse(500, "Could not verify your session.");
  }

  const rateLimit = checkRateLimit({
    key: `grocer-chat:${userId}`,
    ...RATE_LIMIT,
  });
  if (!rateLimit.allowed) {
    return errorResponse(
      429,
      `Too many questions for now. Try again in about ${Math.ceil(rateLimit.retryAfterSeconds / 60)} minutes.`,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(400, "Expected a JSON body with your question.");
  }

  try {
    const turns = validateChatTurns(body);
    return jsonResponse(200, await answerGrocerChat(accessToken, turns));
  } catch (error) {
    if (error instanceof ChatValidationError) {
      return errorResponse(error.status, error.message);
    }
    if (error instanceof GeminiError) {
      return errorResponse(error.status, error.message);
    }
    return errorResponse(502, "Grocer chat failed. Try again.");
  }
}
