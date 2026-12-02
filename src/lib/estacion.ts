import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentProfile, requireRole, SIGN_OUT_INACTIVE, type CurrentProfile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@/lib/database.types";

/** Cookie con la estación que eligió el dueño. Es solo navegación: la seguridad la pone RLS. */
export const STATION_COOKIE = "estacion";

export type ActiveStation = { id: string; nombre: string; empresaId: string; empresaNombre: string };
export type CompanyWithStations = { id: string; nombre: string; stations: { id: string; nombre: string }[] };

/**
 * Estación en la que está trabajando el usuario (cacheada por request).
 * - Jefe: la que eligió en el selector (cookie), si sigue siendo suya.
 * - Encargado / empleado: siempre la propia.
 */
export const getActiveStation = cache(async (): Promise<ActiveStation | null> => {
  const me = await getCurrentProfile();
  if (!me?.activo) return null;
  const id = me.rol === "jefe" ? (await cookies()).get(STATION_COOKIE)?.value : me.station_id;
  if (!id || !z.uuid().safeParse(id).success) return null;

  const supabase = await createClient();
  const { data } = await supabase
    .from("stations")
    .select("id, nombre, company:companies(id, nombre)")
    .eq("id", id)
    .maybeSingle();
  const row = data as unknown as { id: string; nombre: string; company: { id: string; nombre: string } | null } | null;
  if (!row?.company) return null;
  return { id: row.id, nombre: row.nombre, empresaId: row.company.id, empresaNombre: row.company.nombre };
});

/** Empresas del dueño con sus estaciones, para el selector del header. */
export const getOwnerCompanies = cache(async (): Promise<CompanyWithStations[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("companies")
    .select("id, nombre, stations(id, nombre)")
    .order("nombre")
    .order("nombre", { referencedTable: "stations" });
  return (data ?? []) as unknown as CompanyWithStations[];
});

/**
 * Exige rol y una estación activa. El jefe sin estación elegida va al
 * selector de empresas; un encargado/empleado sin estación queda sin acceso.
 */
export async function requireStation(allowed: UserRole[]): Promise<{ me: CurrentProfile; station: ActiveStation }> {
  const me = await requireRole(allowed);
  const station = await getActiveStation();
  if (!station) redirect(me.rol === "jefe" ? "/empresas" : SIGN_OUT_INACTIVE);
  return { me, station };
}
