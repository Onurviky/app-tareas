/**
 * Traduce errores de Supabase/Postgres a mensajes claros: qué pasó y qué hacer.
 * Los mensajes propios de nuestras funciones SQL ya están en español y se
 * muestran tal cual; los técnicos se reemplazan por uno comprensible.
 */
type PgLike = { code?: string; message?: string } | null | undefined;

const OWN_CODES = new Set(["23514", "42501", "P0002", "P0001"]);

export function friendlyError(err: PgLike, fallback = "No pudimos guardar los cambios. Probá de nuevo en unos segundos."): string {
  if (!err) return fallback;
  const msg = err.message ?? "";
  const technical = /violates|constraint|syntax|column|relation|function|permission denied|JWT|fetch/i.test(msg);

  if (err.code && OWN_CODES.has(err.code) && msg && !technical) return msg;
  if (err.code === "42501" || /row-level security|permission denied/i.test(msg)) {
    return "No tenés permiso para hacer esto. Si creés que es un error, hablá con tu jefe.";
  }
  if (err.code === "23505") return "Ya existe un registro con esos datos.";
  if (/fetch|network|Failed to fetch/i.test(msg)) return "No hay conexión. Revisá tu internet y probá de nuevo.";
  return fallback;
}

export type ActionResult<T = undefined> = { ok: true; data?: T; message?: string } | { ok: false; error: string };
