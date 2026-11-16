import { redirect } from "next/navigation";
import { getCurrentProfile, HOME_BY_ROLE, SIGN_OUT_INACTIVE } from "@/lib/auth";

export default async function Home() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/auth/salir"); // sesión válida sin perfil: cerrarla
  if (!profile.activo) redirect(SIGN_OUT_INACTIVE);
  redirect(HOME_BY_ROLE[profile.rol]);
}
