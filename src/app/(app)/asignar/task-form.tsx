"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Save, Send, X } from "lucide-react";
import { Button, buttonClass } from "@/components/kit/button";
import { Alert, Field, inputClass } from "@/components/kit/field";
import { useToast } from "@/components/kit/toast";
import type { Task, TaskPriority } from "@/lib/database.types";
import { PRIORITIES, PRIORITY } from "@/lib/tasks";
import { cn } from "@/lib/utils";
import { saveTask, type FieldErrors, type TaskInput } from "./actions";

export type Assignee = { id: string; nombre: string; equipo: string };

// <input type="datetime-local"> trabaja en hora local sin zona.
function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function defaultDeadline() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(18, 0, 0, 0);
  return toLocalInput(d.toISOString());
}

export function TaskForm({
  assignees,
  editing,
  groupByTeam,
}: {
  assignees: Assignee[];
  editing: Task | null;
  groupByTeam: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const [form, setForm] = useState<TaskInput>({
    titulo: editing?.titulo ?? "",
    descripcion: editing?.descripcion ?? "",
    prioridad: editing?.prioridad ?? "media",
    fecha_limite: editing
      ? toLocalInput(editing.fecha_limite)
      : defaultDeadline(),
    ubicacion: editing?.ubicacion ?? "",
    asignado_a:
      editing?.asignado_a ?? (assignees.length === 1 ? assignees[0]!.id : ""),
  });
  const [touched, setTouched] = useState<
    Partial<Record<keyof TaskInput, boolean>>
  >({});
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof TaskInput>(k: K, v: TaskInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setServerErrors((e) => ({ ...e, [k]: undefined }));
  };
  const blur = (k: keyof TaskInput) => setTouched((t) => ({ ...t, [k]: true }));

  // Validación en vivo (heurística 5), visible recién después de tocar el campo.
  const liveErrors: FieldErrors = useMemo(() => {
    const e: FieldErrors = {};
    if (form.titulo.trim().length < 3)
      e.titulo = "Escribí un título de al menos 3 caracteres.";
    if (!form.asignado_a) e.asignado_a = "Elegí a quién se la asignás.";
    if (
      form.fecha_limite &&
      Date.parse(form.fecha_limite) < Date.now() &&
      !editing
    )
      e.fecha_limite = "La fecha límite ya pasó. ¿Es correcta?";
    return e;
  }, [form, editing]);

  const errorFor = (k: keyof TaskInput) =>
    serverErrors[k] ?? (touched[k] ? liveErrors[k] : undefined);

  const groups = useMemo(() => {
    const m = new Map<string, Assignee[]>();
    for (const a of assignees) m.set(a.equipo, [...(m.get(a.equipo) ?? []), a]);
    return [...m.entries()];
  }, [assignees]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ titulo: true, asignado_a: true, fecha_limite: true });
    if (liveErrors.titulo || liveErrors.asignado_a) return;
    setError(null);
    start(async () => {
      const res = await saveTask(form, editing?.id);
      if (!res.ok) {
        setError(res.error);
        if ("fields" in res) setServerErrors(res.fields);
        return;
      }
      toast(res.message ?? "Listo.");
      router.push(`/tareas/${res.data!.id}`);
    });
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      className="space-y-6 rounded-card glass p-4 sm:p-6"
    >
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-8">
        {/* Columna izquierda: qué, quién, cuándo, dónde */}
        <div className="space-y-5">
          <Field label="Título" error={errorFor("titulo")}>
            {(a11y) => (
              <input
                {...a11y}
                autoFocus={!editing}
                value={form.titulo}
                onChange={(e) => set("titulo", e.target.value)}
                onBlur={() => blur("titulo")}
                maxLength={160}
                className={cn(inputClass, "h-11")}
                placeholder="Ej.: Cambiar disyuntor del tablero 3"
              />
            )}
          </Field>

          <Field label="Asignar a" error={errorFor("asignado_a")}>
            {(a11y) => (
              <select
                {...a11y}
                value={form.asignado_a}
                onChange={(e) => set("asignado_a", e.target.value)}
                onBlur={() => blur("asignado_a")}
                className={cn(inputClass, "h-11")}
              >
                <option value="">Elegí una persona…</option>
                {groupByTeam
                  ? groups.map(([equipo, list]) => (
                      <optgroup key={equipo} label={equipo}>
                        {list.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.nombre}
                          </option>
                        ))}
                      </optgroup>
                    ))
                  : assignees.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.nombre}
                      </option>
                    ))}
              </select>
            )}
          </Field>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-ink">Prioridad</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PRIORITIES.map((p: TaskPriority) => {
                const selected = form.prioridad === p;
                return (
                  <label
                    key={p}
                    className={cn(
                      "relative flex h-11 cursor-pointer items-center justify-center gap-2 rounded-field border text-sm font-medium",
                      selected
                        ? "border-accent-text text-ink"
                        : "border-line-strong text-ink-muted hover:bg-subtle",
                    )}
                  >
                    <input
                      type="radio"
                      name="prioridad"
                      value={p}
                      checked={selected}
                      onChange={() => set("prioridad", p)}
                      className="sr-only"
                    />
                    {selected && (
                      <motion.span
                        layoutId="prio-selected"
                        className="absolute inset-0 rounded-field bg-accent-soft ring-2 ring-accent-text"
                        transition={{ duration: 0.2 }}
                      />
                    )}
                    <span
                      aria-hidden
                      className={cn(
                        "relative size-2 rounded-full",
                        PRIORITY[p].dot,
                      )}
                    />
                    <span className="relative">{PRIORITY[p].label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              label="Fecha límite"
              optional
              error={errorFor("fecha_limite")}
            >
              {(a11y) => (
                <input
                  {...a11y}
                  type="datetime-local"
                  value={form.fecha_limite ?? ""}
                  onChange={(e) => set("fecha_limite", e.target.value)}
                  onBlur={() => blur("fecha_limite")}
                  className={cn(inputClass, "h-11")}
                />
              )}
            </Field>
            <Field label="Ubicación" optional>
              {(a11y) => (
                <input
                  {...a11y}
                  value={form.ubicacion ?? ""}
                  onChange={(e) => set("ubicacion", e.target.value)}
                  maxLength={300}
                  className={cn(inputClass, "h-11")}
                  placeholder="Ej.: Planta Norte, sector envasado"
                />
              )}
            </Field>
          </div>
        </div>

        {/* Columna derecha: descripción, a lo alto de toda la columna izquierda */}
        <Field
          label="Descripción"
          optional
          help="Qué hay que hacer y qué fotos tiene que sacar el empleado para demostrarlo."
          className="lg:h-full"
        >
          {(a11y) => (
            <textarea
              {...a11y}
              rows={6}
              value={form.descripcion}
              onChange={(e) => set("descripcion", e.target.value)}
              maxLength={4000}
              className={cn(
                inputClass,
                "min-h-36 flex-1 resize-none py-2 lg:min-h-0",
              )}
              placeholder="Ej.: Reemplazar el disyuntor. Sacar foto del tablero abierto, del disyuntor nuevo y del tablero cerrado con precinto."
            />
          )}
        </Field>
      </div>

      <AnimatePresence>
        {error && <Alert title="No se pudo guardar">{error}</Alert>}
      </AnimatePresence>

      <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-end">
        <p className="mr-auto hidden text-sm text-ink-soft lg:block">
          La fecha límite viene puesta para mañana a las 18:00. El empleado
          recibe la tarea al instante.
        </p>
        <Link
          href={editing ? `/tareas/${editing.id}` : "/tareas"}
          className={buttonClass("secondary")}
        >
          <X className="size-5" aria-hidden />
          Cancelar
        </Link>
        <Button
          type="submit"
          size="lg"
          icon={editing ? Save : Send}
          loading={pending}
          loadingText="Guardando…"
        >
          {editing ? "Guardar cambios" : "Asignar tarea"}
        </Button>
      </div>
    </form>
  );
}
