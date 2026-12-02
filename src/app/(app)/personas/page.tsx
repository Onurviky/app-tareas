import type { Metadata } from "next";
import { requireStation } from "@/lib/estacion";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/kit/field";
import { CodigoCard } from "./codigo-card";
import { PeopleManager } from "./people-manager";

export const metadata: Metadata = { title: "Personas" };

export default async function PersonasPage({ searchParams }: { searchParams: Promise<{ bienvenida?: string }> }) {
  const { me, station } = await requireStation(["jefe"]);
  const supabase = await createClient();
  const [{ data: people, error }, { data: codigo }, { bienvenida }] = await Promise.all([
    // La gente de la estación activa, más los jefes (que ven todas las estaciones).
    supabase
      .from("profiles")
      .select("id, nombre, email, telefono, rol, encargado_id, activo")
      .or(`station_id.eq.${station.id},rol.eq.jefe`)
      .order("nombre"),
    supabase.rpc("get_codigo_union", { p_station: station.id }),
    searchParams,
  ]);
  const sinEquipo = (people ?? []).filter((p) => p.activo && p.rol === "empleado" && !p.encargado_id).length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="display">Personas</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Quién trabaja en {station.empresaNombre} › {station.nombre}, con qué rol y en qué equipo. Las bajas no borran a
          nadie: conservan su historial.
        </p>
      </div>
      {codigo?.[0] && (
        <CodigoCard
          key={station.id}
          codigo={codigo[0].codigo}
          activo={codigo[0].activo}
          estacion={station.nombre}
          bienvenida={bienvenida === "1"}
        />
      )}
      {sinEquipo > 0 && (
        <Alert tone="warning" title={`${sinEquipo} ${sinEquipo === 1 ? "persona está" : "personas están"} sin equipo`}>
          Asignales un encargado con «Editar» para que puedan recibir tareas de su equipo.
        </Alert>
      )}
      {error ? (
        <Alert title="No pudimos cargar las personas">Revisá tu conexión y recargá la página.</Alert>
      ) : (
        <PeopleManager people={people ?? []} meId={me.id} />
      )}
    </div>
  );
}
