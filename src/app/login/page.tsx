import type { Metadata } from "next";
import { ClipboardCheck } from "lucide-react";
import { Reveal } from "@/components/kit/reveal";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Ingresar" };

const ERRORS: Record<string, string> = {
  inactivo: "Tu usuario está dado de baja. Si creés que es un error, hablá con tu jefe.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;

  return (
    <main id="contenido" className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm space-y-8">
        <Reveal className="flex flex-col items-center text-center">
          <span className="mb-6 flex size-14 items-center justify-center rounded-field bg-accent text-white shadow-[0_12px_40px_-12px_rgb(0_99_190/0.9)]">
            <ClipboardCheck className="size-5" aria-hidden />
          </span>
          <h1 className="display">Ingresá a Tareas</h1>
          <p className="mt-2 text-xs font-semibold tracking-[0.16em] text-accent-text uppercase">YPF · Operaciones</p>
          <p className="mt-4 text-sm text-ink-soft">Con el email y la contraseña que te dio tu jefe.</p>
        </Reveal>
        <Reveal delay={0.12} className="glass rounded-card p-6">
          <LoginForm initialError={error && Object.hasOwn(ERRORS, error) ? ERRORS[error] : undefined} />
        </Reveal>
        <Reveal delay={0.24}>
          <p className="text-center text-sm text-ink-soft">
            ¿Olvidaste la contraseña? Pedile a tu jefe que te genere una nueva desde Personas.
          </p>
        </Reveal>
      </div>
    </main>
  );
}
