/**
 * Turns a picture into a cover as it is stored: upright, at most 600 px on the longer side, a JPEG without the
 * information the file carried. Foreign files are decoded here, in the sandboxed process.
 */

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_SIDE = 600;

/** The JPEG as base64. Rejects what is no readable picture. */
export async function encodeCover(source: Blob): Promise<string> {
  const bitmap = await createImageBitmap(source, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d")!;
  // JPEG has no transparency, which would come out black.
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.85).split(",")[1];
}

/** A file staff chose: a JPEG, PNG or WebP of up to 20 MB. Null if it is not one. */
export async function coverFromFile(file: Blob): Promise<string | null> {
  if (file.size > MAX_FILE_BYTES) return null;
  const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  if (!head.startsWith("\xff\xd8\xff") && !head.startsWith("\x89PNG") && !(head.startsWith("RIFF") && head.endsWith("WEBP"))) return null;
  return encodeCover(file).catch(() => null);
}
