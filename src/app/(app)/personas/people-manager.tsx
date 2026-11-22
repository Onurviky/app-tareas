"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Copy, KeyRound, Pencil, RotateCcw, Search, UserMinus, UserPlus, Users } from "lucide-react";
import { Button } from "@/components/kit/button";
import { Alert, Field, inputClass } from "@/components/kit/field";
import { Modal } from "@/components/kit/modal";
import { EmptyState } from "@/components/kit/task-bits";
import { useToast } from "@/components/kit/toast";
import type { UserRole } from "@/lib/database.types";
import { initials, ROLE_LABEL } from "@/lib/tasks";
import { cn } from "@/lib/utils";
import { createPersona, resetPassword, setActivo, updatePersona } from "./actions";

type Person = {
  id: string;
  nombre: string;
  email: string;
  telefono: string | null;
  rol: UserRole;
  encargado_id: string | null;
  activo: boolean;
};

type Dialog =
  | { kind: "create" }
  | { kind: "edit"; person: Person }
  | { kind: "toggle"; person: Person }
  | { kind: "reset"; person: Person }
  | { kind: "password"; nombre: string; email: string; password: string }
  | null;

export function PeopleManager({ people, meId }: { people: Person[]; meId: string }) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const [query, setQuery] = useState("");
  const close = () => setDialog(null);

  const encargados = people.filter((p) => p.rol === "encargado" && p.activo);
  const nameById = new Map(people.map((p) => [p.id, p.nombre]));

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? people.filter((p) => p.nombre.toLowerCase().includes(q) || p.email.toLowerCase().includes(q)) : people;
  }, [people, query]);

  const sections: { title: string; items: Person[] }[] = [
    { title: "Jefes", items: filtered.filter((p) => p.activo && p.rol === "jefe") },
    { title: "Encargados", items: filtered.filter((p) => p.activo && p.rol === "encargado") },
    { title: "Empleados", items: filtered.filter((p) => p.activo && p.rol === "empleado") },
    { title: "Dados de baja", items: filtered.filter((p) => !p.activo) },
  ].filter((s) => s.items.length > 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <label htmlFor="buscar-persona" className="sr-only">
            Buscar personas
          </label>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-faint" aria-hidden />
          <input
            id="buscar-persona"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre o email"
            className="h-11 w-full rounded-field border border-line-strong glass-field pl-11 pr-4 text-base"
          />
        </div>
        <Button icon={UserPlus} size="lg" onClick={() => setDialog({ kind: "create" })}>
          Agregar persona
        </Button>
      </div>

      {sections.length === 0 ? (
        <EmptyState icon={query ? Search : Users} title={query ? "No hay personas que coincidan" : "Todavía no hay nadie"}>
          {query ? "Probá con otra palabra." : "Agregá a la primera persona con el botón de arriba."}
        </EmptyState>
      ) : (
        sections.map((s) => (
          <section key={s.title} aria-labelledby={`s-${s.title}`} className="space-y-3">
            <h2 id={`s-${s.title}`} className="eyebrow">
              {s.title} <span className="font-normal text-ink-faint">· {s.items.length}</span>
            </h2>
            <ul className="divide-y divide-line overflow-hidden rounded-card glass">
              <AnimatePresence initial={false}>
                {s.items.map((p) => {
                  const teamSize = people.filter((x) => x.encargado_id === p.id && x.activo).length;
                  const detail =
                    p.rol === "empleado"
                      ? p.encargado_id
                        ? `Equipo de ${nameById.get(p.encargado_id) ?? "—"}`
                        : "Sin equipo"
                      : p.rol === "encargado"
                        ? `${teamSize} ${teamSize === 1 ? "persona" : "personas"} a cargo`
                        : ROLE_LABEL[p.rol];
                  const isMe = p.id === meId;
                  return (
                    <motion.li
                      key={p.id}
                      layout
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <span
                          aria-hidden
                          className={cn(
                            "flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold",
                            p.activo ? "bg-accent-soft text-ink" : "bg-subtle text-ink-faint",
                          )}
                        >
                          {initials(p.nombre)}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">
                            {p.nombre} {isMe && <span className="text-sm font-normal text-ink-faint">(vos)</span>}
                          </p>
                          <p className="truncate text-sm text-ink-soft">
                            {p.email}
                            {p.telefono && ` · ${p.telefono}`} · {detail}
                          </p>
                        </div>
                      </div>
                      {!isMe && (
                        <div className="flex flex-wrap gap-2 sm:justify-end">
                          {p.activo ? (
                            <>
                              <Button variant="secondary" icon={Pencil} onClick={() => setDialog({ kind: "edit", person: p })}>
                                Editar
                              </Button>
                              <Button variant="ghost" icon={KeyRound} onClick={() => setDialog({ kind: "reset", person: p })}>
                                Contraseña
                              </Button>
                              <Button
                                variant="ghost"
                                icon={UserMinus}
                                className="text-danger"
                                onClick={() => setDialog({ kind: "toggle", person: p })}
                              >
                                Dar de baja
                              </Button>
                            </>
                          ) : (
                            <Button variant="secondary" icon={RotateCcw} onClick={() => setDialog({ kind: "toggle", person: p })}>
                              Reactivar
                            </Button>
                          )}
                        </div>
                      )}
                    </motion.li>
                  );
                })}
              </AnimatePresence>
            </ul>
          </section>
        ))
      )}

      <PersonForm
        open={dialog?.kind === "create" || dialog?.kind === "edit"}
        person={dialog?.kind === "edit" ? dialog.person : null}
        encargados={encargados}
        onClose={close}
        onCreated={(nombre, email, password) => setDialog({ kind: "password", nombre, email, password })}
      />
      <ToggleDialog dialog={dialog?.kind === "toggle" ? dialog : null} onClose={close} />
      <ResetDialog
        dialog={dialog?.kind === "reset" ? dialog : null}
        onClose={close}
        onDone={(p, password) => setDialog({ kind: "password", nombre: p.nombre, email: p.email, password })}
      />
      <PasswordDialog dialog={dialog?.kind === "password" ? dialog : null} onClose={close} />
    </div>
  );
}

