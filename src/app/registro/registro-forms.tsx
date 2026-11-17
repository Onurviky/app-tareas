"use client";

import { useActionState, useState } from "react";
import { AnimatePresence } from "motion/react";
import { Building2, Eye, EyeOff, LogIn, MailCheck } from "lucide-react";
import { Button } from "@/components/kit/button";
import { Alert, Field, inputClass } from "@/components/kit/field";
import { cn } from "@/lib/utils";
import { crearEmpresa, unirseConCodigo, type RegistroState } from "./actions";

function PasswordField({ error, help }: { error?: string; help?: string }) {
  const [show, setShow] = useState(false);
  const [value, setValue] = useState("");
  const corta = value.length > 0 && value.length < 10;
  return (
    <Field
      label="Contraseña"
      error={error ?? (corta ? `Faltan ${10 - value.length} caracteres (mínimo 10).` : undefined)}
      help={help ?? "Mínimo 10 caracteres."}
    >
      {(a11y) => (
        <div className="relative">
          <input
            {...a11y}
            name="password"
            type={show ? "text" : "password"}
            autoComplete="new-password"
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
  );
}

function TextField({
  name,
  label,
  state,
  type = "text",
  autoComplete,
  placeholder,
  autoFocus,
  help,
  defaultValue,
}: {
  name: "empresa" | "nombre" | "email" | "codigo";
  label: string;
  state: RegistroState;
  type?: string;
  autoComplete?: string;
  placeholder?: string;
  autoFocus?: boolean;
  help?: string;
  defaultValue?: string;
}) {
  return (
    <Field label={label} error={state.fields?.[name]} help={help}>
      {(a11y) => (
        <input
          {...a11y}
          name={name}
          type={type}
          inputMode={type === "email" ? "email" : undefined}
          autoComplete={autoComplete}
          autoFocus={autoFocus}
          placeholder={placeholder}
          defaultValue={state.values?.[name] ?? defaultValue}
          required
          className={cn(inputClass, "h-12", name === "codigo" && "font-mono text-lg tracking-[0.2em] uppercase")}
        />
      )}
    </Field>
  );
}

/** Después de registrarse con el correo habilitado: hay que confirmar el email. */
function RevisaTuEmail({ email }: { email: string }) {
  return (
    <div role="status" className="space-y-4 text-center">
      <MailCheck className="mx-auto size-5 text-accent-text" aria-hidden />
      <p className="text-lg font-semibold text-ink">Revisá tu email</p>
      <p className="text-sm text-ink-soft">
        Te mandamos un link a <strong className="text-ink">{email}</strong>. Tocalo para confirmar tu cuenta y entrar.
      </p>
      <p className="text-sm text-ink-soft">¿No llega? Mirá en Spam o Promociones. El link vence en 24 horas.</p>
    </div>
  );
}

export function CrearEmpresaForm() {
  const [state, action, pending] = useActionState<RegistroState, FormData>(crearEmpresa, {});
  if (state.enviado) return <RevisaTuEmail email={state.enviado} />;
  return (
    <form action={action} className="space-y-5" noValidate>
      <AnimatePresence>{state.error && <Alert>{state.error}</Alert>}</AnimatePresence>
      <TextField name="empresa" label="Nombre de la empresa" state={state} autoComplete="organization" autoFocus placeholder="Ej.: Transportes Sur" />
      <TextField name="nombre" label="Tu nombre y apellido" state={state} autoComplete="name" />
      <TextField name="email" label="Tu email" type="email" state={state} autoComplete="email" placeholder="nombre@empresa.com" help="Con este email vas a ingresar." />
      <PasswordField error={state.fields?.password} />
      <Button type="submit" size="lg" icon={Building2} loading={pending} loadingText="Creando tu empresa…" className="w-full">
        Crear empresa
      </Button>
    </form>
  );
}

export function UnirseForm({ codigoInicial }: { codigoInicial?: string }) {
  const [state, action, pending] = useActionState<RegistroState, FormData>(unirseConCodigo, {});
  if (state.enviado) return <RevisaTuEmail email={state.enviado} />;
  return (
    <form action={action} className="space-y-5" noValidate>
      <AnimatePresence>{state.error && <Alert>{state.error}</Alert>}</AnimatePresence>
      <TextField
        name="codigo"
        label="Código de tu empresa"
        state={state}
        autoComplete="off"
        autoFocus={!codigoInicial}
        placeholder="XXXX-XXXX"
        defaultValue={codigoInicial}
        help="Son 8 letras y números. Te lo pasa tu jefe o encargado."
      />
      <TextField name="nombre" label="Tu nombre y apellido" state={state} autoComplete="name" autoFocus={!!codigoInicial} />
      <TextField name="email" label="Tu email" type="email" state={state} autoComplete="email" placeholder="nombre@empresa.com" help="Con este email vas a ingresar." />
      <PasswordField error={state.fields?.password} />
      <Button type="submit" size="lg" icon={LogIn} loading={pending} loadingText="Sumándote…" className="w-full">
        Unirme a la empresa
      </Button>
    </form>
  );
}
