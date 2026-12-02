"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { STATION_COOKIE } from "@/lib/estacion";
import { createClient } from "@/lib/supabase/server";

async function requireJefe() {
  const me = await getCurrentProfile();
  if (!me || !me.activo || me.rol !== "jefe") throw new Error("Solo el dueño puede gestionar empresas y estaciones.");
  return me;
}

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres.`)
    .optional()
    .transform((v) => (v ? v : null));

const datosSchema = z.object({
  nombre: z.string().trim().min(2, "Escribí un nombre (mínimo 2 letras).").max(120, "El nombre es muy largo."),
  telefono: optionalText(40).refine((v) => v === null || /^[0-9+()\-\s.]{6,40}$/.test(v), "Ese teléfono no es válido."),
  direccion: optionalText(300),
});

export type DatosInput = z.input<typeof datosSchema>;

// ---------------------------------------------------------------------------
// Elegir estación: guarda la cookie y entra a la vista de esa estación.
// ---------------------------------------------------------------------------
export async function elegirEstacion(stationId: string, destino = "/tareas") {
  await requireJefe();
  if (!z.uuid().safeParse(stationId).success) throw new Error("Estación inválida.");
  // RLS solo devuelve estaciones de la cuenta del dueño.
  const supabase = await createClient();
  const { data } = await supabase.from("stations").select("id").eq("id", stationId).maybeSingle();
  if (!data) throw new Error("No encontramos esa estación.");

  (await cookies()).set(STATION_COOKIE, stationId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  // Solo rutas internas de la app.
  redirect(destino.startsWith("/") && !destino.startsWith("//") ? destino : "/tareas");
}

// ---------------------------------------------------------------------------
// Empresas
// ---------------------------------------------------------------------------
export async function saveCompany(input: DatosInput, id?: string): Promise<ActionResult<{ id: string }>> {
  try {
    await requireJefe();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const parsed = datosSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  const supabase = await createClient();

  if (id) {
    if (!z.uuid().safeParse(id).success) return { ok: false, error: "Empresa inválida." };
    const { data, error } = await supabase.from("companies").update(parsed.data).eq("id", id).select("id").maybeSingle();
    if (error) return { ok: false, error: friendlyError(error) };
    if (!data) return { ok: false, error: "No encontramos esa empresa." };
    revalidatePath("/empresas", "layout");
    return { ok: true, data: { id: data.id }, message: "Guardaste los datos de la empresa." };
  }

  // La cuenta (org_id) y el dueño los fija el trigger con la sesión del jefe.
  const { data, error } = await supabase.from("companies").insert(parsed.data).select("id").single();
  if (error) return { ok: false, error: friendlyError(error, "No pudimos crear la empresa. Probá de nuevo.") };
  // Toda empresa nace con una estación para poder empezar a trabajar.
  const { error: stErr } = await supabase.from("stations").insert({ company_id: data.id, nombre: "Estación principal" });
  if (stErr) return { ok: false, error: friendlyError(stErr, "Creamos la empresa, pero no su primera estación. Agregala a mano.") };
  revalidatePath("/empresas", "layout");
  return { ok: true, data: { id: data.id }, message: `Creaste ${parsed.data.nombre}.` };
}

// ---------------------------------------------------------------------------
// Estaciones
// ---------------------------------------------------------------------------
export async function saveStation(
  input: DatosInput & { companyId: string },
  id?: string,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireJefe();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const parsed = datosSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  if (!z.uuid().safeParse(input.companyId).success) return { ok: false, error: "Empresa inválida." };
  const supabase = await createClient();

  if (id) {
    if (!z.uuid().safeParse(id).success) return { ok: false, error: "Estación inválida." };
    const { data, error } = await supabase.from("stations").update(parsed.data).eq("id", id).select("id").maybeSingle();
    if (error) return { ok: false, error: friendlyError(error) };
    if (!data) return { ok: false, error: "No encontramos esa estación." };
    revalidatePath("/", "layout");
    return { ok: true, data: { id: data.id }, message: "Guardaste los datos de la estación." };
  }

  const { data, error } = await supabase
    .from("stations")
    .insert({ ...parsed.data, company_id: input.companyId })
    .select("id")
    .single();
  if (error) return { ok: false, error: friendlyError(error, "No pudimos crear la estación. Probá de nuevo.") };
  revalidatePath("/", "layout");
  return { ok: true, data: { id: data.id }, message: `Creaste la estación ${parsed.data.nombre}.` };
}
