import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { getCurrentProfile, SIGN_OUT_INACTIVE } from "@/lib/auth";
import { getActiveStation, getOwnerCompanies } from "@/lib/estacion";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/auth/salir"); // sesión válida sin perfil: cerrarla
  if (!profile.activo) redirect(SIGN_OUT_INACTIVE);

  const esDueno = profile.rol === "jefe";
  const [estacion, empresas] = await Promise.all([getActiveStation(), esDueno ? getOwnerCompanies() : null]);

  return (
    <AppShell nombre={profile.nombre} rol={profile.rol} orgNombre={profile.orgNombre} estacion={estacion} empresas={empresas}>
      {children}
    </AppShell>
  );
}
