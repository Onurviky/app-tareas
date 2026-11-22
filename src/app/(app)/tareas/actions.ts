"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

const uuid = z.uuid();

export async function startTask(taskId: string): Promise<ActionResult> {
  if (!uuid.safeParse(taskId).success) return { ok: false, error: "Tarea inválida." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("start_task", { p_task: taskId });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/tareas");
  revalidatePath(`/tareas/${taskId}`);
  return { ok: true, message: "Marcaste la tarea como en progreso." };
}

const reviewSchema = z
  .object({
    submissionId: z.uuid(),
    taskId: z.uuid(),
    resultado: z.enum(["aprobada", "rechazada"]),
    motivo: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.resultado === "aprobada" || (v.motivo ?? "").length >= 5, {
    message: "Explicá el motivo del rechazo (mínimo 5 caracteres).",
    path: ["motivo"],
  });

export async function reviewTask(input: z.input<typeof reviewSchema>): Promise<ActionResult> {
  const parsed = reviewSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  const { submissionId, taskId, resultado, motivo } = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.rpc("review_submission", {
    p_submission: submissionId,
    p_resultado: resultado,
    p_motivo: resultado === "rechazada" ? motivo : null,
  });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/tareas");
  revalidatePath(`/tareas/${taskId}`);
  return {
    ok: true,
    message: resultado === "aprobada" ? "Aprobaste el trabajo." : "Rechazaste la entrega. El empleado va a ver el motivo.",
  };
}

export async function deleteTask(taskId: string): Promise<ActionResult> {
  if (!uuid.safeParse(taskId).success) return { ok: false, error: "Tarea inválida." };
  const me = await getCurrentProfile();
  if (me?.rol !== "jefe") return { ok: false, error: "Solo el jefe puede eliminar tareas." };
  const supabase = await createClient();
  const { error, count } = await supabase.from("tasks").delete({ count: "exact" }).eq("id", taskId);
  if (error) return { ok: false, error: friendlyError(error) };
  if (!count) return { ok: false, error: "La tarea ya no existe o no tenés permiso para eliminarla." };
  revalidatePath("/tareas");
  return { ok: true, message: "Eliminaste la tarea." };
}

// ---------------------------------------------------------------------------
// Series (tareas repetitivas)
// ---------------------------------------------------------------------------
export async function setSeriesPaused(templateId: string, pausada: boolean): Promise<ActionResult> {
  if (!uuid.safeParse(templateId).success) return { ok: false, error: "Serie inválida." };
  const supabase = await createClient();
  // RLS: solo el dueño o el encargado del equipo. Al reanudar, la base no
  // recupera los días que estuvo pausada.
  const { data, error } = await supabase
    .from("task_templates")
    .update({ pausada })
    .eq("id", templateId)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: friendlyError(error) };
  if (!data) return { ok: false, error: "No encontramos la serie o ya no es de tu equipo." };
  if (!pausada) await supabase.rpc("generate_template_now", { p_template: templateId });
  revalidatePath("/tareas");
  revalidatePath("/tareas/series");
  return {
    ok: true,
    message: pausada ? "Pausaste la serie. No se van a crear repeticiones nuevas." : "Reanudaste la serie.",
  };
}

export async function deleteSeries(templateId: string): Promise<ActionResult> {
  if (!uuid.safeParse(templateId).success) return { ok: false, error: "Serie inválida." };
  const supabase = await createClient();
  const { data: borradas, error } = await supabase.rpc("delete_task_template", { p_template: templateId });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/tareas");
  revalidatePath("/tareas/series");
  return {
    ok: true,
    message:
      borradas && borradas > 0
        ? `Eliminaste la serie y ${borradas === 1 ? "la repetición de hoy sin empezar" : `${borradas} repeticiones sin empezar`}.`
        : "Eliminaste la serie. Las repeticiones anteriores se conservan.",
  };
}
