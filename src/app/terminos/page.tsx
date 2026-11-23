import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/layout/logo";
import { TermsContent } from "@/components/legal/terms-content";

export const metadata: Metadata = { title: "Términos y condiciones" };

// Página pública: se puede ver con o sin sesión.
export default function TerminosPage() {
  return (
    <main id="contenido" className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <Link href="/" className="mb-8 inline-flex items-center gap-2 text-ink">
        <Logo className="size-8" />
        <span className="font-display text-lg font-bold">Tareas</span>
      </Link>
      <h1 className="display mb-6">Términos y condiciones</h1>
      <div className="glass rounded-card p-5 sm:p-8">
        <TermsContent />
      </div>
    </main>
  );
}
