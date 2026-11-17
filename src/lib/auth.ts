import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Profile, UserRole } from "@/lib/database.types";

/** Cierra la sesión del usuario desactivado (evita el bucle /login ↔ /). */
export const SIGN_OUT_INACTIVE = "/auth/salir?motivo=inactivo";

export const HOME_BY_ROLE: Record<UserRole, string> = {
  jefe: "/tareas",
  encargado: "/tareas",
  empleado: "/tareas",
};

/** Perfil del usuario logueado (cacheado por request). null si no hay sesión. */
export const getCurrentProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  // Firma del JWT verificada localmente (sin consultar a Auth). La sesión
  // vencida ya la refrescó el middleware. RLS sigue validando todo en la base.
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return null;

  const { data } = await supabase.from("profiles").select("*").eq("id", userId).single();
  return data ?? null;
});

/**
 * Exige sesión, usuario activo y uno de los roles permitidos.
 * La seguridad real está en RLS; esto es para la navegación.
 */
export async function requireRole(allowed: UserRole[]): Promise<Profile> {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/auth/salir"); // sesión válida sin perfil: cerrarla
  if (!profile.activo) redirect(SIGN_OUT_INACTIVE);
  if (!allowed.includes(profile.rol)) redirect(HOME_BY_ROLE[profile.rol]);
  return profile;
}
