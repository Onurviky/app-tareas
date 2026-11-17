import type { Metadata } from "next";
import Link from "next/link";
import { Building2, KeyRound } from "lucide-react";
import { buttonClass } from "@/components/kit/button-styles";
import { Logo } from "@/components/layout/logo";
import { Reveal } from "@/components/kit/reveal";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Ingresar" };

const ERRORS: Record<string, string> = {
  link: "El link venció o ya se usó. Pedí uno nuevo.",
  inactivo: "Tu usuario o tu empresa no tienen acceso en este momento. Si creés que es un error, hablá con tu jefe.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;

  return (
    <main id="contenido" className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm space-y-8">
        <Reveal className="flex flex-col items-center text-center">
          <Logo className="mb-6 size-16 drop-shadow-[0_10px_28px_rgb(31_111_229/0.6)]" />
          <h1 className="display">Ingresá a Tareas</h1>
          <p className="mt-2 text-xs font-semibold tracking-[0.16em] text-accent-text uppercase">Gestión de tareas con fotos</p>
          <p className="mt-4 text-sm text-ink-soft">Con el email y la contraseña que te dio tu empresa.</p>
        </Reveal>
        <Reveal delay={0.12} className="glass rounded-card p-6">
          <LoginForm initialError={error && Object.hasOwn(ERRORS, error) ? ERRORS[error] : undefined} />
        </Reveal>
        <Reveal delay={0.24}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Link href="/registro" className={buttonClass("secondary", "md", "w-full")}>
              <Building2 className="size-5" aria-hidden />
              Crear empresa
            </Link>
            <Link href="/unirme" className={buttonClass("secondary", "md", "w-full")}>
              <KeyRound className="size-5" aria-hidden />
              Tengo un código
            </Link>
          </div>
          <p className="mt-4 text-center text-sm text-ink-soft">
            <Link href="/recuperar" className="font-medium text-accent-text underline underline-offset-4">
              Olvidé mi contraseña
            </Link>
          </p>
        </Reveal>
      </div>
    </main>
  );
}
