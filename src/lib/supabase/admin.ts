import "server-only";
import { createClient } from "@supabase/supabase-js";
import ws from "ws";
import type { Database } from "@/lib/database.types";

/**
 * Cliente con service_role: saltea RLS. Usar SOLO en server actions
 * que ya verificaron que el usuario logueado es jefe.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en las variables de entorno");
  return createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    // Node 20 no trae WebSocket nativo; supabase-js lo exige al crear el cliente.
    realtime: { transport: ws as unknown as typeof WebSocket },
  });
}
