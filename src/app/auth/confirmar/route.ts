import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

const TIPOS: EmailOtpType[] = ["signup", "email", "recovery", "magiclink", "invite", "email_change"];

/** Solo destinos internos: evita que el link lleve a otro sitio (open redirect). */
function destinoSeguro(next: string | null, fallback: string) {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return fallback;
  return next;
}

/**
 * Destino de los links que mandamos por email (confirmar cuenta, recuperar contraseña).
 * Verifica el token con Supabase, deja la sesión iniciada y redirige.
 * Funciona aunque el email se abra en otro dispositivo (usa token_hash, no PKCE).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const url = request.nextUrl.clone();
  url.search = "";

  if (tokenHash && type && TIPOS.includes(type)) {
    const supabase = await createClient();
    await supabase.auth.signOut(); // si había otra sesión abierta en este navegador
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      const destino = type === "recovery" ? "/nueva-contrasena" : destinoSeguro(searchParams.get("next"), "/tareas");
      const [path, query] = destino.split("?");
      url.pathname = path!;
      url.search = query ? `?${query}` : "";
      return NextResponse.redirect(url);
    }
  }

  url.pathname = "/login";
  url.searchParams.set("error", "link");
  return NextResponse.redirect(url);
}
