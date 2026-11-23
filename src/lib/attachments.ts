import "server-only";
import { z } from "zod";
import type { createClient } from "@/lib/supabase/server";
import { BUCKET, type FileRef } from "@/lib/files";

type Client = Awaited<ReturnType<typeof createClient>>;

export const fileIdsSchema = z.array(z.uuid()).max(20, "Podés adjuntar hasta 20 archivos.").default([]);

/** Nombre de descarga con la extensión real del archivo guardado. */
export function downloadName(nombre: string, storagePath: string) {
  const ext = /\.[a-z0-9]+$/i.exec(storagePath)?.[0] ?? "";
  return ext && !nombre.toLowerCase().endsWith(ext.toLowerCase()) ? `${nombre}${ext}` : nombre;
}

/**
 * Deja los adjuntos de una tarea o serie iguales a fileIds. Los archivos
 * subidos solo para esa tarea (no están en la biblioteca) que dejan de usarse
 * se borran del todo. Devuelve un mensaje de error o null.
 */
export async function syncAttachments(
  supabase: Client,
  target: { kind: "task" | "template"; id: string },
  fileIds: string[],
): Promise<string | null> {
  const key = target.kind === "task" ? "task_id" : "template_id";

  const { data: current, error } =
    target.kind === "task"
      ? await supabase.from("task_attachments").select("file_id").eq("task_id", target.id)
      : await supabase.from("template_attachments").select("file_id").eq("template_id", target.id);
  if (error) return "No pudimos leer los adjuntos actuales.";

  const have = new Set((current ?? []).map((r) => r.file_id));
  const want = new Set(fileIds);
  const toAdd = [...want].filter((id) => !have.has(id));
  const toRemove = [...have].filter((id) => !want.has(id));

  if (toAdd.length) {
    const rows = toAdd.map((file_id) => ({ [key]: target.id, file_id }));
    const { error: insErr } =
      target.kind === "task"
        ? await supabase.from("task_attachments").insert(rows as { task_id: string; file_id: string }[])
        : await supabase.from("template_attachments").insert(rows as { template_id: string; file_id: string }[]);
    if (insErr) return "No pudimos adjuntar los archivos. Tienen que ser de la misma estación que la tarea.";
  }
  if (toRemove.length) {
    const { error: delErr } =
      target.kind === "task"
        ? await supabase.from("task_attachments").delete().eq("task_id", target.id).in("file_id", toRemove)
        : await supabase.from("template_attachments").delete().eq("template_id", target.id).in("file_id", toRemove);
    if (delErr) return "No pudimos quitar los adjuntos.";
    // Los subidos solo para esta tarea, si ya no los usa nadie, se borran.
    const { data: sueltos } = await supabase.from("files").select("id").in("id", toRemove).eq("en_biblioteca", false);
    for (const f of sueltos ?? []) {
      const { data: path } = await supabase.rpc("delete_file", { p_file: f.id });
      if (path) await supabase.storage.from(BUCKET).remove([path]);
    }
  }
  return null;
}

/** Adjuntos de una tarea o serie, para mostrar o editar. */
export async function loadAttachments(supabase: Client, target: { kind: "task" | "template"; id: string }) {
  const { data } =
    target.kind === "task"
      ? await supabase
          .from("task_attachments")
          .select("file:files(id, nombre, tipo, tamano, storage_path)")
          .eq("task_id", target.id)
          .order("created_at")
      : await supabase
          .from("template_attachments")
          .select("file:files(id, nombre, tipo, tamano, storage_path)")
          .eq("template_id", target.id)
          .order("created_at");
  return ((data ?? []) as unknown as { file: (FileRef & { storage_path: string }) | null }[])
    .map((r) => r.file)
    .filter((f): f is FileRef & { storage_path: string } => !!f);
}
