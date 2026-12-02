// Archivos adjuntos: tipos permitidos, tamaños y textos. Compartido por
// servidor y cliente. El bucket "adjuntos" vuelve a validar tipo y tamaño.

export const MAX_FILE_BYTES = 20 * 1024 * 1024; // 20 MB
export const BUCKET = "adjuntos";

/** Extensión → tipo MIME aceptado por el bucket. */
const BY_EXT: Record<string, string> = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  heif: "image/heif",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  txt: "text/plain",
  csv: "text/csv",
};

/** Para el atributo accept de <input type="file">. */
export const ACCEPT = Object.keys(BY_EXT)
  .map((e) => `.${e}`)
  .join(",");

export type FileRef = { id: string; nombre: string; tipo: string; tamano: number };

function extensionOf(name: string) {
  const m = /\.([a-z0-9]+)$/i.exec(name);
  return m ? m[1]!.toLowerCase() : "";
}

/**
 * Valida un archivo antes de subirlo. Devuelve el MIME y la extensión a usar
 * (el navegador a veces no informa el tipo, o lo informa distinto), o un error.
 */
export function checkFile(file: { name: string; size: number }): { mime: string; ext: string } | { error: string } {
  const ext = extensionOf(file.name);
  const mime = BY_EXT[ext];
  if (!mime) return { error: `«${file.name}»: ese tipo de archivo no se puede adjuntar. Usá PDF, imágenes, Word, Excel, PowerPoint o texto.` };
  if (file.size === 0) return { error: `«${file.name}» está vacío.` };
  if (file.size > MAX_FILE_BYTES) return { error: `«${file.name}» pesa ${formatSize(file.size)}. El máximo es 20 MB.` };
  return { mime, ext };
}

export function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

export type FileKind = "pdf" | "imagen" | "documento" | "planilla" | "presentacion" | "texto";

export function fileKind(mime: string): FileKind {
  if (mime === "application/pdf") return "pdf";
  if (mime.startsWith("image/")) return "imagen";
  if (/spreadsheet|ms-excel|csv/.test(mime)) return "planilla";
  if (/presentation|powerpoint/.test(mime)) return "presentacion";
  if (/word|opendocument\.text/.test(mime)) return "documento";
  return "texto";
}

export const KIND_LABEL: Record<FileKind, string> = {
  pdf: "PDF",
  imagen: "Imagen",
  documento: "Documento",
  planilla: "Planilla",
  presentacion: "Presentación",
  texto: "Texto",
};

/** "PDF · 1,2 MB" */
export function fileMeta(f: Pick<FileRef, "tipo" | "tamano">) {
  return `${KIND_LABEL[fileKind(f.tipo)]} · ${formatSize(f.tamano)}`;
}
