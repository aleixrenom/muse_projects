/**
 * Prepares a receipt photo for extraction, storage, and the review
 * viewer. Everything downstream works on in-memory JPEG copies made
 * here, never on the picked File itself: on Android the picker's
 * File can be backed by a content provider whose access lapses, so
 * an object URL created from it later (the fullscreen viewer) fails
 * to load even though reading it immediately worked. Re-encoding
 * also bakes in EXIF orientation and normalises HEIC originals.
 */

/** Longest edge of the extraction/storage copy, in pixels. */
const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.85;
/** Longest edge of the fullscreen-viewer copy: readable small print. */
const VIEWER_MAX_DIMENSION = 2400;
const VIEWER_JPEG_QUALITY = 0.9;

/** A prepared photo: blobs for storage/viewer, base64 for the API. */
export interface PreparedPhoto {
  blob: Blob;
  /** Higher-resolution copy for the fullscreen review viewer. */
  viewerBlob: Blob;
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

/** Draws the image scaled to fit `maxDimension` and encodes JPEG. */
async function encodeScaled(
  image: HTMLImageElement,
  maxDimension: number,
  quality: number,
): Promise<Blob> {
  const scale = Math.min(
    1,
    maxDimension / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (context === null) {
    throw new Error("That photo could not be processed on this device.");
  }
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", quality),
  );
  if (blob === null) {
    throw new Error("That photo could not be processed on this device.");
  }
  return blob;
}

/** Base64-encodes a blob without a data: prefix. */
export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

/**
 * Downscales and re-encodes `file` as JPEGs ready for extraction,
 * private storage, and the fullscreen viewer.
 */
export async function prepareReceiptPhoto(file: File): Promise<PreparedPhoto> {
  const { image, objectUrl } = await loadImage(file);
  try {
    const blob = await encodeScaled(image, MAX_DIMENSION, JPEG_QUALITY);
    const viewerBlob = await encodeScaled(
      image,
      VIEWER_MAX_DIMENSION,
      VIEWER_JPEG_QUALITY,
    );
    return {
      blob,
      viewerBlob,
      mimeType: "image/jpeg",
      base64Data: await blobToBase64(blob),
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
