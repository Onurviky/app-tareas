import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { TaskDetail } from "@/lib/database.types";

type Client = Awaited<ReturnType<typeof createClient>>;

/**
 * Trae todo el detalle de una tarea. Usa la función get_task_detail (1 consulta,
 * migración 0004). Si esa migración todavía no se corrió, carga los datos con
 * varias consultas como antes: más lento, pero la página sigue funcionando.
 * Devuelve null si la tarea no existe o el usuario no puede verla (RLS).
 */
export async function loadTaskDetail(supabase: Client, id: string): Promise<TaskDetail | null> {
  const { data, error } = await supabase.rpc("get_task_detail", { p_task: id });
  if (!error) return data ?? null;
  if (error.code !== "PGRST202") throw new Error(`No se pudo cargar la tarea: ${error.message}`);

  console.warn("[tareas] Falta la migración 0004 (get_task_detail): usando carga en varias consultas.");
  const { data: task } = await supabase.from("tasks").select("*").eq("id", id).maybeSingle();
  if (!task) return null;

  const [{ data: subs }, { data: history }, { data: people }] = await Promise.all([
    supabase.from("task_submissions").select("*").eq("task_id", id).order("created_at", { ascending: false }),
    supabase.from("task_history").select("*").eq("task_id", id).order("created_at", { ascending: false }),
    supabase.from("profiles").select("id, nombre"),
  ]);
  const subIds = (subs ?? []).map((s) => s.id);
  const [{ data: photos }, { data: reviews }] = subIds.length
    ? await Promise.all([
        supabase.from("submission_photos").select("*").in("submission_id", subIds).order("created_at"),
        supabase.from("task_reviews").select("*").in("submission_id", subIds),
      ])
    : [{ data: [] }, { data: [] }];

  return {
    task,
    submissions: (subs ?? []).map((s) => ({
      id: s.id,
      empleado_id: s.empleado_id,
      comentario: s.comentario,
      created_at: s.created_at,
      photos: (photos ?? [])
        .filter((p) => p.submission_id === s.id)
        .map((p) => ({ id: p.id, storage_path: p.storage_path, created_at: p.created_at })),
      review: (reviews ?? []).find((r) => r.submission_id === s.id) ?? null,
    })),
    history: history ?? [],
    names: Object.fromEntries((people ?? []).map((p) => [p.id, p.nombre])),
  };
}
