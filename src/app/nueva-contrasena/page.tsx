import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Reveal } from "@/components/kit/reveal";
import { Logo } from "@/components/layout/logo";
import { getCurrentProfile } from "@/lib/auth";
import { NuevaContrasenaForm } from "../recuperar/forms";

export const metadata: Metadata = { title: "Contraseña nueva" };

/** Se llega desde el link del email de recuperación (que ya abrió la sesión). */
export default async function NuevaContrasenaPage() {
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login?error=link");

  return (
    <main id="contenido" className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm space-y-8">
        <Reveal className="flex flex-col items-center text-center">
          <Logo className="mb-6 size-16 drop-shadow-[0_10px_28px_rgb(31_111_229/0.6)]" />
          <h1 className="display">Elegí tu contraseña nueva</h1>
          <p className="mt-4 text-sm text-ink-soft">Para {profile.email}</p>
        </Reveal>
        <Reveal delay={0.12} className="glass rounded-card p-6">
          <NuevaContrasenaForm />
        </Reveal>
      </div>
    </main>
  );
}
