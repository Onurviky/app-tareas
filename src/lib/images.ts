// Validación y compresión de fotos en el cliente (antes de subirlas).

export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const MAX_INPUT_BYTES = 15 * 1024 * 1024; // lo que acepta el selector
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // límite del bucket
// 1280 px y JPEG 72 %: ~150 KB por foto (la mitad que con 1600/80 %), nítida para verificar
// un trabajo, y el espacio gratis de Supabase (1 GB) rinde el doble.
const MAX_SIDE = 1280;
const QUALITY = 0.72;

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
 * Reduce a máx. 1280 px por lado y convierte a JPEG 72%.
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

/** Miniatura que se sube junto a cada foto: se usa en las grillas (≈ 20 KB en vez de ≈ 300 KB). */
export function thumbPathFor(path: string) {
  return path.replace(/\.[a-z0-9]+$/i, "") + ".thumb.jpg";
}

const THUMB_SIDE = 400;

/** Genera la miniatura a partir de la foto ya comprimida. null si el navegador no la puede leer (p. ej. HEIC). */
export async function makeThumbnail(blob: Blob): Promise<Blob | null> {
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, THUMB_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.7));
  } catch {
    return null;
  }
}

export function extensionFor(blob: Blob) {
  if (blob.type === "image/jpeg") return "jpg";
  if (blob.type === "image/png") return "png";
  if (blob.type === "image/webp") return "webp";
  return "heic";
}
