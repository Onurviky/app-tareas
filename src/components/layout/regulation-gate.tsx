"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ScrollText } from "lucide-react";
import { buttonClass } from "@/components/kit/button-styles";

/**
 * Pantalla que bloquea la app al empleado mientras tenga una versión del
 * reglamento sin confirmar. En /reglamento no se muestra (ahí lo lee y confirma).
 */
export function RegulationGate({ pending }: { pending: boolean }) {
  const pathname = usePathname();
  if (!pending || pathname.startsWith("/reglamento")) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="gate-title">
      <div className="glass-strong w-full max-w-md space-y-4 rounded-card p-6 text-center">
        <ScrollText className="mx-auto size-10 text-accent-text" aria-hidden />
        <h2 id="gate-title" className="text-lg font-semibold text-ink">
          Hay un reglamento interno para leer
        </h2>
        <p className="text-sm text-ink-soft">
          Tu empresa publicó o actualizó el reglamento. Leelo y confirmá que lo leíste para seguir usando la app.
        </p>
        <Link href="/reglamento" className={buttonClass("primary", "lg", "w-full")} autoFocus>
          Leer el reglamento
        </Link>
      </div>
    </div>
  );
}
