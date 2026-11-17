import type { Metadata } from "next";
import Link from "next/link";
import { Reveal } from "@/components/kit/reveal";
import { Logo } from "@/components/layout/logo";
import { UnirseForm } from "../registro/registro-forms";

export const metadata: Metadata = { title: "Sumarme a mi empresa" };

export default async function UnirmePage({ searchParams }: { searchParams: Promise<{ codigo?: string }> }) {
  const { codigo } = await searchParams;
  // Solo se precarga si tiene forma de código (el link que comparte el jefe)
  const inicial = codigo && /^[A-Za-z0-9-]{8,9}$/.test(codigo) ? codigo.toUpperCase() : undefined;

  return (
    <main id="contenido" className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-8">
        <Reveal className="flex flex-col items-center text-center">
          <Logo className="mb-6 size-16 drop-shadow-[0_10px_28px_rgb(31_111_229/0.6)]" />
          <h1 className="display">Sumate a tu empresa</h1>
          <p className="mt-4 text-sm text-ink-soft">Con el código que te pasó tu jefe. Creás tu cuenta y entrás al instante.</p>
        </Reveal>
        <Reveal delay={0.12} className="glass rounded-card p-6">
          <UnirseForm codigoInicial={inicial} />
        </Reveal>
        <Reveal delay={0.24} className="space-y-2 text-center text-sm text-ink-soft">
          <p>
            ¿Ya tenés cuenta?{" "}
            <Link href="/login" className="font-medium text-accent-text underline underline-offset-4">
              Ingresá
            </Link>
          </p>
          <p>
            ¿Sos dueño de una empresa?{" "}
            <Link href="/registro" className="font-medium text-accent-text underline underline-offset-4">
              Creala acá
            </Link>
          </p>
        </Reveal>
      </div>
    </main>
  );
}
