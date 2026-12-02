import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Plus, Repeat } from "lucide-react";
import { requireStation } from "@/lib/estacion";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/kit/field";
import { buttonClass } from "@/components/kit/button-styles";
import { EmptyState } from "@/components/kit/task-bits";
import { describeRule, formatDay, nextOccurrence, todayIn } from "@/lib/recurrence";
import { SeriesList, type SeriesView } from "./series-list";

export const metadata: Metadata = { title: "Tareas repetitivas" };

export default async function SeriesPage() {
  const { me, station } = await requireStation(["jefe", "encargado"]);
  const supabase = await createClient();
  // RLS: el dueño ve todas las series; el encargado, las de su equipo.
  const [{ data: series, error }, { data: people }] = await Promise.all([
    supabase.from("task_templates").select("*").eq("station_id", station.id).order("titulo"),
    supabase.from("profiles").select("id, nombre"),
  ]);
  const names = new Map((people ?? []).map((p) => [p.id, p.nombre]));
  const today = todayIn();

  const views: SeriesView[] = (series ?? []).map((s) => {
    const proxima = s.pausada ? null : nextOccurrence(s, today);
    const terminada = !!s.fecha_fin && s.fecha_fin < today;
    return {
      id: s.id,
      titulo: s.titulo,
      asignado: names.get(s.asignado_a) ?? "—",
      regla: describeRule(s),
      pausada: s.pausada,
      terminada,
      proxima: proxima ? formatDay(proxima) : null,
      hasta: s.fecha_fin ? formatDay(s.fecha_fin) : null,
    };
  });

  return (
    <div className="space-y-8">
      <Link href="/tareas" className="inline-flex h-11 items-center gap-2 text-sm font-medium text-ink-muted hover:text-ink">
        <ArrowLeft className="size-5" aria-hidden />
        Volver a Tareas
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="display">Tareas repetitivas</h1>
          <p className="mt-1 text-sm text-ink-soft">
            {me.rol === "encargado" ? "Las series de tu equipo" : `Las series de ${station.nombre}`}. Cada repetición le
            llega al empleado el mismo día como una tarea nueva.
          </p>
        </div>
        {/* Link común: un componente de servidor no puede pasarle un ícono a ButtonLink (es de cliente). */}
        <Link href="/asignar?repetir=1" className={buttonClass("primary")}>
          <Plus className="size-5" aria-hidden />
          <span>Nueva tarea repetitiva</span>
        </Link>
      </div>

      {error ? (
        <Alert title="No pudimos cargar las series">Revisá tu conexión y recargá la página.</Alert>
      ) : views.length === 0 ? (
        <EmptyState icon={Repeat} title="Todavía no hay tareas repetitivas">
          Creá una con «Nueva tarea repetitiva»: por ejemplo, una limpieza diaria o un control semanal.
        </EmptyState>
      ) : (
        <SeriesList series={views} />
      )}
    </div>
  );
}
