"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Repeat, Save, Send, X } from "lucide-react";
import { Button, buttonClass } from "@/components/kit/button";
import { Alert, Field, inputClass } from "@/components/kit/field";
import { useToast } from "@/components/kit/toast";
import type { Task, TaskFrequency, TaskPriority, TaskTemplate } from "@/lib/database.types";
import { describeRule, FREQUENCIES, formatDay, nextOccurrence, todayIn, WEEKDAYS } from "@/lib/recurrence";
import { PRIORITIES, PRIORITY } from "@/lib/tasks";
import { cn } from "@/lib/utils";
import type { FileRef } from "@/lib/files";
import { saveSeries, saveTask, type FieldErrors, type SeriesFieldErrors, type TaskInput } from "./actions";
import { AttachmentsField } from "./attachments-field";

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

type Rule = {
  frecuencia: TaskFrequency;
  dias_semana: number[];
  dia_mes: number;
  intervalo_dias: number;
  hora_limite: string;
  fecha_inicio: string;
  fecha_fin: string;
};

function initialRule(s: TaskTemplate | null): Rule {
  const today = todayIn();
  const dow = ((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;
  return {
    frecuencia: s?.frecuencia ?? "diaria",
    dias_semana: s?.dias_semana ?? [dow],
    dia_mes: s?.dia_mes ?? Number(today.slice(8, 10)),
    intervalo_dias: s?.intervalo_dias ?? 2,
    hora_limite: s?.hora_limite.slice(0, 5) ?? "18:00",
    fecha_inicio: s?.fecha_inicio ?? today,
    fecha_fin: s?.fecha_fin ?? "",
  };
}

export function TaskForm({
  assignees,
  editing,
  editingSeries = null,
  startRepeating = false,
  groupByTeam,
  stationId,
  initialAttachments = [],
}: {
  /** Estación activa: ahí se suben los adjuntos nuevos. */
  stationId: string;
  initialAttachments?: FileRef[];
  /** Abrir con "Repetir" ya marcado (desde Tareas repetitivas → Nueva). */
  startRepeating?: boolean;
  assignees: Assignee[];
  /** Tarea suelta (o una sola repetición de una serie) que se está editando. */
  editing: Task | null;
  /** Serie completa que se está editando. */
  editingSeries?: TaskTemplate | null;
  groupByTeam: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const base = editingSeries ?? editing;
  const [form, setForm] = useState<TaskInput>({
    titulo: base?.titulo ?? "",
    descripcion: base?.descripcion ?? "",
    prioridad: base?.prioridad ?? "media",
    fecha_limite: editing ? toLocalInput(editing.fecha_limite) : defaultDeadline(),
    ubicacion: base?.ubicacion ?? "",
    asignado_a: base?.asignado_a ?? (assignees.length === 1 ? assignees[0]!.id : ""),
  });
  // Repetir: solo al crear una tarea nueva o al editar una serie.
  const canRepeat = !editing;
  const [repeat, setRepeat] = useState(!!editingSeries || (startRepeating && !editing));
  const [rule, setRule] = useState<Rule>(() => initialRule(editingSeries));
  const [attachments, setAttachments] = useState<FileRef[]>(initialAttachments);
  const [uploading, setUploading] = useState(false);
  const [touched, setTouched] = useState<Partial<Record<keyof TaskInput, boolean>>>({});
  const [serverErrors, setServerErrors] = useState<FieldErrors & SeriesFieldErrors>({});
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof TaskInput>(k: K, v: TaskInput[K]) => {
    setForm((f) => ({ ...f, [k]: v }));
    setServerErrors((e) => ({ ...e, [k]: undefined }));
  };
  const setR = <K extends keyof Rule>(k: K, v: Rule[K]) => {
    setRule((r) => ({ ...r, [k]: v }));
    setServerErrors((e) => ({ ...e, [k]: undefined }));
  };
  const blur = (k: keyof TaskInput) => setTouched((t) => ({ ...t, [k]: true }));

  // Validación en vivo (heurística 5), visible recién después de tocar el campo.
  const liveErrors: FieldErrors = useMemo(() => {
    const e: FieldErrors = {};
    if (form.titulo.trim().length < 3) e.titulo = "Escribí un título de al menos 3 caracteres.";
    if (!form.asignado_a) e.asignado_a = "Elegí a quién se la asignás.";
    if (!repeat && form.fecha_limite && Date.parse(form.fecha_limite) < Date.now() && !editing)
      e.fecha_limite = "La fecha límite ya pasó. ¿Es correcta?";
    return e;
  }, [form, editing, repeat]);

  const ruleError =
    rule.frecuencia === "semanal" && rule.dias_semana.length === 0
      ? "Elegí al menos un día de la semana."
      : rule.fecha_fin && rule.fecha_fin < rule.fecha_inicio
        ? "La fecha de fin tiene que ser después del inicio."
        : null;

  const errorFor = (k: keyof TaskInput) => serverErrors[k] ?? (touched[k] ? liveErrors[k] : undefined);

  const groups = useMemo(() => {
    const m = new Map<string, Assignee[]>();
    for (const a of assignees) m.set(a.equipo, [...(m.get(a.equipo) ?? []), a]);
    return [...m.entries()];
  }, [assignees]);

  const ruleForPreview = {
    ...rule,
    hora_limite: rule.hora_limite || "18:00",
    fecha_fin: rule.fecha_fin || null,
    dias_semana: rule.dias_semana,
    ultima_generada: null,
  };
  const proxima = repeat && !ruleError ? nextOccurrence(ruleForPreview) : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ titulo: true, asignado_a: true, fecha_limite: true });
    if (liveErrors.titulo || liveErrors.asignado_a || (repeat && ruleError) || uploading) return;
    setError(null);
    const file_ids = attachments.map((f) => f.id);
    start(async () => {
      if (repeat) {
        const res = await saveSeries(
          {
            titulo: form.titulo,
            descripcion: form.descripcion,
            prioridad: form.prioridad,
            ubicacion: form.ubicacion,
            asignado_a: form.asignado_a,
            frecuencia: rule.frecuencia,
            dias_semana: rule.dias_semana,
            dia_mes: rule.dia_mes,
            intervalo_dias: rule.intervalo_dias,
            hora_limite: rule.hora_limite,
            fecha_inicio: rule.fecha_inicio,
            fecha_fin: rule.fecha_fin,
            file_ids,
          },
          editingSeries?.id,
        );
        if (!res.ok) {
          setError(res.error);
          if ("fields" in res) setServerErrors(res.fields);
          return;
        }
        toast(
          res.message +
            (!editingSeries && res.data!.generadas > 0 ? " La de hoy ya está asignada." : ""),
        );
        router.push("/tareas/series");
        return;
      }
      const res = await saveTask({ ...form, file_ids }, editing?.id);
      if (!res.ok) {
        setError(res.error);
        if ("fields" in res) setServerErrors(res.fields);
        return;
      }
      toast(res.message ?? "Listo.");
      router.push(`/tareas/${res.data!.id}`);
    });
  };

  const cancelHref = editingSeries ? "/tareas/series" : editing ? `/tareas/${editing.id}` : "/tareas";

  return (
    <form onSubmit={submit} noValidate className="space-y-6 rounded-card glass p-4 sm:p-6">
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-8">
        {/* Columna izquierda: qué, quién, cuándo, dónde */}
        <div className="space-y-5">
          <Field label="Título" error={errorFor("titulo")}>
            {(a11y) => (
              <input
                {...a11y}
                autoFocus={!base}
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
                      selected ? "border-accent-text text-ink" : "border-line-strong text-ink-muted hover:bg-subtle",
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
                    <span aria-hidden className={cn("relative size-2 rounded-full", PRIORITY[p].dot)} />
                    <span className="relative">{PRIORITY[p].label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="grid gap-5 sm:grid-cols-2">
            {!repeat && (
              <Field label="Fecha límite" optional error={errorFor("fecha_limite")}>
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
            )}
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
              className={cn(inputClass, "min-h-36 flex-1 resize-none py-2 lg:min-h-0")}
              placeholder="Ej.: Reemplazar el disyuntor. Sacar foto del tablero abierto, del disyuntor nuevo y del tablero cerrado con precinto."
            />
          )}
        </Field>
      </div>

      <div className="border-t border-line pt-5">
        <AttachmentsField stationId={stationId} value={attachments} onChange={setAttachments} onBusyChange={setUploading} />
        {repeat && attachments.length > 0 && (
          <p className="mt-2 text-sm text-ink-soft">Cada repetición nueva lleva estos adjuntos.</p>
        )}
      </div>

      {editing?.template_id && (
        <Alert tone="info" title="Esta tarea es parte de una serie que se repite">
          Los cambios aplican solo a esta repetición. Para cambiar todas las próximas, editá la serie en{" "}
          <Link href="/tareas/series" className="font-medium underline underline-offset-4">
            Tareas repetitivas
          </Link>
          .
        </Alert>
      )}

      {canRepeat && (
        <section aria-labelledby="repetir" className="space-y-4 rounded-card border border-line p-4">
          <label className="flex cursor-pointer items-start gap-3">
            <input
              type="checkbox"
              checked={repeat}
              disabled={!!editingSeries}
              onChange={(e) => setRepeat(e.target.checked)}
              className="mt-0.5 size-5 accent-[var(--color-accent)]"
            />
            <span>
              <span id="repetir" className="flex items-center gap-2 font-medium text-ink">
                <Repeat className="size-4" aria-hidden />
                Repetir
              </span>
              <span className="text-sm text-ink-soft">
                {editingSeries
                  ? "Los cambios se aplican a las repeticiones de hoy en adelante que todavía no se empezaron."
                  : "Se crea una tarea nueva en cada repetición, con su propio estado, entrega y revisión."}
              </span>
            </span>
          </label>

          <AnimatePresence initial={false}>
            {repeat && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2 }}
                className="space-y-5 overflow-hidden"
              >
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium text-ink">Frecuencia</legend>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {FREQUENCIES.map((f) => (
                      <label
                        key={f.value}
                        className={cn(
                          "flex h-11 cursor-pointer items-center justify-center rounded-field border text-sm font-medium",
                          rule.frecuencia === f.value
                            ? "border-accent-text bg-accent-soft text-ink ring-2 ring-accent-text"
                            : "border-line-strong text-ink-muted hover:bg-subtle",
                        )}
                      >
                        <input
                          type="radio"
                          name="frecuencia"
                          value={f.value}
                          checked={rule.frecuencia === f.value}
                          onChange={() => setR("frecuencia", f.value)}
                          className="sr-only"
                        />
                        {f.label}
                      </label>
                    ))}
                  </div>
                </fieldset>

                {rule.frecuencia === "semanal" && (
                  <fieldset className="space-y-2">
                    <legend className="text-sm font-medium text-ink">Días de la semana</legend>
                    <div className="flex flex-wrap gap-2">
                      {WEEKDAYS.map((d) => {
                        const on = rule.dias_semana.includes(d.n);
                        return (
                          <label
                            key={d.n}
                            title={d.label}
                            className={cn(
                              "flex size-11 cursor-pointer items-center justify-center rounded-full border text-sm font-semibold",
                              on
                                ? "border-accent-text bg-accent-soft text-ink ring-2 ring-accent-text"
                                : "border-line-strong text-ink-muted hover:bg-subtle",
                            )}
                          >
                            <input
                              type="checkbox"
                              checked={on}
                              onChange={() =>
                                setR(
                                  "dias_semana",
                                  on ? rule.dias_semana.filter((x) => x !== d.n) : [...rule.dias_semana, d.n].sort(),
                                )
                              }
                              className="sr-only"
                              aria-label={d.label}
                            />
                            {d.short}
                          </label>
                        );
                      })}
                    </div>
                    {(serverErrors.dias_semana || ruleError?.startsWith("Elegí al menos")) && (
                      <p role="alert" className="text-sm text-danger">
                        {serverErrors.dias_semana ?? ruleError}
                      </p>
                    )}
                  </fieldset>
                )}

                <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
                  {rule.frecuencia === "mensual" && (
                    <Field label="Día del mes" help="Si el mes es más corto, el último día." error={serverErrors.dia_mes}>
                      {(a11y) => (
                        <input
                          {...a11y}
                          type="number"
                          min={1}
                          max={31}
                          value={rule.dia_mes}
                          onChange={(e) => setR("dia_mes", Number(e.target.value))}
                          className={cn(inputClass, "h-11")}
                        />
                      )}
                    </Field>
                  )}
                  {rule.frecuencia === "cada_x_dias" && (
                    <Field label="Cada cuántos días" error={serverErrors.intervalo_dias}>
                      {(a11y) => (
                        <input
                          {...a11y}
                          type="number"
                          min={2}
                          max={365}
                          value={rule.intervalo_dias}
                          onChange={(e) => setR("intervalo_dias", Number(e.target.value))}
                          className={cn(inputClass, "h-11")}
                        />
                      )}
                    </Field>
                  )}
                  <Field label="Vence a las" error={serverErrors.hora_limite}>
                    {(a11y) => (
                      <input
                        {...a11y}
                        type="time"
                        value={rule.hora_limite}
                        onChange={(e) => setR("hora_limite", e.target.value)}
                        className={cn(inputClass, "h-11")}
                      />
                    )}
                  </Field>
                  <Field label="Desde" error={serverErrors.fecha_inicio}>
                    {(a11y) => (
                      <input
                        {...a11y}
                        type="date"
                        value={rule.fecha_inicio}
                        onChange={(e) => setR("fecha_inicio", e.target.value)}
                        className={cn(inputClass, "h-11")}
                      />
                    )}
                  </Field>
                  <Field
                    label="Hasta"
                    optional
                    error={serverErrors.fecha_fin ?? (ruleError?.startsWith("La fecha de fin") ? ruleError : undefined)}
                  >
                    {(a11y) => (
                      <input
                        {...a11y}
                        type="date"
                        min={rule.fecha_inicio}
                        value={rule.fecha_fin}
                        onChange={(e) => setR("fecha_fin", e.target.value)}
                        className={cn(inputClass, "h-11")}
                      />
                    )}
                  </Field>
                </div>

                {!ruleError && (
                  <p className="text-sm text-ink-soft">
                    <strong className="text-ink">{describeRule(ruleForPreview)}</strong>
                    {proxima ? ` · próxima: ${formatDay(proxima)}` : " · no hay repeticiones en ese período"}
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}

      <AnimatePresence>{error && <Alert title="No se pudo guardar">{error}</Alert>}</AnimatePresence>

      <div className="flex flex-col-reverse gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-end">
        <p className="mr-auto hidden text-sm text-ink-soft lg:block">
          {repeat
            ? "Cada repetición le llega al empleado el mismo día, como una tarea nueva."
            : "La fecha límite viene puesta para mañana a las 18:00. El empleado recibe la tarea al instante."}
        </p>
        <Link href={cancelHref} className={buttonClass("secondary")}>
          <X className="size-5" aria-hidden />
          Cancelar
        </Link>
        <Button
          type="submit"
          size="lg"
          icon={base ? Save : repeat ? Repeat : Send}
          loading={pending}
          loadingText="Guardando…"
          disabled={uploading}
        >
          {base ? "Guardar cambios" : repeat ? "Crear tarea repetitiva" : "Asignar tarea"}
        </Button>
      </div>
    </form>
  );
}
