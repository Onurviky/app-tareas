"use client";

import { useState, useTransition } from "react";
import { Copy, KeyRound, Link2, RefreshCw } from "lucide-react";
import { Button } from "@/components/kit/button";
import { Modal } from "@/components/kit/modal";
import { useToast } from "@/components/kit/toast";
import { regenerarCodigo, setIngresoConCodigo } from "./actions";

function formatear(c: string) {
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}

/** Tarjeta del jefe: el código con el que el personal de la estación se suma solo. */
export function CodigoCard({
  codigo: inicial,
  activo: activoInicial,
  estacion,
  bienvenida,
}: {
  codigo: string;
  activo: boolean;
  estacion: string;
  bienvenida: boolean;
}) {
  const toast = useToast();
  const [codigo, setCodigo] = useState(inicial);
  const [activo, setActivo] = useState(activoInicial);
  const [confirmar, setConfirmar] = useState(false);
  const [pending, start] = useTransition();

  const link = typeof window !== "undefined" ? `${window.location.origin}/unirme?codigo=${codigo}` : `/unirme?codigo=${codigo}`;

  const copiar = async (texto: string, que: string) => {
    try {
      await navigator.clipboard.writeText(texto);
      toast(`Copiaste ${que}.`);
    } catch {
      toast("No pudimos copiar. Seleccioná el texto y copialo a mano.", "error");
    }
  };

  return (
    <section aria-labelledby="codigo-titulo" className="glass space-y-5 rounded-card p-5 sm:p-6">
      {bienvenida && (
        <p className="rounded-field bg-st-aprobada-bg px-4 py-3 text-sm text-st-aprobada">
          ¡Tu empresa está creada! Compartí este código con tu equipo para que se sume.
        </p>
      )}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 id="codigo-titulo" className="eyebrow flex items-center gap-2">
            <KeyRound className="size-5" aria-hidden />
            Código para sumarse a {estacion}
          </h2>
          <p className="max-w-md text-sm text-ink-soft">
            Quien lo tenga puede crear su cuenta en <strong className="text-ink">Sumarme con código</strong> y entra como
            empleado de <strong className="text-ink">{estacion}</strong>, sin equipo. Cada estación tiene su propio código.
            Después le asignás su encargado acá abajo.
          </p>
        </div>
        <label className="inline-flex h-11 cursor-pointer items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            checked={activo}
            disabled={pending}
            onChange={(e) => {
              const v = e.target.checked;
              start(async () => {
                const r = await setIngresoConCodigo(v);
                if (!r.ok) return toast(r.error, "error");
                setActivo(v);
                toast(v ? "Ahora se puede sumar gente con el código." : "Pausaste el ingreso con código.");
              });
            }}
            className="size-5 accent-[var(--color-accent)]"
          />
          Permitir que se sumen con el código
        </label>
      </div>

      <div className={activo ? "" : "opacity-50"}>
        <p className="font-mono text-4xl font-semibold tracking-[0.18em] text-ink sm:text-5xl" aria-label={`Código ${codigo.split("").join(" ")}`}>
          {formatear(codigo)}
        </p>
        {!activo && <p className="mt-2 text-sm text-st-revision">Pausado: nadie puede sumarse hasta que lo vuelvas a activar.</p>}
      </div>

      <div className="flex flex-wrap gap-3">
        <Button icon={Copy} onClick={() => copiar(formatear(codigo), "el código")} disabled={!activo}>
          Copiar código
        </Button>
        <Button variant="secondary" icon={Link2} onClick={() => copiar(link, "el link para sumarse")} disabled={!activo}>
          Copiar link
        </Button>
        <Button variant="ghost" icon={RefreshCw} onClick={() => setConfirmar(true)}>
          Generar código nuevo
        </Button>
      </div>

      <Modal
        open={confirmar}
        onClose={() => setConfirmar(false)}
        title="¿Generar un código nuevo?"
        description="El código actual deja de funcionar al instante. Las personas que ya se sumaron no se ven afectadas."
      >
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={() => setConfirmar(false)} disabled={pending}>
            Cancelar
          </Button>
          <Button
            icon={RefreshCw}
            loading={pending}
            loadingText="Generando…"
            onClick={() =>
              start(async () => {
                const r = await regenerarCodigo();
                if (!r.ok) return toast(r.error, "error");
                setCodigo(r.data!.codigo);
                setConfirmar(false);
                toast("Código nuevo listo. El anterior ya no sirve.");
              })
            }
          >
            Sí, generar nuevo
          </Button>
        </div>
      </Modal>
    </section>
  );
}
