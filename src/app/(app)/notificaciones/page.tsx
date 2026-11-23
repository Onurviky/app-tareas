import type { Metadata } from "next";
import { requireRole } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Alert } from "@/components/kit/field";
import { NotificationsList } from "./notifications-list";

export const metadata: Metadata = { title: "Notificaciones" };

export default async function NotificacionesPage() {
  const me = await requireRole(["jefe", "encargado", "empleado"]);
  const supabase = await createClient();
  const [{ data: items, error }, { data: pref }] = await Promise.all([
    supabase
      .from("notifications")
      .select("id, titulo, cuerpo, task_id, leida_at, created_at")
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.from("notification_preferences").select("email").eq("user_id", me.id).maybeSingle(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="display">Notificaciones</h1>
        <p className="mt-1 text-sm text-ink-soft">
          Tareas nuevas, entregas para revisar, vencimientos y respuestas a tus entregas. Se guardan los últimos 100 avisos.
        </p>
      </div>
      {error ? (
        <Alert title="No pudimos cargar tus avisos">Revisá tu conexión y recargá la página.</Alert>
      ) : (
        <NotificationsList items={items ?? []} email={pref?.email ?? true} correoPara={me.email} />
      )}
    </div>
  );
}
