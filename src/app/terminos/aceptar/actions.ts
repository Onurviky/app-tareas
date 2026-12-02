"use server";

import { redirect } from "next/navigation";
import { getCurrentProfile, HOME_BY_ROLE } from "@/lib/auth";
import { friendlyError } from "@/lib/errors";
import { TERMS_VERSION } from "@/lib/legal";
import { createClient } from "@/lib/supabase/server";

/** Guarda la aceptación de la versión vigente (fecha del servidor) y entra a la app. */
export async function acceptTerms(): Promise<{ ok: false; error: string } | undefined> {
  const me = await getCurrentProfile();
  if (!me?.activo) return { ok: false, error: "Tu sesión venció. Volvé a ingresar." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("accept_terms", { p_version: TERMS_VERSION });
  if (error) return { ok: false, error: friendlyError(error, "No pudimos guardar tu aceptación. Probá de nuevo.") };
  redirect(HOME_BY_ROLE[me.rol]);
}
