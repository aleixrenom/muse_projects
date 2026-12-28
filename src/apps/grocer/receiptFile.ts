import {
  blobToBase64,
  prepareReceiptPhoto,
  type PreparedPhoto,
} from "./imagePrep";

/**
 * A receipt file ready for extraction and storage: either a photo
 * (downscaled JPEG copies, see imagePrep) or a PDF kept exactly as
 * picked. PDFs get no preview rendering — review shows a file chip
 * that opens the original.
 */

/** PDFs are sent whole, so cap them near the photo payload limit. */
export const MAX_PDF_BYTES = 4 * 1024 * 1024;

export type PreparedReceiptFile =
  | ({ kind: "photo" } & PreparedPhoto)
  | {
      kind: "pdf";
      /** In-memory copy of the original PDF, for storage. */
      blob: Blob;
      mimeType: "application/pdf";
      base64Data: string;
      /** Original file name, shown on the review chip. */
      fileName: string;
    };

/**
 * True when the picked file claims to be a PDF. Some pickers report
 * an empty type, so the extension counts too; the magic bytes are
 * checked in {@link prepareReceiptFile} before anything is sent.
 */
export function isPdfReceiptFile(file: {
  name: string;
  type: string;
}): boolean {
  return (
    file.type === "application/pdf" ||
    file.name.toLowerCase().endsWith(".pdf")
  );
}

/**
 * Prepares a picked receipt file: photos are downscaled as before,
 * PDFs are size- and magic-checked and copied into memory (the
 * picker's File can lose access on Android, like photos can).
 *
 * @throws With a user-readable message for oversized/fake PDFs.
 */
export async function prepareReceiptFile(
  file: File,
): Promise<PreparedReceiptFile> {
  if (!isPdfReceiptFile(file)) {
    return { kind: "photo", ...(await prepareReceiptPhoto(file)) };
  }
  if (file.size === 0 || file.size > MAX_PDF_BYTES) {
    throw new Error(
      "That PDF is too large. Try one under 4 MB, or a photo of the receipt.",
    );
  }
  const bytes = await file.arrayBuffer();
  const header = new TextDecoder().decode(bytes.slice(0, 5));
  if (header !== "%PDF-") {
    throw new Error(
      "That file is not really a PDF. Try a photo of the receipt instead.",
    );
  }
  const blob = new Blob([bytes], { type: "application/pdf" });
  return {
    kind: "pdf",
    blob,
    mimeType: "application/pdf",
    base64Data: await blobToBase64(blob),
    fileName: file.name === "" ? "Receipt PDF" : file.name,
  };
}
