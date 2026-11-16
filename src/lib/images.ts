// Validación y compresión de fotos en el cliente (antes de subirlas).

export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const MAX_INPUT_BYTES = 15 * 1024 * 1024; // lo que acepta el selector
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // límite del bucket
const MAX_SIDE = 1600;
const QUALITY = 0.8;

export function validateImage(file: File): string | null {
  const type = file.type || (/\.(heic|heif)$/i.test(file.name) ? "image/heic" : "");
  if (!ACCEPTED_TYPES.includes(type)) {
    return `"${file.name}" no es una foto válida. Usá JPG, PNG, WEBP o HEIC.`;
  }
  if (file.size > MAX_INPUT_BYTES) {
    return `"${file.name}" pesa más de 15 MB. Elegí otra foto.`;
  }
  return null;
}

/**
 * Reduce a máx. 1600 px por lado y convierte a JPEG 80%.
 * Si el navegador no puede decodificar la imagen (p. ej. HEIC fuera de Safari),
 * se sube el original siempre que entre en el límite del bucket.
 */
export async function compressImage(file: File): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", QUALITY));
    if (!blob) throw new Error("toBlob");
    return blob;
  } catch {
    if (file.size <= MAX_UPLOAD_BYTES) return file;
    throw new Error(`No pudimos procesar "${file.name}". Probá con una foto JPG o sacala de nuevo con la cámara.`);
  }
}

export function extensionFor(blob: Blob) {
  if (blob.type === "image/jpeg") return "jpg";
  if (blob.type === "image/png") return "png";
  if (blob.type === "image/webp") return "webp";
  return "heic";
}
