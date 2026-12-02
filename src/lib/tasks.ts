import type { Task, TaskPriority, TaskStatus, UserRole } from "@/lib/database.types";

export const STATUS: Record<TaskStatus, { label: string; className: string }> = {
  pendiente: { label: "Pendiente", className: "bg-st-pendiente-bg text-st-pendiente" },
  en_progreso: { label: "En progreso", className: "bg-st-progreso-bg text-st-progreso" },
  en_revision: { label: "En revisión", className: "bg-st-revision-bg text-st-revision" },
  aprobada: { label: "Aprobada", className: "bg-st-aprobada-bg text-st-aprobada" },
  rechazada: { label: "Rechazada", className: "bg-st-rechazada-bg text-st-rechazada" },
};

export const PRIORITY: Record<TaskPriority, { label: string; dot: string; text: string; weight: number }> = {
  urgente: { label: "Urgente", dot: "bg-danger", text: "text-danger font-semibold", weight: 0 },
  alta: { label: "Alta", dot: "bg-st-revision", text: "text-st-revision", weight: 1 },
  media: { label: "Media", dot: "bg-st-progreso", text: "text-ink-soft", weight: 2 },
  baja: { label: "Baja", dot: "bg-line-strong", text: "text-ink-soft", weight: 3 },
};

export const PRIORITIES: TaskPriority[] = ["baja", "media", "alta", "urgente"];

export function isOverdue(task: Pick<Task, "fecha_limite" | "estado">, now = Date.now()) {
  return !!task.fecha_limite && task.estado !== "aprobada" && new Date(task.fecha_limite).getTime() < now;
}

export function isDone(task: Pick<Task, "estado">) {
  return task.estado === "aprobada";
}

/** Orden de los grupos de "Faltantes": lo que requiere acción de quien mira, primero. */
export function pendingGroups(rol: UserRole): { estado: TaskStatus; label: string }[] {
  if (rol === "empleado") {
    return [
      { estado: "rechazada", label: "Para corregir" },
      { estado: "en_progreso", label: "En progreso" },
      { estado: "pendiente", label: "Por empezar" },
      { estado: "en_revision", label: "Esperando revisión" },
    ];
  }
  return [
    { estado: "en_revision", label: "Para revisar" },
    { estado: "rechazada", label: "Rechazadas, esperando corrección" },
    { estado: "en_progreso", label: "En progreso" },
    { estado: "pendiente", label: "Sin empezar" },
  ];
}

export function byPriorityThenDeadline(a: Task, b: Task) {
  const p = PRIORITY[a.prioridad].weight - PRIORITY[b.prioridad].weight;
  if (p !== 0) return p;
  const da = a.fecha_limite ? new Date(a.fecha_limite).getTime() : Infinity;
  const db = b.fecha_limite ? new Date(b.fecha_limite).getTime() : Infinity;
  return da - db;
}

const TZ = "America/Argentina/Buenos_Aires";

export function formatDeadline(iso: string | null) {
  if (!iso) return "Sin fecha límite";
  const d = new Date(iso);
  const today = new Date();
  const fmtDay = (x: Date) => x.toLocaleDateString("es-AR", { timeZone: TZ });
  // 24 h siempre: Node y algunos navegadores usan "p. m." por defecto para es-AR.
  const time = d.toLocaleTimeString("es-AR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const tomorrow = new Date(today.getTime() + 86_400_000);
  const yesterday = new Date(today.getTime() - 86_400_000);
  if (fmtDay(d) === fmtDay(today)) return `Hoy ${time}`;
  if (fmtDay(d) === fmtDay(tomorrow)) return `Mañana ${time}`;
  if (fmtDay(d) === fmtDay(yesterday)) return `Ayer ${time}`;
  return d.toLocaleDateString("es-AR", { timeZone: TZ, weekday: "short", day: "numeric", month: "short" }) + ` ${time}`;
}

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString("es-AR", {
    timeZone: TZ,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}

export const ROLE_LABEL: Record<UserRole, string> = {
  jefe: "Jefe",
  encargado: "Encargado",
  empleado: "Empleado",
};

export function initials(nombre: string) {
  return nombre
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