function PersonForm({
  open,
  person,
  encargados,
  onClose,
  onCreated,
}: {
  open: boolean;
  person: Person | null;
  encargados: Person[];
  onClose: () => void;
  onCreated: (nombre: string, email: string, password: string) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const editing = !!person;
  const [nombre, setNombre] = useState("");
  const [email, setEmail] = useState("");
  const [telefono, setTelefono] = useState("");
  const [rol, setRol] = useState<UserRole>("empleado");
  const [encargadoId, setEncargadoId] = useState("");
  const [touched, setTouched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastKey, setLastKey] = useState<string | null>(null);

  // Reiniciar el formulario cada vez que se abre (por persona o alta nueva).
  const key = open ? (person?.id ?? "new") : null;
  if (key !== lastKey) {
    setLastKey(key);
    setNombre(person?.nombre ?? "");
    setEmail(person?.email ?? "");
    setTelefono(person?.telefono ?? "");
    setRol(person?.rol ?? "empleado");
    setEncargadoId(person?.encargado_id ?? "");
    setTouched(false);
    setError(null);
  }

  const nombreErr = touched && nombre.trim().length < 2 ? "Escribí nombre y apellido." : null;
  const emailErr = touched && !/^\S+@\S+\.\S+$/.test(email.trim()) ? "Ese email no es válido." : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    if (!editing && (nombre.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(email.trim()))) return;
    setError(null);
    start(async () => {
      const enc = rol === "empleado" && encargadoId ? encargadoId : null;
      if (editing) {
        const res = await updatePersona({ id: person!.id, rol, telefono, encargado_id: enc });
        if (!res.ok) return setError(res.error);
        toast(res.message ?? "Listo.");
        onClose();
      } else {
        const res = await createPersona({ nombre, email, telefono, rol, encargado_id: enc });
        if (!res.ok) return setError(res.error);
        toast(res.message ?? "Listo.");
        onCreated(nombre.trim(), email.trim().toLowerCase(), res.data!.password);
      }
      router.refresh();
    });
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Editar a ${person!.nombre}` : "Agregar persona"}
      description={
        editing ? "Cambiá su teléfono, su rol o su equipo." : "Le vamos a generar una contraseña temporal para que se la pases."
      }
    >
      <form onSubmit={submit} noValidate className="space-y-5">
        {!editing && (
          <>
            <Field label="Nombre y apellido" error={nombreErr}>
              {(a11y) => (
                <input {...a11y} value={nombre} onChange={(e) => setNombre(e.target.value)} className={cn(inputClass, "h-11")} />
              )}
            </Field>
            <Field label="Email" error={emailErr} help="Es el usuario con el que va a entrar.">
              {(a11y) => (
                <input
                  {...a11y}
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={cn(inputClass, "h-11")}
                />
              )}
            </Field>
          </>
        )}

        <Field label="Teléfono" optional help="Para ubicarlo rápido. Más adelante también para avisos.">
          {(a11y) => (
            <input
              {...a11y}
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={telefono}
              onChange={(e) => setTelefono(e.target.value)}
              className={cn(inputClass, "h-11")}
            />
          )}
        </Field>

        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-ink">Rol</legend>
          <div className="grid grid-cols-3 gap-2">
            {(["empleado", "encargado", "jefe"] as const).map((r) => (
              <label
                key={r}
                className={cn(
                  "flex h-11 cursor-pointer items-center justify-center rounded-field border text-sm font-medium",
                  rol === r ? "border-accent-text bg-accent-soft text-ink ring-2 ring-accent-text" : "border-line-strong text-ink-muted hover:bg-subtle",
                )}
              >
                <input type="radio" name="rol" value={r} checked={rol === r} onChange={() => setRol(r)} className="sr-only" />
                {ROLE_LABEL[r]}
              </label>
            ))}
          </div>
          <p className="text-sm text-ink-soft">
            {rol === "empleado"
              ? "Ve y entrega solo sus tareas."
              : rol === "encargado"
                ? "Asigna y revisa tareas de su equipo."
                : "Dueño: ve todas las empresas y estaciones, asigna a cualquiera y gestiona personas."}
          </p>
        </fieldset>

        <AnimatePresence initial={false}>
          {rol === "empleado" && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.2 }}
              className="overflow-hidden"
            >
              <Field label="Equipo" optional help="El encargado que le asigna y revisa las tareas.">
                {(a11y) => (
                  <select
                    {...a11y}
                    value={encargadoId}
                    onChange={(e) => setEncargadoId(e.target.value)}
                    className={cn(inputClass, "h-11")}
                  >
                    <option value="">Sin equipo por ahora</option>
                    {encargados.map((e) => (
                      <option key={e.id} value={e.id}>
                        Equipo de {e.nombre}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            </motion.div>
          )}
        </AnimatePresence>

        {editing && person!.rol === "encargado" && rol !== "encargado" && (
          <Alert tone="warning">Su equipo va a quedar sin encargado. Vas a tener que reasignar a esas personas.</Alert>
        )}

        <AnimatePresence>{error && <Alert title="No se pudo guardar">{error}</Alert>}</AnimatePresence>

        <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancelar
          </Button>
          <Button type="submit" icon={editing ? Pencil : UserPlus} loading={pending} loadingText="Guardando…">
            {editing ? "Guardar cambios" : "Agregar persona"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function ToggleDialog({ dialog, onClose }: { dialog: { person: Person } | null; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const p = dialog?.person;
  const deactivating = p?.activo ?? true;

  return (
    <Modal
      open={!!dialog}
      onClose={onClose}
      title={deactivating ? `¿Dar de baja a ${p?.nombre}?` : `¿Reactivar a ${p?.nombre}?`}
      description={
        deactivating
          ? "No va a poder entrar más y se cierran sus sesiones abiertas. Sus tareas e historial se conservan, y lo podés reactivar cuando quieras."
          : "Va a poder entrar de nuevo con su contraseña de siempre."
      }
    >
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose} disabled={pending}>
          Cancelar
        </Button>
        <Button
          variant={deactivating ? "danger" : "primary"}
          icon={deactivating ? UserMinus : RotateCcw}
          loading={pending}
          loadingText="Guardando…"
          onClick={() =>
            start(async () => {
              const res = await setActivo(p!.id, !deactivating);
              if (!res.ok) return toast(res.error, "error");
              toast(res.message ?? "Listo.");
              onClose();
              router.refresh();
            })
          }
        >
          {deactivating ? "Sí, dar de baja" : "Sí, reactivar"}
        </Button>
      </div>
    </Modal>
  );
}

function ResetDialog({
  dialog,
  onClose,
  onDone,
}: {
  dialog: { person: Person } | null;
  onClose: () => void;
  onDone: (p: Person, password: string) => void;
}) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const p = dialog?.person;
  return (
    <Modal
      open={!!dialog}
      onClose={onClose}
      title={`¿Generar una contraseña nueva para ${p?.nombre}?`}
      description="La actual deja de funcionar. Te mostramos la nueva para que se la pases."
    >
      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onClose} disabled={pending}>
          Cancelar
        </Button>
        <Button
          icon={KeyRound}
          loading={pending}
          loadingText="Generando…"
          onClick={() =>
            start(async () => {
              const res = await resetPassword(p!.id);
              if (!res.ok) return toast(res.error, "error");
              onDone(p!, res.data!.password);
            })
          }
        >
          Generar contraseña
        </Button>
      </div>
    </Modal>
  );
}

function PasswordDialog({
  dialog,
  onClose,
}: {
  dialog: { nombre: string; email: string; password: string } | null;
  onClose: () => void;
}) {
  const toast = useToast();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(`Usuario: ${dialog!.email}\nContraseña: ${dialog!.password}`);
      toast("Copiaste los datos de acceso.");
    } catch {
      toast("No pudimos copiar. Seleccioná el texto y copialo a mano.", "error");
    }
  };
  return (
    <Modal
      open={!!dialog}
      onClose={onClose}
      title={`Datos de acceso de ${dialog?.nombre ?? ""}`}
      description="Pasáselos por un canal privado. La contraseña se muestra solo esta vez."
    >
      <div className="space-y-5">
        <dl className="space-y-3 rounded-field bg-subtle p-4">
          <div>
            <dt className="text-sm text-ink-soft">Usuario</dt>
            <dd className="font-mono text-base">{dialog?.email}</dd>
          </div>
          <div>
            <dt className="text-sm text-ink-soft">Contraseña temporal</dt>
            <dd className="select-all font-mono text-lg font-semibold tracking-wide">{dialog?.password}</dd>
          </div>
        </dl>
        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onClose}>
            Listo
          </Button>
          <Button icon={Copy} onClick={copy}>
            Copiar datos
          </Button>
        </div>
      </div>
    </Modal>
  );
}
