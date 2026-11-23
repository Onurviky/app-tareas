import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UserX } from "lucide-react";
import { loadAttachments } from "@/lib/attachments";
import { requireStation } from "@/lib/estacion";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/kit/task-bits";
import { ButtonLink } from "@/components/kit/button";
import { TaskForm, type Assignee } from "./task-form";

export const metadata: Metadata = { title: "Asignar tarea" };

export default async function AsignarPage({
  searchParams,
}: {
  searchParams: Promise<{ editar?: string; serie?: string; repetir?: string }>;
}) {
  const { me, station } = await requireStation(["jefe", "encargado"]);
  const { editar, serie, repetir } = await searchParams;
  const supabase = await createClient();

  // Solo gente de la estación activa: el dueño asigna a cualquier empleado; el encargado solo a su equipo.
  let query = supabase
    .from("profiles")
    .select("id, nombre, encargado_id")
    .eq("rol", "empleado")
    .eq("activo", true)
    .eq("station_id", station.id)
    .order("nombre");
  if (me.rol === "encargado") query = query.eq("encargado_id", me.id);
  const [{ data: empleados }, { data: encargados }] = await Promise.all([
    query,
    supabase.from("profiles").select("id, nombre").eq("rol", "encargado").eq("station_id", station.id),
  ]);

  const teamName = new Map((encargados ?? []).map((e) => [e.id, e.nombre]));
  const assignees: Assignee[] = (empleados ?? []).map((e) => ({
    id: e.id,
    nombre: e.nombre,
    equipo: e.encargado_id ? `Equipo de ${teamName.get(e.encargado_id) ?? "—"}` : "Sin equipo",
  }));

  let editing = null;
  if (editar) {
    // Solo tareas de la estación activa (la lista de personas es de esta estación).
    const { data } = await supabase.from("tasks").select("*").eq("id", editar).eq("station_id", station.id).maybeSingle();
    if (!data) notFound();
    editing = data;
  }

  let editingSeries = null;
  if (serie && !editing) {
    const { data } = await supabase.from("task_templates").select("*").eq("id", serie).eq("station_id", station.id).maybeSingle();
    if (!data) notFound();
    editingSeries = data;
  }

  const attachments = editing
    ? await loadAttachments(supabase, { kind: "task", id: editing.id })
    : editingSeries
      ? await loadAttachments(supabase, { kind: "template", id: editingSeries.id })
      : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="display">
          {editingSeries ? "Editar tarea repetitiva" : editing ? "Editar tarea" : "Asignar una tarea"}
        </h1>
        <p className="mt-1 text-sm text-ink-soft">
          {editingSeries
            ? "Los cambios se aplican a las repeticiones de hoy en adelante que todavía no se empezaron."
            : editing
            ? "Los cambios quedan registrados en el historial de la tarea."
            : me.rol === "encargado"
              ? "Solo podés asignar tareas a las personas de tu equipo."
              : `Podés asignar tareas a cualquier empleado activo de ${station.nombre}.`}
        </p>
      </div>

      {assignees.length === 0 ? (
        <EmptyState icon={UserX} title="No hay personas para asignar">
          {me.rol === "encargado" ? (
            "Todavía no tenés empleados en tu equipo. Pedile al jefe que te asigne gente."
          ) : (
            <div className="space-y-4">
              <p>{station.nombre} todavía no tiene empleados. Agregalos en Personas.</p>
              <ButtonLink href="/personas">Ir a Personas</ButtonLink>
            </div>
          )}
        </EmptyState>
      ) : (
        <TaskForm
          key={editingSeries?.id ?? editing?.id ?? (repetir ? "nueva-serie" : "nueva")}
          assignees={assignees}
          editing={editing}
          editingSeries={editingSeries}
          startRepeating={repetir === "1"}
          stationId={station.id}
          initialAttachments={attachments.map(({ id, nombre, tipo, tamano }) => ({ id, nombre, tipo, tamano }))}
          groupByTeam={me.rol === "jefe"}
        />
      )}
    </div>
  );
}
