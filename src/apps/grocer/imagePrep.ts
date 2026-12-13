/**
 * Prepares a receipt photo for extraction and storage: downscales it
 * to at most ~1600px on the long edge and re-encodes as JPEG, so the
 * API payload and the stored photo stay small while receipt text
 * remains readable.
 */

/** Longest allowed edge, in pixels. */
const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.85;

/** A prepared photo: blob for storage, base64 for the API. */
export interface PreparedPhoto {
  blob: Blob;
  mimeType: "image/jpeg";
  base64Data: string;
}

/**
 * Loads a file into an image element, honouring EXIF orientation.
 * The caller revokes `objectUrl` once the image has been drawn.
 */
async function loadImage(
  file: File,
): Promise<{ image: HTMLImageElement; objectUrl: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = objectUrl;
    await image.decode();
    return { image, objectUrl };
  } catch {
    URL.revokeObjectURL(objectUrl);
    throw new Error(
      "That photo could not be read. Try a JPEG or PNG photo of the receipt.",
    );
  }
}

/** Base64-encodes a blob without a data: prefix. */
async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

/**
 * Downscales and re-encodes `file` as a JPEG ready for extraction
 * and private storage.
 */
export async function prepareReceiptPhoto(file: File): Promise<PreparedPhoto> {
  const { image, objectUrl } = await loadImage(file);
  const scale = Math.min(
    1,
    MAX_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context === null) {
    URL.revokeObjectURL(objectUrl);
    throw new Error("That photo could not be processed on this device.");
  }
  context.drawImage(image, 0, 0, width, height);
  URL.revokeObjectURL(objectUrl);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY),
  );
  if (blob === null) {
    throw new Error("That photo could not be processed on this device.");
  }

  return { blob, mimeType: "image/jpeg", base64Data: await blobToBase64(blob) };
}
