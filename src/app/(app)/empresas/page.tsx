import type { Metadata } from "next";
import Link from "next/link";
import { Building2, ChevronRight, MapPin, Phone } from "lucide-react";
import { requireRole } from "@/lib/auth";
import { getActiveStation } from "@/lib/estacion";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/kit/field";
import { EmptyState } from "@/components/kit/task-bits";
import { CompanyButton } from "./forms";

export const metadata: Metadata = { title: "Empresas" };

type Row = {
  id: string;
  nombre: string;
  telefono: string | null;
  direccion: string | null;
  stations: { id: string }[];
};

export default async function EmpresasPage() {
  await requireRole(["jefe"]);
  const supabase = await createClient();
  const [{ data, error }, activa] = await Promise.all([
    supabase.from("companies").select("id, nombre, telefono, direccion, stations(id)").order("nombre"),
    getActiveStation(),
  ]);
  const companies = (data ?? []) as unknown as Row[];

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="display">Tus empresas</h1>
          <p className="mt-1 text-sm text-ink-soft">Elegí una empresa y después la estación en la que querés trabajar.</p>
        </div>
        <CompanyButton />
      </div>

      {activa && (
        <Alert tone="info" title={`Estás trabajando en ${activa.empresaNombre} › ${activa.nombre}`}>
          Podés cambiar de estación cuando quieras desde el selector de arriba.
        </Alert>
      )}

      {error ? (
        <Alert title="No pudimos cargar tus empresas">Revisá tu conexión y recargá la página.</Alert>
      ) : companies.length === 0 ? (
        <EmptyState icon={Building2} title="Todavía no tenés empresas">
          Creá la primera con «Nueva empresa».
        </EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {companies.map((c) => (
            <li key={c.id}>
              <Link
                href={`/empresas/${c.id}`}
                className="group glass flex h-full items-start gap-4 rounded-card p-5 hover:bg-subtle"
              >
                <span
                  aria-hidden
                  className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent-soft text-accent-text"
                >
                  <Building2 className="size-6" />
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate text-lg font-semibold text-ink">{c.nombre}</p>
                  <p className="text-sm text-ink-soft">
                    {c.stations.length} {c.stations.length === 1 ? "estación" : "estaciones"}
                  </p>
                  {c.direccion && (
                    <p className="flex items-center gap-1.5 truncate text-sm text-ink-soft">
                      <MapPin className="size-4 shrink-0" aria-hidden />
                      {c.direccion}
                    </p>
                  )}
                  {c.telefono && (
                    <p className="flex items-center gap-1.5 text-sm text-ink-soft">
                      <Phone className="size-4 shrink-0" aria-hidden />
                      {c.telefono}
                    </p>
                  )}
                </div>
                <ChevronRight className="mt-3 size-5 shrink-0 text-ink-faint group-hover:text-ink" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
