import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/kit/field";
import { PeopleManager } from "./people-manager";

export const metadata: Metadata = { title: "Personas" };

export default async function PersonasPage() {
  const me = await requireRole(["jefe"]);
  const supabase = await createClient();
  const { data: people, error } = await supabase
    .from("profiles")
    .select("id, nombre, email, rol, encargado_id, activo")
    .order("nombre");

  return (
    <div className="space-y-8">
      <div>
        <h1 className="display">Personas</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Quién usa la app, con qué rol y en qué equipo. Las bajas no borran a nadie: conservan su historial.
        </p>
      </div>
      {error ? (
        <Alert title="No pudimos cargar las personas">Revisá tu conexión y recargá la página.</Alert>
      ) : (
        <PeopleManager people={people ?? []} meId={me.id} />
      )}
    </div>
  );
}
