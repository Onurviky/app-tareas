"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/kit/button";
import { useToast } from "@/components/kit/toast";
import { confirmRegulation } from "./actions";

/** Confirmación de lectura del empleado (arriba como aviso y abajo, al terminar de leer). */
export function ConfirmRegulation({ companyId, version, bottom }: { companyId: string; version: number; bottom?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [checked, setChecked] = useState(false);

  if (!bottom) {
    return (
      <div role="status" className="rounded-card border border-st-revision/25 bg-st-revision-bg p-4 text-sm text-st-revision">
        <p className="font-semibold">Tenés que confirmar la lectura (versión {version})</p>
        <p className="mt-1">Leé el reglamento completo y confirmá al final de la página.</p>
      </div>
    );
  }

  return (
    <div className="glass space-y-4 rounded-card p-4">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
          className="mt-0.5 size-5 accent-[var(--color-accent)]"
        />
        <span className="text-ink">Leí el reglamento interno y me comprometo a cumplirlo.</span>
      </label>
      <Button
        size="lg"
        icon={Check}
        disabled={!checked}
        loading={pending}
        loadingText="Confirmando…"
        onClick={() =>
          start(async () => {
            const r = await confirmRegulation(companyId);
            if (!r.ok) return toast(r.error, "error");
            toast(r.message ?? "Listo.");
            router.refresh();
          })
        }
      >
        Confirmar lectura
      </Button>
    </div>
  );
}
