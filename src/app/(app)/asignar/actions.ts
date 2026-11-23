"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth";
import { fileIdsSchema, syncAttachments } from "@/lib/attachments";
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
  // Archivos adjuntos (subidos en el momento o elegidos de la biblioteca).
  file_ids: fileIdsSchema,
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
  const { file_ids, ...rest } = parsed.data;
  const data = { ...rest, fecha_limite: rest.fecha_limite ? new Date(rest.fecha_limite).toISOString() : null };

  const supabase = await createClient();
  if (editingId) {
    if (!z.uuid().safeParse(editingId).success) return { ok: false, error: "Tarea inválida." };
    const { data: row, error } = await supabase.from("tasks").update(data).eq("id", editingId).select("id").maybeSingle();
    if (error) return { ok: false, error: friendlyError(error) };
    if (!row) return { ok: false, error: "No encontramos la tarea o ya no es de tu equipo." };
    const attErr = await syncAttachments(supabase, { kind: "task", id: row.id }, file_ids);
    revalidatePath("/tareas");
    revalidatePath(`/tareas/${editingId}`);
    return { ok: true, data: { id: row.id }, message: attErr ? `Guardaste los cambios, pero: ${attErr}` : "Guardaste los cambios." };
  }

  // creado_por lo exige RLS = usuario actual; estado arranca en "pendiente".
  const { data: row, error } = await supabase
    .from("tasks")
    .insert({ ...data, creado_por: me.id })
    .select("id")
    .single();
  if (error) return { ok: false, error: friendlyError(error) };
  // La tarea ya existe: si fallan los adjuntos se avisa, pero no se vuelve a crear.
  const attErr = await syncAttachments(supabase, { kind: "task", id: row.id }, file_ids);
  revalidatePath("/tareas");
  return { ok: true, data: { id: row.id }, message: attErr ? `Asignaste la tarea, pero: ${attErr}` : "Asignaste la tarea." };
}

// ---------------------------------------------------------------------------
// Tareas repetitivas (series). La base genera cada repetición como una tarea.
// ---------------------------------------------------------------------------
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const seriesSchema = taskSchema
  .omit({ fecha_limite: true })
  .extend({
    frecuencia: z.enum(["diaria", "semanal", "mensual", "cada_x_dias"]),
    dias_semana: z.array(z.number().int().min(1).max(7)).default([]),
    dia_mes: z.number().int().min(1, "Elegí un día del 1 al 31.").max(31, "Elegí un día del 1 al 31.").nullable().optional(),
    intervalo_dias: z
      .number()
      .int()
      .min(2, "El intervalo tiene que ser de 2 días o más.")
      .max(365, "El intervalo puede ser de hasta 365 días.")
      .nullable()
      .optional(),
    hora_limite: z.string().regex(/^\d{2}:\d{2}$/, "Elegí la hora límite."),
    fecha_inicio: z.string().regex(DATE_RE, "Elegí desde qué día se repite."),
    fecha_fin: z
      .string()
      .optional()
      .nullable()
      .transform((v) => (v ? v : null))
      .refine((v) => v === null || DATE_RE.test(v), "La fecha de fin no es válida."),
  })
  .superRefine((v, ctx) => {
    if (v.frecuencia === "semanal" && v.dias_semana.length === 0)
      ctx.addIssue({ code: "custom", path: ["dias_semana"], message: "Elegí al menos un día de la semana." });
    if (v.frecuencia === "mensual" && !v.dia_mes)
      ctx.addIssue({ code: "custom", path: ["dia_mes"], message: "Elegí el día del mes." });
    if (v.frecuencia === "cada_x_dias" && !v.intervalo_dias)
      ctx.addIssue({ code: "custom", path: ["intervalo_dias"], message: "Indicá cada cuántos días." });
    if (v.fecha_fin && v.fecha_fin < v.fecha_inicio)
      ctx.addIssue({ code: "custom", path: ["fecha_fin"], message: "La fecha de fin tiene que ser después del inicio." });
  });

export type SeriesInput = z.input<typeof seriesSchema>;
export type SeriesFieldErrors = Partial<Record<keyof SeriesInput, string>>;

export async function saveSeries(
  input: SeriesInput,
  editingId?: string,
): Promise<ActionResult<{ id: string; generadas: number }> | { ok: false; error: string; fields: SeriesFieldErrors }> {
  const me = await getCurrentProfile();
  if (!me || !me.activo || me.rol === "empleado") return { ok: false, error: "No tenés permiso para crear tareas repetitivas." };

  const parsed = seriesSchema.safeParse(input);
  if (!parsed.success) {
    const fields: SeriesFieldErrors = {};
    for (const issue of parsed.error.issues) {
      const k = issue.path[0] as keyof SeriesInput;
      if (k && !fields[k]) fields[k] = issue.message;
    }
    return { ok: false, error: "Revisá los campos marcados.", fields };
  }
  const v = parsed.data;
  const data = {
    titulo: v.titulo,
    descripcion: v.descripcion,
    prioridad: v.prioridad,
    ubicacion: v.ubicacion,
    asignado_a: v.asignado_a,
    frecuencia: v.frecuencia,
    dias_semana: v.frecuencia === "semanal" ? v.dias_semana : null,
    dia_mes: v.frecuencia === "mensual" ? (v.dia_mes ?? null) : null,
    intervalo_dias: v.frecuencia === "cada_x_dias" ? (v.intervalo_dias ?? null) : null,
    hora_limite: v.hora_limite,
    fecha_inicio: v.fecha_inicio,
    fecha_fin: v.fecha_fin,
  };

  const supabase = await createClient();
  let id: string;
  if (editingId) {
    if (!z.uuid().safeParse(editingId).success) return { ok: false, error: "Serie inválida." };
    // La base actualiza también las repeticiones de hoy en adelante que siguen sin empezar.
    const { data: row, error } = await supabase.from("task_templates").update(data).eq("id", editingId).select("id").maybeSingle();
    if (error) return { ok: false, error: friendlyError(error) };
    if (!row) return { ok: false, error: "No encontramos la serie o ya no es de tu equipo." };
    id = row.id;
  } else {
    // La estación y la empresa las pone la base según el empleado asignado.
    const { data: row, error } = await supabase
      .from("task_templates")
      .insert({ ...data, creado_por: me.id })
      .select("id")
      .single();
    if (error) return { ok: false, error: friendlyError(error) };
    id = row.id;
  }

  // Adjuntos de la serie: se copian a cada repetición nueva. Van antes de
  // generar, así la repetición de hoy ya los lleva.
  const attErr = await syncAttachments(supabase, { kind: "template", id }, v.file_ids);

  // Si hoy le toca, la repetición aparece al instante (sin esperar al job).
  const { data: generadas } = await supabase.rpc("generate_template_now", { p_template: id });

  revalidatePath("/tareas");
  revalidatePath("/tareas/series");
  const base = editingId ? "Guardaste los cambios de la serie." : "Creaste la tarea repetitiva.";
  return {
    ok: true,
    data: { id, generadas: generadas ?? 0 },
    message: attErr ? `${base} Pero: ${attErr}` : base,
  };
}
