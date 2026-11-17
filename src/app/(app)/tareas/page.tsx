import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/kit/field";
import { TaskList } from "./task-list";

export const metadata: Metadata = { title: "Tareas" };

export default async function TareasPage({ searchParams }: { searchParams: Promise<{ vista?: string; bienvenida?: string; clave?: string }> }) {
  const profile = await requireRole(["jefe", "encargado", "empleado"]);
  const { vista, bienvenida, clave } = await searchParams;
  const supabase = await createClient();

  // RLS decide qué tareas ve cada uno: el empleado las suyas, el encargado las de
  // su equipo y el jefe todas.
  const [{ data: tasks, error }, { data: people }] = await Promise.all([
    supabase.from("tasks").select("*").order("created_at", { ascending: false }),
    supabase.from("profiles").select("id, nombre"),
  ]);

  const names = Object.fromEntries((people ?? []).map((p) => [p.id, p.nombre]));

  return (
    <div className="space-y-8">
      <div>
        <h1 className="display">Tareas</h1>
        <p className="mt-1 text-sm text-ink-soft">
          {profile.rol === "empleado"
            ? "Lo que tenés asignado. Abrí una tarea para empezarla o entregarla."
            : profile.rol === "encargado"
              ? "Las tareas de tu equipo. Las entregas para revisar aparecen primero."
              : "Todas las tareas de la organización."}
        </p>
      </div>

      {clave === "ok" && <Alert tone="success" title="Listo: guardaste tu contraseña nueva." />}
      {bienvenida === "1" && (
        <Alert tone="success" title={`¡Te sumaste a ${profile.orgNombre ?? "tu empresa"}!`}>
          Tu jefe te va a asignar un equipo y tareas. Cuando tengas una, va a aparecer acá.
        </Alert>
      )}
      {error ? (
        <Alert title="No pudimos cargar las tareas">Revisá tu conexión y recargá la página.</Alert>
      ) : (
        <TaskList
          tasks={tasks ?? []}
          names={names}
          rol={profile.rol}
          initialView={vista === "terminadas" ? "terminadas" : "faltantes"}
        />
      )}
    </div>
  );
}
