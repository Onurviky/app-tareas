"use client";

import Link from "next/link";
const MotionLink = motion.create(Link);
import { useEffect, useMemo, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { CalendarClock, ChevronRight, ClipboardPlus, Inbox, PartyPopper, Repeat, Search, UserRound } from "lucide-react";
import { ButtonLink } from "@/components/kit/button";
import { CountUp } from "@/components/kit/count-up";
import { EmptyState, OverdueBadge, PriorityLabel, StatusBadge } from "@/components/kit/task-bits";
import type { Task, UserRole } from "@/lib/database.types";
import { byPriorityThenDeadline, formatDeadline, isDone, isOverdue, pendingGroups } from "@/lib/tasks";
import { cn } from "@/lib/utils";

type View = "faltantes" | "terminadas";

export function TaskList({
  tasks,
  names,
  rol,
  initialView,
}: {
  tasks: Task[];
  names: Record<string, string>;
  rol: UserRole;
  initialView: View;
}) {
  const [view, setView] = useState<View>(initialView);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const isManager = rol !== "empleado";

  // "/" enfoca la búsqueda (heurística 7: atajos para usuarios frecuentes)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const changeView = (v: View) => {
    setView(v);
    const url = new URL(window.location.href);
    url.searchParams.set("vista", v);
    window.history.replaceState(null, "", url);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tasks;
    return tasks.filter(
      (t) =>
        t.titulo.toLowerCase().includes(q) ||
        (t.ubicacion ?? "").toLowerCase().includes(q) ||
        (names[t.asignado_a] ?? "").toLowerCase().includes(q),
    );
  }, [tasks, query, names]);

  const pending = filtered.filter((t) => !isDone(t));
  const done = filtered.filter(isDone).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  const overdueCount = tasks.filter((t) => isOverdue(t)).length;
  const toReview = tasks.filter((t) => t.estado === "en_revision").length;

  const groups = pendingGroups(rol)
    .map((g) => ({ ...g, items: pending.filter((t) => t.estado === g.estado).sort(byPriorityThenDeadline) }))
    .filter((g) => g.items.length > 0);

  return (
    <div className="space-y-6">
      {/* Resumen: tres números, sin decoración */}
      <dl className="grid grid-cols-3 gap-3">
        <Stat index={0} label="Faltantes" value={tasks.filter((t) => !isDone(t)).length} />
        <Stat
          index={1}
          label={isManager ? "Para revisar" : "Terminadas"}
          value={isManager ? toReview : tasks.filter(isDone).length}
        />
        <Stat index={2} label="Atrasadas" value={overdueCount} alert={overdueCount > 0} />
      </dl>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div role="tablist" aria-label="Vista" className="inline-flex rounded-field glass p-1">
          {(["faltantes", "terminadas"] as const).map((v) => (
            <button
              key={v}
              role="tab"
              type="button"
              aria-selected={view === v}
              onClick={() => changeView(v)}
              className={cn(
                "relative h-10 rounded-[6px] px-5 text-sm font-medium",
                view === v ? "text-white" : "text-ink-soft hover:text-ink",
              )}
            >
              {view === v && (
                <motion.span
                  layoutId="view-tab"
                  className="absolute inset-0 rounded-[6px] bg-accent"
                  transition={{ duration: 0.2 }}
                />
              )}
              <span className="relative">
                {v === "faltantes" ? `Faltantes (${pending.length})` : `Terminadas (${done.length})`}
              </span>
            </button>
          ))}
        </div>

        <div className="relative flex-1">
          <label htmlFor="buscar" className="sr-only">
            Buscar tareas
          </label>
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-ink-faint" aria-hidden />
          <input
            ref={searchRef}
            id="buscar"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isManager ? "Buscar por tarea, lugar o persona" : "Buscar por tarea o lugar"}
            aria-keyshortcuts="/"
            className="h-11 w-full rounded-field border border-line-strong glass-field pl-11 pr-12 text-base"
          />
          <kbd className="pointer-events-none absolute right-4 top-1/2 hidden -translate-y-1/2 rounded border border-line-strong px-1.5 font-mono text-xs text-ink-faint sm:block">
            /
          </kbd>
        </div>

        {isManager && (
          <ButtonLink href="/asignar" icon={ClipboardPlus}>
            Nueva tarea
          </ButtonLink>
        )}
      </div>

      <motion.div
          key={view}
          role="tabpanel"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.15 }}
          className="space-y-8"
        >
          {view === "faltantes" ? (
            groups.length === 0 ? (
              query ? (
                <EmptyState icon={Search} title="No hay tareas que coincidan">
                  Probá con otra palabra o borrá la búsqueda.
                </EmptyState>
              ) : (
                <EmptyState icon={PartyPopper} title="No hay tareas pendientes">
                  {isManager ? "Cuando asignes una tarea, va a aparecer acá." : "Cuando te asignen una tarea, va a aparecer acá."}
                </EmptyState>
              )
            ) : (
              groups.map((g) => (
                <section key={g.estado} aria-labelledby={`g-${g.estado}`} className="space-y-3">
                  <h2 id={`g-${g.estado}`} className="eyebrow">
                    {g.label} <span className="font-normal text-ink-faint">· {g.items.length}</span>
                  </h2>
                  <ul className="space-y-2">
                    {g.items.map((t, i) => (
                      <TaskRow key={t.id} task={t} index={i} assignee={isManager ? names[t.asignado_a] : undefined} />
                    ))}
                  </ul>
                </section>
              ))
            )
          ) : done.length === 0 ? (
            <EmptyState icon={Inbox} title={query ? "No hay tareas que coincidan" : "Todavía no hay tareas terminadas"}>
              {query ? "Probá con otra palabra." : "Una tarea queda terminada cuando se aprueba su entrega."}
            </EmptyState>
          ) : (
            <ul className="space-y-2">
              {done.map((t, i) => (
                <TaskRow key={t.id} task={t} index={i} assignee={isManager ? names[t.asignado_a] : undefined} />
              ))}
            </ul>
          )}
        </motion.div>
    </div>
  );
}

