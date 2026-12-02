"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { AnimatePresence } from "motion/react";
import { ArrowRight, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/kit/button";
import { Alert, Field, inputClass } from "@/components/kit/field";
import { Modal } from "@/components/kit/modal";
import { useToast } from "@/components/kit/toast";
import { cn } from "@/lib/utils";
import { elegirEstacion, saveCompany, saveStation, type DatosInput } from "./actions";

type Datos = { nombre: string; telefono: string | null; direccion: string | null };

function DatosDialog({
  open,
  onClose,
  title,
  description,
  initial,
  submitLabel,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description: string;
  initial: Datos | null;
  submitLabel: string;
  onSubmit: (d: DatosInput) => Promise<{ ok: boolean; error?: string; message?: string }>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [nombre, setNombre] = useState("");
  const [telefono, setTelefono] = useState("");
  const [direccion, setDireccion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [lastOpen, setLastOpen] = useState(false);

  // Reiniciar el formulario cada vez que se abre.
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setNombre(initial?.nombre ?? "");
      setTelefono(initial?.telefono ?? "");
      setDireccion(initial?.direccion ?? "");
      setError(null);
      setTouched(false);
    }
  }

  const nombreErr = touched && nombre.trim().length < 2 ? "Escribí un nombre (mínimo 2 letras)." : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (nombre.trim().length < 2) return;
    setError(null);
    start(async () => {
      const res = await onSubmit({ nombre, telefono, direccion });
      if (!res.ok) return setError(res.error ?? "No se pudo guardar.");
      toast(res.message ?? "Listo.");
      onClose();
      router.refresh();
    });
  };

  return (
    <Modal open={open} onClose={onClose} title={title} description={description}>
      <form onSubmit={submit} noValidate className="space-y-5">
        <Field label="Nombre" error={nombreErr}>
          {(a11y) => <input {...a11y} value={nombre} onChange={(e) => setNombre(e.target.value)} className={cn(inputClass, "h-11")} />}
        </Field>
        <Field label="Teléfono" optional>
          {(a11y) => (
            <input
              {...a11y}
              type="tel"
              inputMode="tel"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              className={cn(inputClass, "h-11")}
            />
          )}
        </Field>
        <Field label="Dirección" optional>
          {(a11y) => (
            <input {...a11y} value={direccion} onChange={(e) => setDireccion(e.target.value)} className={cn(inputClass, "h-11")} />
          )}
        </Field>
        <AnimatePresence>{error && <Alert title="No se pudo guardar">{error}</Alert>}</AnimatePresence>
        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" loading={pending} loadingText="Guardando…">
            {submitLabel}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function CompanyButton({ company }: { company?: Datos & { id: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant={company ? "secondary" : "primary"}
        size={company ? "md" : "lg"}
        icon={company ? Pencil : Plus}
        onClick={() => setOpen(true)}
      >
        {company ? "Editar datos" : "Nueva empresa"}
      </Button>
      <DatosDialog
        open={open}
        onClose={() => setOpen(false)}
        title={company ? `Editar ${company.nombre}` : "Nueva empresa"}
        description={
          company ? "Nombre, teléfono y dirección de la empresa." : "Se crea con una «Estación principal» que después podés renombrar."
        }
        initial={company ?? null}
        submitLabel={company ? "Guardar cambios" : "Crear empresa"}
        onSubmit={(d) => saveCompany(d, company?.id)}
      />
    </>
  );
}

export function StationButton({ companyId, station }: { companyId: string; station?: Datos & { id: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant={station ? "ghost" : "primary"}
        icon={station ? Pencil : Plus}
        onClick={() => setOpen(true)}
        aria-label={station ? `Editar ${station.nombre}` : undefined}
      >
        {station ? "Editar" : "Nueva estación"}
      </Button>
      <DatosDialog
        open={open}
        onClose={() => setOpen(false)}
        title={station ? `Editar ${station.nombre}` : "Nueva estación"}
        description="Cada estación tiene su propio equipo, tareas y código para sumarse."
        initial={station ?? null}
        submitLabel={station ? "Guardar cambios" : "Crear estación"}
        onSubmit={(d) => saveStation({ ...d, companyId }, station?.id)}
      />
    </>
  );
}

/** Entra a la vista de una estación (guarda la elección y va a Tareas). */
export function EnterStationButton({ stationId, nombre, destino }: { stationId: string; nombre: string; destino?: string }) {
  const toast = useToast();
  const [pending, start] = useTransition();
  return (
    <Button
      icon={ArrowRight}
      loading={pending}
      loadingText="Entrando…"
      aria-label={`Entrar a ${nombre}`}
      onClick={() =>
        start(async () => {
          try {
            await elegirEstacion(stationId, destino);
          } catch (e) {
            // redirect() también llega como excepción: solo mostramos errores reales.
            if (e instanceof Error && !/NEXT_REDIRECT/.test(e.message)) toast(e.message, "error");
          }
        })
      }
    >
      Entrar
    </Button>
  );
}
