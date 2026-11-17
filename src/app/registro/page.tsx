import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/kit/reveal";
import { Logo } from "@/components/layout/logo";
import { CrearEmpresaForm } from "./registro-forms";

export const metadata: Metadata = { title: "Crear empresa" };

export default function RegistroPage() {
  return (
    <main id="contenido" className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-8">
        <Reveal className="flex flex-col items-center text-center">
          <Logo className="mb-6 size-16 drop-shadow-[0_10px_28px_rgb(31_111_229/0.6)]" />
          <h1 className="display">Creá tu empresa</h1>
          <p className="mt-4 text-sm text-ink-soft">
            Vas a quedar como jefe. Al terminar te damos un código para que tu equipo se sume solo.
          </p>
        </Reveal>
        <Reveal delay={0.12} className="glass rounded-card p-6">
          <CrearEmpresaForm />
        </Reveal>
        <Reveal delay={0.24} className="space-y-2 text-center text-sm text-ink-soft">
          <p>
            ¿Ya tenés cuenta?{" "}
            <Link href="/login" className="font-medium text-accent-text underline underline-offset-4">
              Ingresá
            </Link>
          </p>
          <p>
            ¿Te pasaron un código?{" "}
            <Link href="/unirme" className="font-medium text-accent-text underline underline-offset-4">
              Sumate a tu empresa
            </Link>
          </p>
        </Reveal>
      </div>
    </main>
  );
}
