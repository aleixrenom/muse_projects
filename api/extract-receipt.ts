import { ApiAuthError, requireAuthenticatedUser } from "./_lib/auth.js";
import { GeminiError, generateStructuredJson } from "./_lib/gemini.js";
import { checkRateLimit } from "./_lib/rateLimit.js";
import {
  RECEIPT_EXTRACTION_PROMPT,
  RECEIPT_RESPONSE_SCHEMA,
  ReceiptValidationError,
  validateExtractedReceipt,
} from "./_lib/receiptExtraction.js";

/**
 * POST /api/extract-receipt — reads a receipt photo with Gemini.
 *
 * Body: JSON `{ mimeType, imageBase64 }` (the client downscales to
 * ~1600px JPEG first, so payloads stay small). Requires a Supabase
 * session token; rate-limited per user because AI calls cost money.
 * Returns the validated extraction for the review screen; nothing is
 * saved here — saving happens from the client after review, under
 * row-level security. The image is never logged or stored server-side.
 */

/** ~4.5 MB of image once base64-decoded; client sends far less. */
const MAX_BASE64_LENGTH = 6_000_000;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const RATE_LIMIT = { limit: 20, windowMs: 60 * 60 * 1000 };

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
  let userId: string;
  try {
    const user = await requireAuthenticatedUser(request);
    userId = user.id;
  } catch (error) {
    if (error instanceof ApiAuthError) {
      return errorResponse(error.status, error.message);
    }
    return errorResponse(500, "Could not verify your session.");
  }

  const rateLimit = checkRateLimit({
    key: `extract-receipt:${userId}`,
    ...RATE_LIMIT,
  });
  if (!rateLimit.allowed) {
    return errorResponse(
      429,
      `Too many extractions. Try again in about ${Math.ceil(rateLimit.retryAfterSeconds / 60)} minutes.`,
    );
  }

  let body: { mimeType?: unknown; imageBase64?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return errorResponse(400, "Expected a JSON body with the receipt image.");
  }

  const mimeType = typeof body.mimeType === "string" ? body.mimeType : "";
  const imageBase64 =
    typeof body.imageBase64 === "string" ? body.imageBase64 : "";
  if (!ALLOWED_MIME_TYPES.has(mimeType)) {
    return errorResponse(400, "That image type is not supported. Use a JPEG or PNG photo.");
  }
  if (imageBase64 === "" || imageBase64.length > MAX_BASE64_LENGTH) {
    return errorResponse(413, "That photo is too large. Try a smaller one.");
  }

  try {
    const rawExtraction = await generateStructuredJson<unknown>({
      prompt: RECEIPT_EXTRACTION_PROMPT,
      responseSchema: RECEIPT_RESPONSE_SCHEMA,
      image: { mimeType, base64Data: imageBase64 },
      temperature: 0,
    });
    return jsonResponse(200, validateExtractedReceipt(rawExtraction));
  } catch (error) {
    if (error instanceof GeminiError || error instanceof ReceiptValidationError) {
      return errorResponse(error.status, error.message);
    }
    return errorResponse(502, "Receipt extraction failed. Try again.");
  }
}
