"use client";

import { useActionState, useState } from "react";
import { AnimatePresence } from "motion/react";
import { Eye, EyeOff, MailCheck, Save, Send } from "lucide-react";
import { Button } from "@/components/kit/button";
import { Alert, Field, inputClass } from "@/components/kit/field";
import { cn } from "@/lib/utils";
import { guardarNuevaContrasena, pedirRecuperacion, type NuevaState, type RecuperarState } from "./actions";

export function RecuperarForm() {
  const [state, action, pending] = useActionState<RecuperarState, FormData>(pedirRecuperacion, {});
  if (state.enviado) {
    return (
      <div role="status" className="space-y-4 text-center">
        <MailCheck className="mx-auto size-5 text-accent-text" aria-hidden />
        <p className="text-lg font-semibold text-ink">Revisá tu email</p>
        <p className="text-sm text-ink-soft">
          Si <strong className="text-ink">{state.email}</strong> tiene una cuenta, te llega un link para elegir una
          contraseña nueva. Vence en 1 hora.
        </p>
        <p className="text-sm text-ink-soft">¿No llega? Mirá en Spam o Promociones.</p>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-5" noValidate>
      <AnimatePresence>{state.error && <Alert>{state.error}</Alert>}</AnimatePresence>
      <Field label="Tu email" help="El mismo con el que ingresás.">
        {(a11y) => (
          <input
            {...a11y}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoFocus
            required
            defaultValue={state.email}
            placeholder="nombre@empresa.com"
            className={cn(inputClass, "h-12")}
          />
        )}
      </Field>
      <Button type="submit" size="lg" icon={Send} loading={pending} loadingText="Enviando…" className="w-full">
        Mandarme el link
      </Button>
    </form>
  );
}

export function NuevaContrasenaForm() {
  const [state, action, pending] = useActionState<NuevaState, FormData>(guardarNuevaContrasena, {});
  const [show, setShow] = useState(false);
  const [value, setValue] = useState("");
  const corta = value.length > 0 && value.length < 10;
  return (
    <form action={action} className="space-y-5" noValidate>
      <AnimatePresence>{state.error && <Alert>{state.error}</Alert>}</AnimatePresence>
      <Field label="Contraseña nueva" help="Mínimo 10 caracteres." error={corta ? `Faltan ${10 - value.length} caracteres.` : undefined}>
        {(a11y) => (
          <div className="relative">
            <input
              {...a11y}
              name="password"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              autoFocus
              required
              minLength={10}
              maxLength={72}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className={cn(inputClass, "h-12 pr-28")}
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-pressed={show}
              className="absolute right-1 top-1 inline-flex h-10 items-center gap-1.5 rounded-field px-3 text-sm font-medium text-ink-muted hover:bg-subtle"
            >
              {show ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
              {show ? "Ocultar" : "Mostrar"}
            </button>
          </div>
        )}
      </Field>
      <Button type="submit" size="lg" icon={Save} loading={pending} loadingText="Guardando…" className="w-full">
        Guardar contraseña
      </Button>
    </form>
  );
}
