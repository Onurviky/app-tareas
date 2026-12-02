import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/database.types";

// Páginas para quien todavía no tiene sesión (login, registro y recuperación).
const PUBLIC_PATHS = ["/login", "/registro", "/unirme", "/recuperar"];
// Links de los emails: funcionan con o sin sesión abierta. El envío de avisos
// (/api/cron) se autentica con CRON_SECRET, no con sesión.
// /terminos es pública (con o sin sesión); /terminos/aceptar pide sesión en la página.
const ALWAYS_OPEN = ["/auth/confirmar", "/api/cron/", "/terminos"];

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // getClaims() refresca la sesión si venció y verifica la firma del JWT
  // localmente con la clave pública del proyecto (ES256, JWKS cacheado):
  // sin viaje al servidor de Auth en cada pedido.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ? { id: data.claims.sub } : null;

  const { pathname } = request.nextUrl;
  if (ALWAYS_OPEN.some((p) => pathname.startsWith(p))) return response;
  const isPublic = PUBLIC_PATHS.some((p) => pathname.startsWith(p));

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (user && isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}
