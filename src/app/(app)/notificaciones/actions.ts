"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { createClient } from "@/lib/supabase/server";

// RLS: cada uno solo ve y marca sus propios avisos.

export async function markNotificationRead(id: string): Promise<ActionResult> {
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Aviso inválido." };
  const supabase = await createClient();
  const { error } = await supabase.from("notifications").update({ leida_at: new Date().toISOString() }).eq("id", id).is("leida_at", null);
  if (error) return { ok: false, error: friendlyError(error) };
  return { ok: true };
}

export async function markAllNotificationsRead(): Promise<ActionResult> {
  const me = await getCurrentProfile();
  if (!me?.activo) return { ok: false, error: "Tu sesión venció. Volvé a ingresar." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("notifications")
    .update({ leida_at: new Date().toISOString() })
    .eq("user_id", me.id)
    .is("leida_at", null);
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/notificaciones");
  return { ok: true, message: "Marcaste todo como leído." };
}

export async function setEmailNotifications(email: boolean): Promise<ActionResult> {
  const me = await getCurrentProfile();
  if (!me?.activo) return { ok: false, error: "Tu sesión venció. Volvé a ingresar." };
  const supabase = await createClient();
  const { error } = await supabase.from("notification_preferences").upsert({ user_id: me.id, email }, { onConflict: "user_id" });
  if (error) return { ok: false, error: friendlyError(error) };
  revalidatePath("/notificaciones");
  return {
    ok: true,
    message: email ? "Vas a recibir los avisos también por email." : "Ya no te mandamos emails. Los avisos siguen en la campanita.",
  };
}