function Stat({ label, value, alert, index = 0 }: { label: string; value: number; alert?: boolean; index?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={{ opacity: 0, y: reduce ? 0 : 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: reduce ? 0 : 0.08 + index * 0.06, ease: [0.2, 0.8, 0.2, 1] }}
      className={cn("glass rounded-card p-4 sm:p-6", alert && "border-danger/40!")}>
      <dt className={cn("eyebrow", alert && "text-danger")}>{label}</dt>
      <dd className={cn("mt-2 font-display text-4xl leading-none font-semibold tabular-nums sm:text-5xl", alert && "text-danger")}>
        <CountUp to={value} />
      </dd>
    </motion.div>
  );
}

function TaskRow({ task, index, assignee }: { task: Task; index: number; assignee?: string }) {
  const overdue = isOverdue(task);
  const reduce = useReducedMotion();
  return (
    <motion.li
      layout={!reduce}
      initial={{ opacity: 0, y: reduce ? 0 : 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2, delay: reduce ? 0 : Math.min(index, 8) * 0.03 }}
    >
      <MotionLink
        href={`/tareas/${task.id}`}
        whileHover={reduce ? undefined : { y: -3 }}
        whileTap={reduce ? undefined : { scale: 0.99 }}
        transition={{ duration: 0.18 }}
        className={cn(
          "glass flex items-center gap-4 rounded-card p-4 hover:border-white/20!",
          overdue && "border-danger/40!",
        )}
      >
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge estado={task.estado} />
            {overdue && <OverdueBadge />}
            {task.template_id && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-soft">
                <Repeat className="size-3.5" aria-hidden />
                Se repite
              </span>
            )}
          </div>
          <p className="font-medium text-ink">{task.titulo}</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-soft">
            <PriorityLabel prioridad={task.prioridad} />
            <span className="inline-flex items-center gap-1.5">
              <CalendarClock className="size-5" aria-hidden />
              {formatDeadline(task.fecha_limite)}
            </span>
            {assignee && (
              <span className="inline-flex items-center gap-1.5">
                <UserRound className="size-5" aria-hidden />
                {assignee}
              </span>
            )}
          </div>
        </div>
        <ChevronRight className="size-5 shrink-0 text-ink-faint" aria-hidden />
      </MotionLink>
    </motion.li>
  );
}
