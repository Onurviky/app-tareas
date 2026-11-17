import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/kit/reveal";
import { Logo } from "@/components/layout/logo";
import { RecuperarForm } from "./forms";

export const metadata: Metadata = { title: "Olvidé mi contraseña" };

export default function RecuperarPage() {
  return (
    <main id="contenido" className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm space-y-8">
        <Reveal className="flex flex-col items-center text-center">
          <Logo className="mb-6 size-16 drop-shadow-[0_10px_28px_rgb(31_111_229/0.6)]" />
          <h1 className="display">¿Olvidaste tu contraseña?</h1>
          <p className="mt-4 text-sm text-ink-soft">Te mandamos un link a tu email para que elijas una nueva.</p>
        </Reveal>
        <Reveal delay={0.12} className="glass rounded-card p-6">
          <RecuperarForm />
        </Reveal>
        <Reveal delay={0.24} className="text-center text-sm text-ink-soft">
          <Link href="/login" className="font-medium text-accent-text underline underline-offset-4">
            Volver a ingresar
          </Link>
        </Reveal>
      </div>
    </main>
  );
}
