import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/kit/field";
import { CodigoCard } from "./codigo-card";
import { PeopleManager } from "./people-manager";

export const metadata: Metadata = { title: "Personas" };

export default async function PersonasPage({ searchParams }: { searchParams: Promise<{ bienvenida?: string }> }) {
  const me = await requireRole(["jefe"]);
  const supabase = await createClient();
  const [{ data: people, error }, { data: codigo }, { bienvenida }] = await Promise.all([
    supabase.from("profiles").select("id, nombre, email, rol, encargado_id, activo").order("nombre"),
    supabase.rpc("get_codigo_union"),
    searchParams,
  ]);
  const sinEquipo = (people ?? []).filter((p) => p.activo && p.rol === "empleado" && !p.encargado_id).length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="display">Personas</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Quién usa la app, con qué rol y en qué equipo. Las bajas no borran a nadie: conservan su historial.
        </p>
      </div>
      {codigo?.[0] && <CodigoCard codigo={codigo[0].codigo} activo={codigo[0].activo} bienvenida={bienvenida === "1"} />}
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
