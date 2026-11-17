import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";

type Tipo = "crear_empresa" | "unirse";

/** Intentos por IP por hora. Frena la creación masiva de empresas y probar códigos al azar. */
const LIMITES: Record<Tipo, number> = { crear_empresa: 5, unirse: 15 };

export async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}

/** Registra el intento y devuelve false si la IP superó el límite de la última hora. */
export async function permitirIntento(tipo: Tipo): Promise<boolean> {
  const admin = createAdminClient();
  const ip = await clientIp();
  const desde = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count } = await admin
    .from("registro_intentos")
    .select("id", { count: "exact", head: true })
    .eq("ip", ip)
    .eq("tipo", tipo)
    .gte("created_at", desde);
  if ((count ?? 0) >= LIMITES[tipo]) return false;
  await admin.from("registro_intentos").insert({ ip, tipo });
  return true;
}

/** Normaliza un código escrito por la persona: mayúsculas, sin guiones ni espacios. */
export function normalizarCodigo(input: string) {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function slugDesdeNombre(nombre: string) {
  const base = nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  const sufijo = Math.random().toString(36).slice(2, 6);
  return `${base.length >= 2 ? base : "empresa"}-${sufijo}`;
}

/**
 * Crea una cuenta NUEVA (nunca reutiliza una existente) y la deja activa en la empresa.
 * Si algo falla a mitad de camino, borra la cuenta para no dejar datos a medias.
 */
export async function crearCuenta(opts: {
  nombre: string;
  email: string;
  password: string;
  rol: "jefe" | "empleado";
  orgId: string;
}): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  const admin = createAdminClient();
  const { data, error } = await admin.auth.admin.createUser({
    email: opts.email,
    password: opts.password,
    email_confirm: true,
    user_metadata: { nombre: opts.nombre },
    app_metadata: { rol: opts.rol, org_id: opts.orgId },
  });
  if (error || !data.user) {
    if (/already|registered|exists/i.test(error?.message ?? "")) {
      return { ok: false, error: "Ya existe una cuenta con ese email. Ingresá con tu contraseña desde la página de inicio." };
    }
    if (/password/i.test(error?.message ?? "")) {
      return { ok: false, error: "La contraseña no cumple los requisitos. Usá al menos 10 caracteres." };
    }
    return { ok: false, error: "No pudimos crear tu cuenta. Probá de nuevo en unos minutos." };
  }
  const { error: upErr } = await admin
    .from("profiles")
    .update({ nombre: opts.nombre, rol: opts.rol, org_id: opts.orgId, encargado_id: null, activo: true })
    .eq("id", data.user.id);
  if (upErr) {
    await admin.auth.admin.deleteUser(data.user.id);
    return { ok: false, error: "No pudimos terminar el registro. Probá de nuevo." };
  }
  return { ok: true, id: data.user.id };
}
