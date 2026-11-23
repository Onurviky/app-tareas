import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/layout/logo";
import { TermsContent } from "@/components/legal/terms-content";
import { getCurrentProfile, HOME_BY_ROLE, SIGN_OUT_INACTIVE } from "@/lib/auth";
import { TERMS_VERSION } from "@/lib/legal";
import { AcceptForm } from "./accept-form";

export const metadata: Metadata = { title: "Aceptar términos" };

export default async function AceptarTerminosPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");
  if (!profile.activo) redirect(SIGN_OUT_INACTIVE);
  if (profile.terminos_version === TERMS_VERSION) redirect(HOME_BY_ROLE[profile.rol]);
  const actualizados = !!profile.terminos_version;

  return (
    <main id="contenido" className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
      <div className="flex items-center gap-2 text-ink">
        <Logo className="size-8" />
        <span className="font-display text-lg font-bold">Tareas</span>
      </div>
      <div>
        <h1 className="display">{actualizados ? "Actualizamos los términos" : "Antes de empezar"}</h1>
        <p className="mt-2 text-ink-soft">
          {actualizados
            ? `Hola ${profile.nombre}: cambiaron los términos y condiciones. Leelos y aceptalos para seguir usando la app.`
            : `Hola ${profile.nombre}: para usar la app tenés que leer y aceptar los términos y condiciones.`}
        </p>
      </div>
      <div className="glass max-h-[55dvh] overflow-y-auto rounded-card p-5 sm:p-8">
        <TermsContent />
      </div>
      <AcceptForm />
    </main>
  );
}
