import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin, Phone, Store } from "lucide-react";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { getActiveStation } from "@/lib/estacion";
import { createClient } from "@/lib/supabase/server";
import { EmptyState } from "@/components/kit/task-bits";
import { CompanyButton, EnterStationButton, StationButton } from "../forms";

export const metadata: Metadata = { title: "Estaciones" };

type Station = { id: string; nombre: string; telefono: string | null; direccion: string | null };
type Company = { id: string; nombre: string; telefono: string | null; direccion: string | null; stations: Station[] };

export default async function EmpresaPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRole(["jefe"]);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await createClient();
  const [{ data }, activa] = await Promise.all([
    supabase
      .from("companies")
      .select("id, nombre, telefono, direccion, stations(id, nombre, telefono, direccion)")
      .eq("id", id)
      .order("nombre", { referencedTable: "stations" })
      .maybeSingle(),
    getActiveStation(),
  ]);
  const company = data as unknown as Company | null;
  if (!company) notFound();

  return (
    <div className="space-y-8">
      <Link href="/empresas" className="inline-flex h-11 items-center gap-2 text-sm font-medium text-ink-soft hover:text-ink">
        <ArrowLeft className="size-5" aria-hidden />
        Todas las empresas
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <h1 className="display">{company.nombre}</h1>
          {company.direccion && (
            <p className="flex items-center gap-1.5 text-sm text-ink-soft">
              <MapPin className="size-4" aria-hidden />
              {company.direccion}
            </p>
          )}
          {company.telefono && (
            <p className="flex items-center gap-1.5 text-sm text-ink-soft">
              <Phone className="size-4" aria-hidden />
              {company.telefono}
            </p>
          )}
        </div>
        <CompanyButton company={company} />
      </div>

      <section aria-labelledby="estaciones" className="space-y-3">
        <div className="flex items-center justify-between gap-4">
          <h2 id="estaciones" className="eyebrow">
            Estaciones <span className="font-normal text-ink-faint">· {company.stations.length}</span>
          </h2>
          <StationButton companyId={company.id} />
        </div>

        {company.stations.length === 0 ? (
          <EmptyState icon={Store} title="Esta empresa no tiene estaciones">
            Creá la primera con «Nueva estación».
          </EmptyState>
        ) : (
          <ul className="divide-y divide-line overflow-hidden rounded-card glass">
            {company.stations.map((s) => (
              <li key={s.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ink">
                    {s.nombre}
                    {activa?.id === s.id && <span className="ml-2 text-sm font-normal text-accent-text">(actual)</span>}
                  </p>
                  <p className="truncate text-sm text-ink-soft">
                    {[s.direccion, s.telefono].filter(Boolean).join(" · ") || "Sin dirección ni teléfono"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 sm:justify-end">
                  <StationButton companyId={company.id} station={s} />
                  <EnterStationButton stationId={s.id} nombre={s.nombre} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
