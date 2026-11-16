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
