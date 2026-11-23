"use client";

import { useState, useTransition } from "react";
import { Check, LogOut } from "lucide-react";
import { logout } from "@/app/login/actions";
import { Button } from "@/components/kit/button";
import { Alert } from "@/components/kit/field";
import { acceptTerms } from "./actions";

export function AcceptForm() {
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div className="space-y-4">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
          className="mt-0.5 size-5 accent-[var(--color-accent)]"
        />
        <span className="text-ink">Leí y acepto los términos y condiciones.</span>
      </label>
      {error && <Alert title="No se pudo guardar">{error}</Alert>}
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <form action={logout}>
          <Button type="submit" variant="ghost" icon={LogOut}>
            No acepto, salir
          </Button>
        </form>
        <Button
          size="lg"
          icon={Check}
          disabled={!checked}
          loading={pending}
          loadingText="Guardando…"
          onClick={() =>
            start(async () => {
              const r = await acceptTerms();
              if (r && !r.ok) setError(r.error);
            })
          }
        >
          Aceptar y continuar
        </Button>
      </div>
    </div>
  );
}
