import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getCurrentProfile, SIGN_OUT_INACTIVE } from "@/lib/auth";
import { getActiveStation, getOwnerCompanies } from "@/lib/estacion";
import { TERMS_VERSION } from "@/lib/legal";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/auth/salir"); // sesión válida sin perfil: cerrarla
  if (!profile.activo) redirect(SIGN_OUT_INACTIVE);
  // Términos: aceptación obligatoria (y de nuevo si cambia la versión).
  // Solo se exige si la columna existe (migración 0012 corrida).
  if ("terminos_version" in profile && profile.terminos_version !== TERMS_VERSION) redirect("/terminos/aceptar");

  const esDueno = profile.rol === "jefe";
  const supabase = await createClient();
  // Reglamento: los empleados tienen que confirmar cada versión nueva.
  const reglamentoPendiente =
    profile.rol === "empleado" ? ((await supabase.rpc("pending_regulation")).data?.length ?? 0) > 0 : false;
  // Campanita: últimos avisos y cantidad sin leer (RLS: solo los propios).
  const [estacion, empresas, { data: avisos }, { count: sinLeer }] = await Promise.all([
    getActiveStation(),
    esDueno ? getOwnerCompanies() : null,
    supabase
      .from("notifications")
      .select("id, titulo, cuerpo, task_id, leida_at, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("leida_at", null),
  ]);

  return (
    <AppShell
      userId={profile.id}
      nombre={profile.nombre}
      rol={profile.rol}
      orgNombre={profile.orgNombre}
      estacion={estacion}
      empresas={empresas}
      avisos={{ items: avisos ?? [], unread: sinLeer ?? 0 }}
      reglamentoPendiente={reglamentoPendiente}
    >
      {children}
    </AppShell>
  );
}
