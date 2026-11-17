"use server";

import { z } from "zod";
import { emailHabilitado, enviarRecuperacion, siteUrl } from "@/lib/email";
import { permitirIntento } from "@/lib/registro";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export type RecuperarState = { error?: string; enviado?: boolean; email?: string };

/**
 * Manda el link para elegir una contraseña nueva. Siempre responde lo mismo,
 * exista o no la cuenta, para no revelar qué emails están registrados.
 */
export async function pedirRecuperacion(_prev: RecuperarState, fd: FormData): Promise<RecuperarState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  if (!z.email().safeParse(email).success) return { error: "Ese email no es válido.", email };
  if (!emailHabilitado()) {
    return { error: "La recuperación por email todavía no está activada. Pedile a tu jefe que te genere una contraseña nueva desde Personas.", email };
  }
  if (!(await permitirIntento("recuperar"))) {
    return { error: "Hubo demasiados pedidos desde esta conexión. Esperá una hora y probá de nuevo.", email };
  }

  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.generateLink({ type: "recovery", email });
  if (!error && data?.properties?.hashed_token) {
    const link = `${await siteUrl()}/auth/confirmar?token_hash=${encodeURIComponent(data.properties.hashed_token)}&type=recovery`;
    try {
      await enviarRecuperacion(email, link);
    } catch {
      return { error: "No pudimos mandar el email. Probá de nuevo en unos minutos.", email };
    }
  }
  return { enviado: true, email };
}

export type NuevaState = { error?: string };

/** Guarda la contraseña nueva (la sesión la abrió el link del email). */
export async function guardarNuevaContrasena(_prev: NuevaState, fd: FormData): Promise<NuevaState> {
  const password = String(fd.get("password") ?? "");
  if (password.length < 10) return { error: "Usá al menos 10 caracteres." };
  if (password.length > 72) return { error: "Máximo 72 caracteres." };
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { error: "El link venció. Pedí uno nuevo desde «Olvidé mi contraseña»." };
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return {
      error: /different|same/i.test(error.message)
        ? "La contraseña nueva tiene que ser distinta de la anterior."
        : "No pudimos guardar la contraseña. Probá de nuevo.",
    };
  }
  redirect("/tareas?clave=ok");
}
