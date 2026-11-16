import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { UserX } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/kit/task-bits";
import { ButtonLink } from "@/components/kit/button";
import { TaskForm, type Assignee } from "./task-form";

export const metadata: Metadata = { title: "Asignar tarea" };

export default async function AsignarPage({ searchParams }: { searchParams: Promise<{ editar?: string }> }) {
  const me = await requireRole(["jefe", "encargado"]);
  const { editar } = await searchParams;
  const supabase = await createClient();

  // El jefe asigna a cualquier empleado activo; el encargado solo a su equipo.
  let query = supabase.from("profiles").select("id, nombre, encargado_id").eq("rol", "empleado").eq("activo", true).order("nombre");
  if (me.rol === "encargado") query = query.eq("encargado_id", me.id);
  const [{ data: empleados }, { data: encargados }] = await Promise.all([
    query,
    supabase.from("profiles").select("id, nombre").eq("rol", "encargado"),
  ]);

  const teamName = new Map((encargados ?? []).map((e) => [e.id, e.nombre]));
  const assignees: Assignee[] = (empleados ?? []).map((e) => ({
    id: e.id,
    nombre: e.nombre,
    equipo: e.encargado_id ? `Equipo de ${teamName.get(e.encargado_id) ?? "—"}` : "Sin equipo",
  }));

  let editing = null;
  if (editar) {
    const { data } = await supabase.from("tasks").select("*").eq("id", editar).maybeSingle();
    if (!data) notFound();
    editing = data;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="display">{editing ? "Editar tarea" : "Asignar una tarea"}</h1>
        <p className="mt-1 text-sm text-ink-soft">
          {editing
            ? "Los cambios quedan registrados en el historial de la tarea."
            : me.rol === "encargado"
              ? "Solo podés asignar tareas a las personas de tu equipo."
              : "Podés asignar tareas a cualquier empleado activo."}
        </p>
      </div>

      {assignees.length === 0 ? (
        <EmptyState icon={UserX} title="No hay personas para asignar">
          {me.rol === "encargado" ? (
            "Todavía no tenés empleados en tu equipo. Pedile al jefe que te asigne gente."
          ) : (
            <div className="space-y-4">
              <p>Primero agregá empleados en Personas.</p>
              <ButtonLink href="/personas">Ir a Personas</ButtonLink>
            </div>
          )}
        </EmptyState>
      ) : (
        <TaskForm assignees={assignees} editing={editing} groupByTeam={me.rol === "jefe"} />
      )}
    </div>
  );
}
