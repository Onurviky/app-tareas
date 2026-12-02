"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth";
import { downloadName } from "@/lib/attachments";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { getActiveStation } from "@/lib/estacion";
import { BUCKET, type FileRef } from "@/lib/files";
import { createClient } from "@/lib/supabase/server";

// Biblioteca de la estación activa: dueño y encargados. RLS, los triggers y
// las políticas del bucket vuelven a verificar todo en la base.
async function requireManager() {
  const me = await getCurrentProfile();
  if (!me || !me.activo || me.rol === "empleado") throw new Error("Solo el dueño y los encargados gestionan archivos.");
  const station = await getActiveStation();
  if (!station) throw new Error("Elegí una estación primero.");
  return { me, station };
}

async function guard<T>(fn: (ctx: Awaited<ReturnType<typeof requireManager>>) => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  let ctx;
  try {
    ctx = await requireManager();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  return fn(ctx);
}

const uuid = z.uuid();
const nombreArchivo = z.string().trim().min(1, "Escribí un nombre.").max(200, "El nombre es muy largo.");
const nombreCarpeta = z
  .string()
  .trim()
  .min(1, "Escribí un nombre.")
  .max(80, "El nombre es muy largo.")
  .refine((v) => !/[/\\]/.test(v), "El nombre no puede tener / ni \\.");

// ---------------------------------------------------------------------------
// Registrar archivos ya subidos al bucket (la subida la hace el navegador).
// ---------------------------------------------------------------------------
const registerSchema = z.object({
  items: z.array(z.object({ storage_path: z.string().min(10), nombre: nombreArchivo })).min(1).max(20),
  folderId: uuid.nullable().optional(),
  enBiblioteca: z.boolean(),
});

export async function registerFiles(input: z.input<typeof registerSchema>): Promise<ActionResult<FileRef[]>> {
  return guard(async ({ station }) => {
    const parsed = registerSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
    const { items, folderId, enBiblioteca } = parsed.data;
    if (items.some((i) => !i.storage_path.startsWith(`${station.id}/`))) return { ok: false, error: "Archivo inválido." };

    const supabase = await createClient();
    // Tipo y tamaño los completa la base leyendo el archivo subido.
    const { data, error } = await supabase
      .from("files")
      .insert(
        items.map((i) => ({
          station_id: station.id,
          nombre: i.nombre,
          storage_path: i.storage_path,
          tipo: "application/octet-stream",
          tamano: 1,
          folder_id: enBiblioteca ? (folderId ?? null) : null,
          en_biblioteca: enBiblioteca,
        })),
      )
      .select("id, nombre, tipo, tamano");
    if (error) {
      await supabase.storage.from(BUCKET).remove(items.map((i) => i.storage_path)); // no dejar archivos huérfanos
      return { ok: false, error: friendlyError(error, "No pudimos guardar los archivos. Probá de nuevo.") };
    }
    if (enBiblioteca) revalidatePath("/biblioteca");
    return {
      ok: true,
      data: data as FileRef[],
      message: items.length === 1 ? `Subiste «${items[0]!.nombre}».` : `Subiste ${items.length} archivos.`,
    };
  });
}

// ---------------------------------------------------------------------------
// Carpetas
// ---------------------------------------------------------------------------
export async function createFolder(nombre: string, parentId: string | null): Promise<ActionResult> {
  return guard(async ({ station }) => {
    const n = nombreCarpeta.safeParse(nombre);
    if (!n.success) return { ok: false, error: n.error.issues[0]!.message };
    if (parentId && !uuid.safeParse(parentId).success) return { ok: false, error: "Carpeta inválida." };
    const supabase = await createClient();
    const { error } = await supabase.from("file_folders").insert({ station_id: station.id, parent_id: parentId, nombre: n.data });
    if (error) {
      if (error.code === "23505") return { ok: false, error: "Ya hay una carpeta con ese nombre acá." };
      return { ok: false, error: friendlyError(error) };
    }
    revalidatePath("/biblioteca");
    return { ok: true, message: `Creaste la carpeta «${n.data}».` };
  });
}

export async function renameFolder(id: string, nombre: string): Promise<ActionResult> {
  return guard(async () => {
    const n = nombreCarpeta.safeParse(nombre);
    if (!n.success) return { ok: false, error: n.error.issues[0]!.message };
    if (!uuid.safeParse(id).success) return { ok: false, error: "Carpeta inválida." };
    const supabase = await createClient();
    const { data, error } = await supabase.from("file_folders").update({ nombre: n.data }).eq("id", id).select("id").maybeSingle();
    if (error) {
      if (error.code === "23505") return { ok: false, error: "Ya hay una carpeta con ese nombre acá." };
      return { ok: false, error: friendlyError(error) };
    }
    if (!data) return { ok: false, error: "No encontramos la carpeta." };
    revalidatePath("/biblioteca");
    return { ok: true, message: "Renombraste la carpeta." };
  });
}

export async function deleteFolder(id: string): Promise<ActionResult> {
  return guard(async () => {
    if (!uuid.safeParse(id).success) return { ok: false, error: "Carpeta inválida." };
    const supabase = await createClient();
    const { count, error } = await supabase.from("file_folders").delete({ count: "exact" }).eq("id", id);
    if (error) {
      if (error.code === "23503") return { ok: false, error: "La carpeta tiene archivos o subcarpetas. Vaciala primero." };
      return { ok: false, error: friendlyError(error) };
    }
    if (!count) return { ok: false, error: "No encontramos la carpeta." };
    revalidatePath("/biblioteca");
    return { ok: true, message: "Borraste la carpeta." };
  });
}

// ---------------------------------------------------------------------------
// Archivos
// ---------------------------------------------------------------------------
export async function updateFile(id: string, patch: { nombre?: string; folderId?: string | null }): Promise<ActionResult> {
  return guard(async () => {
    if (!uuid.safeParse(id).success) return { ok: false, error: "Archivo inválido." };
    const update: { nombre?: string; folder_id?: string | null } = {};
    if (patch.nombre !== undefined) {
      const n = nombreArchivo.safeParse(patch.nombre);
      if (!n.success) return { ok: false, error: n.error.issues[0]!.message };
      update.nombre = n.data;
    }
    if (patch.folderId !== undefined) {
      if (patch.folderId && !uuid.safeParse(patch.folderId).success) return { ok: false, error: "Carpeta inválida." };
      update.folder_id = patch.folderId;
    }
    const supabase = await createClient();
    const { data, error } = await supabase.from("files").update(update).eq("id", id).select("id").maybeSingle();
    if (error) return { ok: false, error: friendlyError(error) };
    if (!data) return { ok: false, error: "No encontramos el archivo." };
    revalidatePath("/biblioteca");
    return { ok: true, message: patch.nombre !== undefined ? "Renombraste el archivo." : "Moviste el archivo." };
  });
}

export async function deleteFile(id: string): Promise<ActionResult> {
  return guard(async () => {
    if (!uuid.safeParse(id).success) return { ok: false, error: "Archivo inválido." };
    const supabase = await createClient();
    const { data: path, error } = await supabase.rpc("delete_file", { p_file: id });
    if (error) return { ok: false, error: friendlyError(error) };
    if (path) await supabase.storage.from(BUCKET).remove([path]);
    revalidatePath("/biblioteca");
    return {
      ok: true,
      message: path
        ? "Borraste el archivo."
        : "Sacaste el archivo de la biblioteca. Las tareas que lo tienen adjunto lo siguen mostrando.",
    };
  });
}

/** Link temporal (2 minutos) para descargar. Sirve para cualquier rol: RLS decide. */
export async function downloadUrl(id: string): Promise<ActionResult<{ url: string }>> {
  const me = await getCurrentProfile();
  if (!me?.activo) return { ok: false, error: "Tu sesión venció. Volvé a ingresar." };
  if (!uuid.safeParse(id).success) return { ok: false, error: "Archivo inválido." };
  const supabase = await createClient();
  const { data: file } = await supabase.from("files").select("nombre, storage_path").eq("id", id).maybeSingle();
  if (!file) return { ok: false, error: "No encontramos el archivo o no tenés acceso." };
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(file.storage_path, 120, { download: downloadName(file.nombre, file.storage_path) });
  if (error || !data) return { ok: false, error: "No pudimos preparar la descarga. Probá de nuevo." };
  return { ok: true, data: { url: data.signedUrl } };
}

// ---------------------------------------------------------------------------
// Para el selector "Elegir de la biblioteca" del formulario de tareas.
// ---------------------------------------------------------------------------
export type LibraryData = {
  folders: { id: string; nombre: string; parent_id: string | null }[];
  files: (FileRef & { folder_id: string | null })[];
};

export async function listLibrary(): Promise<ActionResult<LibraryData>> {
  return guard(async ({ station }) => {
    const supabase = await createClient();
    const [{ data: folders, error: e1 }, { data: files, error: e2 }] = await Promise.all([
      supabase.from("file_folders").select("id, nombre, parent_id").eq("station_id", station.id).order("nombre"),
      supabase
        .from("files")
        .select("id, nombre, tipo, tamano, folder_id")
        .eq("station_id", station.id)
        .eq("en_biblioteca", true)
        .order("nombre"),
    ]);
    if (e1 || e2) return { ok: false, error: "No pudimos cargar la biblioteca." };
    return { ok: true, data: { folders: folders ?? [], files: (files ?? []) as LibraryData["files"] } };
  });
}
