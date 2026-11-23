// Subida de adjuntos desde el navegador directo al bucket privado (las
// políticas de Storage verifican que quien sube gestione la estación).
// Después hay que registrarlos con la acción registerFiles.
import { friendlyError } from "@/lib/errors";
import { BUCKET, checkFile } from "@/lib/files";
import { createClient } from "@/lib/supabase/client";

export type UploadedItem = { storage_path: string; nombre: string };

function nameWithoutExtension(name: string) {
  const base = name.replace(/\.[a-z0-9]+$/i, "").trim();
  return (base || name).slice(0, 200);
}

export async function uploadToStation(
  stationId: string,
  files: File[],
  onProgress?: (done: number, total: number) => void,
): Promise<{ items: UploadedItem[]; errors: string[] }> {
  const errors: string[] = [];
  const valid: { file: File; mime: string; ext: string }[] = [];
  for (const file of files) {
    const r = checkFile(file);
    if ("error" in r) errors.push(r.error);
    else valid.push({ file, ...r });
  }

  const bucket = createClient().storage.from(BUCKET);
  let done = 0;
  onProgress?.(0, valid.length);
  const results = await Promise.all(
    valid.map(async ({ file, mime, ext }) => {
      const storage_path = `${stationId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await bucket.upload(storage_path, file, { contentType: mime, upsert: false });
      onProgress?.(++done, valid.length);
      if (error) {
        errors.push(`«${file.name}»: ${friendlyError({ message: error.message }, "no se pudo subir. Revisá tu conexión.")}`);
        return null;
      }
      return { storage_path, nombre: nameWithoutExtension(file.name) };
    }),
  );
  return { items: results.filter((x): x is UploadedItem => !!x), errors };
}
