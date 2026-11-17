"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { HOME_BY_ROLE } from "@/lib/auth";

const schema = z.object({
  email: z.email("Ingresá un email válido").trim().toLowerCase(),
  password: z.string().min(6, "La contraseña tiene al menos 6 caracteres"),
});

export type LoginState = { error?: string; email?: string };

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = schema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const email = String(formData.get("email") ?? "");
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Datos inválidos", email };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) {
    if (error?.code === "email_not_confirmed") {
      return { error: "Todavía no confirmaste tu email. Buscá el correo que te mandamos (mirá en Spam) y tocá el link.", email };
    }
    return { error: "Email o contraseña incorrectos", email };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("rol, activo, organization:organizations(activo)")
    .eq("id", data.user.id)
    .single();

  const orgActiva = !!(profile as unknown as { organization: { activo: boolean } | null } | null)?.organization?.activo;
  if (!profile || !profile.activo || !orgActiva) {
    await supabase.auth.signOut();
    return { error: "Tu usuario o tu empresa no tienen acceso en este momento. Hablá con tu jefe.", email };
  }

  redirect(HOME_BY_ROLE[profile.rol]);
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
