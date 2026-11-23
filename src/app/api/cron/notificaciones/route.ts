import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { CHANNELS, type Delivery } from "@/lib/notify/channels";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Envía los avisos encolados (email hoy; WhatsApp y push cuando se activen).
 * La llama la base con pg_net cada minuto si hay pendientes
 * (ver configure_notifications en la migración 0011), o a mano:
 *   curl -X POST http://localhost:3000/api/cron/notificaciones -H "Authorization: Bearer $CRON_SECRET"
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

function siteUrl(req: NextRequest) {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? req.nextUrl.origin).replace(/\/+$/, "");
}

async function run(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const admin = createAdminClient();
  const ctx = { siteUrl: siteUrl(req) };
  const resumen: Record<string, Record<string, number>> = {};

  for (const channel of CHANNELS) {
    const counts: Record<string, number> = { enviado: 0, omitido: 0, error: 0 };
    // Hasta 4 lotes de 50 por llamada; lo que quede sale en la próxima.
    for (let lote = 0; lote < 4; lote++) {
      const { data, error } = await admin.rpc("claim_notification_deliveries", { p_canal: channel.canal, p_limit: 50 });
      if (error) return NextResponse.json({ error: `No se pudo leer la cola: ${error.message}` }, { status: 500 });
      const batch = (data ?? []) as Delivery[];
      if (!batch.length) break;
      for (const d of batch) {
        const r = channel.enabled() ? await channel.send(d, ctx) : { estado: "omitido" as const, error: `Canal ${channel.canal} desactivado` };
        counts[r.estado] = (counts[r.estado] ?? 0) + 1;
        await admin.rpc("finish_notification_delivery", { p_id: d.delivery_id, p_estado: r.estado, p_error: r.error ?? null });
      }
    }
    resumen[channel.canal] = counts;
  }
  return NextResponse.json({ ok: true, resumen });
}

export const GET = run;
export const POST = run;
