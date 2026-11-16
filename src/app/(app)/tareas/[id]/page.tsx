import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowLeft, CalendarClock, MapPin, UserRound } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { OverdueBadge, PriorityLabel, StatusBadge } from "@/components/kit/task-bits";
import { formatDateTime, formatDeadline, isOverdue } from "@/lib/tasks";
import { TaskActions } from "./task-actions";
import { SubmissionCard, type SubmissionView } from "./submission-card";

export const metadata: Metadata = { title: "Tarea" };

export default async function TaskPage({ params }: { params: Promise<{ id: string }> }) {
  const profile = await requireRole(["jefe", "encargado", "empleado"]);
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: task } = await supabase.from("tasks").select("*").eq("id", id).maybeSingle();
  if (!task) notFound(); // no existe o RLS no la deja ver

  const [{ data: subs }, { data: people }, { data: history }] = await Promise.all([
    supabase.from("task_submissions").select("*").eq("task_id", id).order("created_at", { ascending: false }),
    supabase.from("profiles").select("id, nombre"),
    supabase.from("task_history").select("*").eq("task_id", id).order("created_at", { ascending: false }),
  ]);
  const subIds = (subs ?? []).map((s) => s.id);
  const [{ data: photos }, { data: reviews }] = subIds.length
    ? await Promise.all([
        supabase.from("submission_photos").select("*").in("submission_id", subIds).order("created_at"),
        supabase.from("task_reviews").select("*").in("submission_id", subIds),
      ])
    : [{ data: [] }, { data: [] }];

  // Bucket privado: cada foto se sirve con una signed URL de 1 hora.
  const paths = (photos ?? []).map((p) => p.storage_path);
  const { data: signed } = paths.length
    ? await supabase.storage.from("evidencias").createSignedUrls(paths, 3600)
    : { data: [] as { path: string | null; signedUrl: string }[] };
  const urlByPath = new Map((signed ?? []).map((s) => [s.path, s.signedUrl]));
  const names = new Map((people ?? []).map((p) => [p.id, p.nombre]));

  const submissions: SubmissionView[] = (subs ?? []).map((s, i, arr) => {
    const review = (reviews ?? []).find((r) => r.submission_id === s.id) ?? null;
    return {
      id: s.id,
      numero: arr.length - i,
      comentario: s.comentario,
      createdAt: s.created_at,
      empleado: names.get(s.empleado_id) ?? "Empleado",
      photos: (photos ?? [])
        .filter((p) => p.submission_id === s.id)
        .map((p) => ({ id: p.id, url: urlByPath.get(p.storage_path) ?? null, createdAt: p.created_at })),
      review: review
        ? {
            resultado: review.resultado,
            motivo: review.motivo,
            revisor: names.get(review.revisor_id) ?? "Revisor",
            createdAt: review.created_at,
          }
        : null,
    };
  });

  const latest = submissions[0] ?? null;
  const lastRejection = task.estado === "rechazada" ? latest?.review : null;
  const isManager = profile.rol !== "empleado";
  const canReview = isManager && task.estado === "en_revision" && !!latest && !latest.review;

  return (
    <div className="space-y-8">
      <Link href="/tareas" className="inline-flex h-11 items-center gap-2 text-sm font-medium text-ink-muted hover:text-ink">
        <ArrowLeft className="size-5" aria-hidden />
        Volver a Tareas
      </Link>

      {lastRejection && profile.rol === "empleado" && (
        <div role="alert" className="flex gap-3 rounded-card border border-danger/25 bg-danger-soft p-4 text-st-rechazada">
          <AlertTriangle className="mt-0.5 size-5 shrink-0" aria-hidden />
          <div>
            <p className="font-semibold">Te pidieron cambios ({lastRejection.revisor})</p>
            <p className="mt-1">«{lastRejection.motivo}»</p>
            <p className="mt-2 text-sm">Corregí lo que te piden y volvé a entregar el trabajo.</p>
          </div>
        </div>
      )}

      <header className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge estado={task.estado} />
          {isOverdue(task) && <OverdueBadge />}
        </div>
        <h1 className="display">{task.titulo}</h1>
        <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-muted">
          <div>
            <dt className="sr-only">Prioridad</dt>
            <dd>
              <PriorityLabel prioridad={task.prioridad} />
            </dd>
          </div>
          <div className="inline-flex items-center gap-1.5">
            <dt className="sr-only">Fecha límite</dt>
            <CalendarClock className="size-5" aria-hidden />
            <dd>{formatDeadline(task.fecha_limite)}</dd>
          </div>
          {task.ubicacion && (
            <div className="inline-flex items-center gap-1.5">
              <dt className="sr-only">Ubicación</dt>
              <MapPin className="size-5" aria-hidden />
              <dd>{task.ubicacion}</dd>
            </div>
          )}
          <div className="inline-flex items-center gap-1.5">
            <dt className="sr-only">Asignada a</dt>
            <UserRound className="size-5" aria-hidden />
            <dd>
              {isManager ? `Asignada a ${names.get(task.asignado_a) ?? "—"}` : `Te la asignó ${names.get(task.creado_por) ?? "tu encargado"}`}
            </dd>
          </div>
        </dl>
      </header>

      <div className={canReview ? "grid gap-8 lg:grid-cols-[1fr_1.3fr]" : "space-y-8"}>
        <section aria-labelledby="desc" className="space-y-2">
          <h2 id="desc" className="eyebrow">
            {canReview ? "Lo que se pidió" : "Descripción"}
          </h2>
          <p className="whitespace-pre-line text-ink">{task.descripcion || "Sin descripción."}</p>
        </section>

        {canReview && latest && (
          <section aria-labelledby="revisar" className="space-y-4">
            <h2 id="revisar" className="eyebrow">
              Entrega para revisar
            </h2>
            <SubmissionCard submission={latest} highlight />
          </section>
        )}
      </div>

      <TaskActions
        taskId={task.id}
        estado={task.estado}
        rol={profile.rol}
        userId={profile.id}
        isAssignee={task.asignado_a === profile.id}
        reviewSubmissionId={canReview ? latest!.id : null}
      />

      {submissions.length > (canReview ? 1 : 0) && (
        <section aria-labelledby="entregas" className="space-y-3">
          <h2 id="entregas" className="eyebrow">
            {canReview ? "Entregas anteriores" : "Entregas"}
          </h2>
          <div className="space-y-3">
            {submissions.slice(canReview ? 1 : 0).map((s) => (
              <SubmissionCard key={s.id} submission={s} />
            ))}
          </div>
        </section>
      )}

      {(history?.length ?? 0) > 0 && (
        <details className="group rounded-card glass">
          <summary className="flex h-12 cursor-pointer items-center px-4 text-sm font-semibold text-ink-muted">
            Historial de cambios ({history!.length})
          </summary>
          <ol className="space-y-2 border-t border-line p-4 text-sm">
            {history!.map((h) => (
              <li key={h.id} className="flex flex-wrap gap-x-2 text-ink-muted">
                <span className="tabular-nums text-ink-faint">{formatDateTime(h.created_at)}</span>
                <span>
                  {names.get(h.usuario_id ?? "") ?? "Sistema"} · {describeHistory(h.accion, h.detalle, names)}
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </div>
  );
}

const STATE_WORD: Record<string, string> = {
  pendiente: "pendiente",
  en_progreso: "en progreso",
  en_revision: "en revisión",
  aprobada: "aprobada",
  rechazada: "rechazada",
};

function describeHistory(accion: string, detalle: unknown, names: Map<string, string>) {
  const d = (detalle ?? {}) as Record<string, string>;
  if (accion === "creada") return "creó la tarea";
  if (accion === "cambio_estado") return `la pasó a ${STATE_WORD[d.a] ?? d.a}`;
  if (accion === "reasignada") return `la reasignó a ${names.get(d.a) ?? "otra persona"}`;
  if (accion === "editada") return `editó ${Object.keys(d).join(", ").replace("fecha_limite", "fecha límite")}`;
  return accion;
}
