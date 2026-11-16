"use client";

import { useActionState, useState } from "react";
import { AnimatePresence } from "motion/react";
import { Eye, EyeOff, LogIn } from "lucide-react";
import { Button } from "@/components/kit/button";
import { Alert, Field, inputClass } from "@/components/kit/field";
import { cn } from "@/lib/utils";
import { login, type LoginState } from "./actions";

export function LoginForm({ initialError }: { initialError?: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, { error: initialError });
  const [show, setShow] = useState(false);

  return (
    <form action={action} className="space-y-5" noValidate>
      <AnimatePresence>{state.error && <Alert>{state.error}</Alert>}</AnimatePresence>

      <Field label="Email">
        {(a11y) => (
          <input
            {...a11y}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoFocus
            defaultValue={state.email}
            required
            className={cn(inputClass, "h-12")}
            placeholder="nombre@empresa.com"
          />
        )}
      </Field>

      <Field label="Contraseña">
        {(a11y) => (
          <div className="relative">
            <input
              {...a11y}
              name="password"
              type={show ? "text" : "password"}
              autoComplete="current-password"
              required
              className={cn(inputClass, "h-12 pr-28")}
            />
            <button
              type="button"
              onClick={() => setShow((s) => !s)}
              aria-pressed={show}
              className="absolute right-1 top-1 inline-flex h-10 items-center gap-1.5 rounded-md px-3 text-sm font-medium text-ink-muted hover:bg-subtle"
            >
              {show ? <EyeOff className="size-5" aria-hidden /> : <Eye className="size-5" aria-hidden />}
              {show ? "Ocultar" : "Mostrar"}
            </button>
          </div>
        )}
      </Field>

      <Button type="submit" size="lg" icon={LogIn} loading={pending} loadingText="Ingresando…" className="w-full">
        Ingresar
      </Button>
    </form>
  );
}
