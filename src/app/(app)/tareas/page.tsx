import type { Metadata } from "next";
import { requireStation } from "@/lib/estacion";
import { createClient } from "@/lib/supabase/server";
import { Repeat } from "lucide-react";
import { Alert } from "@/components/kit/field";
import Link from "next/link";
import { buttonClass } from "@/components/kit/button-styles";
import { TaskList } from "./task-list";

export const metadata: Metadata = { title: "Tareas" };

export default async function TareasPage({ searchParams }: { searchParams: Promise<{ vista?: string; bienvenida?: string; clave?: string }> }) {
  const { me: profile, station } = await requireStation(["jefe", "encargado", "empleado"]);
  const { vista, bienvenida, clave } = await searchParams;
  const supabase = await createClient();

  // RLS decide qué tareas ve cada uno: el empleado las suyas, el encargado las de
  // su equipo y el dueño las de todas sus estaciones. Acá se filtra por la estación activa.
  const [{ data: tasks, error }, { data: people }] = await Promise.all([
    supabase.from("tasks").select("*").eq("station_id", station.id).order("created_at", { ascending: false }),
    supabase.from("profiles").select("id, nombre"),
  ]);

  const names = Object.fromEntries((people ?? []).map((p) => [p.id, p.nombre]));

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="display">Tareas</h1>
        <p className="mt-1 text-sm text-ink-soft">
          {profile.rol === "empleado"
            ? "Lo que tenés asignado. Abrí una tarea para empezarla o entregarla."
            : profile.rol === "encargado"
              ? "Las tareas de tu equipo. Las entregas para revisar aparecen primero."
              : `Todas las tareas de ${station.nombre}.`}
        </p>
      </div>
        {profile.rol !== "empleado" && (
          // Link común: un componente de servidor no puede pasarle un ícono a ButtonLink (es de cliente).
          <Link href="/tareas/series" className={buttonClass("secondary")}>
            <Repeat className="size-5" aria-hidden />
            <span>Tareas repetitivas</span>
          </Link>
        )}
      </div>

      {clave === "ok" && <Alert tone="success" title="Listo: guardaste tu contraseña nueva." />}
      {bienvenida === "1" && (
        <Alert tone="success" title={`¡Te sumaste a ${station.empresaNombre} · ${station.nombre}!`}>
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
