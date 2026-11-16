import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Cierra la sesión de un usuario sin acceso (desactivado o sin perfil) y lo
 * manda al login con el motivo. Sin esto, el middleware lo devolvería de
 * /login a / y quedaría en un bucle de redirecciones.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();

  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  if (request.nextUrl.searchParams.get("motivo") === "inactivo") {
    url.searchParams.set("error", "inactivo");
  }
  return NextResponse.redirect(url);
}
