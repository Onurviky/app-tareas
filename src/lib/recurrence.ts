// Reglas de repetición: textos y cálculos compartidos por servidor y cliente.
// La generación real de repeticiones la hace la base (generate_recurring_tasks).
import type { TaskFrequency, TaskTemplate } from "@/lib/database.types";

export const DEFAULT_TZ = "America/Argentina/Buenos_Aires";

export const WEEKDAYS = [
  { n: 1, short: "L", label: "lunes" },
  { n: 2, short: "M", label: "martes" },
  { n: 3, short: "X", label: "miércoles" },
  { n: 4, short: "J", label: "jueves" },
  { n: 5, short: "V", label: "viernes" },
  { n: 6, short: "S", label: "sábado" },
  { n: 7, short: "D", label: "domingo" },
] as const;

export const FREQUENCIES: { value: TaskFrequency; label: string }[] = [
  { value: "diaria", label: "Todos los días" },
  { value: "semanal", label: "Semanal" },
  { value: "mensual", label: "Mensual" },
  { value: "cada_x_dias", label: "Cada X días" },
];

type Rule = Pick<
  TaskTemplate,
  "frecuencia" | "dias_semana" | "dia_mes" | "intervalo_dias" | "hora_limite" | "fecha_inicio" | "fecha_fin"
>;

/** Fecha de hoy (YYYY-MM-DD) en la zona horaria indicada. */
export function todayIn(tz = DEFAULT_TZ) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(
    new Date(),
  );
}

const toUtc = (d: string) => new Date(`${d}T00:00:00Z`);
const fromUtc = (d: Date) => d.toISOString().slice(0, 10);
const addDays = (d: string, n: number) => fromUtc(new Date(toUtc(d).getTime() + n * 86_400_000));
const isoDow = (d: string) => ((toUtc(d).getUTCDay() + 6) % 7) + 1;
const daysBetween = (a: string, b: string) => Math.round((toUtc(b).getTime() - toUtc(a).getTime()) / 86_400_000);

function listJoin(items: string[]) {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} y ${items[items.length - 1]}`;
}

/** Misma regla que template_occurs_on() en la base. */
export function occursOn(t: Rule, d: string) {
  if (d < t.fecha_inicio || (t.fecha_fin && d > t.fecha_fin)) return false;
  switch (t.frecuencia) {
    case "diaria":
      return true;
    case "semanal":
      return (t.dias_semana ?? []).includes(isoDow(d));
    case "mensual": {
      const date = toUtc(d);
      const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
      return date.getUTCDate() === Math.min(t.dia_mes ?? 1, last);
    }
    case "cada_x_dias":
      return daysBetween(t.fecha_inicio, d) % (t.intervalo_dias ?? 1) === 0;
  }
}

/** Próxima repetición todavía no generada (o null si la serie terminó). */
export function nextOccurrence(t: Rule & Pick<TaskTemplate, "ultima_generada">, today = todayIn()) {
  let d = [today, t.fecha_inicio, t.ultima_generada ? addDays(t.ultima_generada, 1) : ""].sort().at(-1)!;
  for (let i = 0; i < 400; i++, d = addDays(d, 1)) {
    if (t.fecha_fin && d > t.fecha_fin) return null;
    if (occursOn(t, d)) return d;
  }
  return null;
}

export function formatHour(h: string) {
  return h.slice(0, 5);
}

/** "Los lunes y jueves · vence 10:30" */
export function describeRule(t: Rule) {
  let base: string;
  switch (t.frecuencia) {
    case "diaria":
      base = "Todos los días";
      break;
    case "semanal": {
      const days = [...(t.dias_semana ?? [])].sort();
      if (days.length === 7) base = "Todos los días";
      else if (days.join() === "1,2,3,4,5") base = "De lunes a viernes";
      else if (days.join() === "6,7") base = "Los fines de semana";
      else base = `Los ${listJoin(days.map((n) => WEEKDAYS[n - 1]!.label))}`;
      break;
    }
    case "mensual":
      base = t.dia_mes && t.dia_mes >= 29 ? `El día ${t.dia_mes} de cada mes (o el último)` : `El día ${t.dia_mes} de cada mes`;
      break;
    case "cada_x_dias":
      base = `Cada ${t.intervalo_dias} días`;
      break;
  }
  return `${base} · vence ${formatHour(t.hora_limite)}`;
}

/** "lun 24 nov" */
export function formatDay(d: string) {
  return toUtc(d).toLocaleDateString("es-AR", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short" });
}
