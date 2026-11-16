"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const taskSchema = z.object({
  titulo: z.string().trim().min(3, "El título tiene que tener al menos 3 caracteres.").max(160, "El título es muy largo (máx. 160)."),
  descripcion: z.string().trim().max(4000, "La descripción es muy larga (máx. 4000).").default(""),
  prioridad: z.enum(["baja", "media", "alta", "urgente"]),
  fecha_limite: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || !Number.isNaN(Date.parse(v)), "La fecha límite no es válida."),
  ubicacion: z
    .string()
    .trim()
    .max(300)
    .optional()
    .transform((v) => (v ? v : null)),
  asignado_a: z.uuid("Elegí a quién se la asignás."),
});

export type TaskInput = z.input<typeof taskSchema>;
export type FieldErrors = Partial<Record<keyof TaskInput, string>>;

function fieldErrors(err: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of err.issues) {
    const k = issue.path[0] as keyof TaskInput;
    if (k && !out[k]) out[k] = issue.message;
  }
  return out;
}

export async function saveTask(
  input: TaskInput,
  editingId?: string,
): Promise<ActionResult<{ id: string }> | { ok: false; error: string; fields: FieldErrors }> {
  const me = await getCurrentProfile();
  if (!me || !me.activo || me.rol === "empleado") return { ok: false, error: "No tenés permiso para asignar tareas." };

  const parsed = taskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Revisá los campos marcados.", fields: fieldErrors(parsed.error) };
  const data = { ...parsed.data, fecha_limite: parsed.data.fecha_limite ? new Date(parsed.data.fecha_limite).toISOString() : null };

  const supabase = await createClient();
  if (editingId) {
    if (!z.uuid().safeParse(editingId).success) return { ok: false, error: "Tarea inválida." };
    const { data: row, error } = await supabase.from("tasks").update(data).eq("id", editingId).select("id").maybeSingle();
    if (error) return { ok: false, error: friendlyError(error) };
    if (!row) return { ok: false, error: "No encontramos la tarea o ya no es de tu equipo." };
    revalidatePath("/tareas");
    revalidatePath(`/tareas/${editingId}`);
    return { ok: true, data: { id: row.id }, message: "Guardaste los cambios." };
  }

  // creado_por lo exige RLS = usuario actual; estado arranca en "pendiente".
  const { data: row, error } = await supabase
    .from("tasks")
    .insert({ ...data, creado_por: me.id })
    .select("id")
    .single();
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/tareas");
  return { ok: true, data: { id: row.id }, message: "Asignaste la tarea." };
}
