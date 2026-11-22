import "server-only";
import { headers } from "next/headers";
import { emailHabilitado } from "@/lib/email";
import { createAdminClient } from "@/lib/supabase/admin";

type Tipo = "crear_empresa" | "unirse" | "recuperar";

/** Intentos por IP por hora. Frena la creación masiva de empresas y probar códigos al azar. */
const LIMITES: Record<Tipo, number> = { crear_empresa: 5, unirse: 15, recuperar: 5 };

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

type Resultado =
  | { ok: true; id: string; requiereConfirmacion: false }
  | { ok: true; id: string; requiereConfirmacion: true; tokenHash: string; tipo: string }
  | { ok: false; error: string };

function errorDeAlta(message: string | undefined): string {
  if (/already|registered|exists/i.test(message ?? "")) {
    return "Ya existe una cuenta con ese email. Ingresá con tu contraseña desde la página de inicio.";
  }
  if (/password/i.test(message ?? "")) return "La contraseña no cumple los requisitos. Usá al menos 10 caracteres.";
  return "No pudimos crear tu cuenta. Probá de nuevo en unos minutos.";
}

/**
 * Crea una cuenta NUEVA (nunca reutiliza una existente) y la deja activa en la empresa.
 * Con el correo habilitado (Resend), la cuenta nace SIN confirmar y se devuelve el
 * token para armar el link de confirmación; hasta confirmarlo no puede ingresar.
 * Si algo falla a mitad de camino, borra la cuenta para no dejar datos a medias.
 */
export async function crearCuenta(opts: {
  nombre: string;
  email: string;
  password: string;
  rol: "jefe" | "empleado";
  orgId: string;
  /** Estación del empleado (el jefe/dueño no tiene estación). */
  stationId: string | null;
}): Promise<Resultado> {
  const admin = createAdminClient();
  let userId: string;
  let confirmacion: { tokenHash: string; tipo: string } | null = null;

  if (emailHabilitado()) {
    const { data, error } = await admin.auth.admin.generateLink({
      type: "signup",
      email: opts.email,
      password: opts.password,
      options: { data: { nombre: opts.nombre } },
    });
    if (error || !data.user) return { ok: false, error: errorDeAlta(error?.message) };
    userId = data.user.id;
    confirmacion = { tokenHash: data.properties.hashed_token, tipo: data.properties.verification_type };
    await admin.auth.admin.updateUserById(userId, { app_metadata: { rol: opts.rol, org_id: opts.orgId } });
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email: opts.email,
      password: opts.password,
      email_confirm: true,
      user_metadata: { nombre: opts.nombre },
      app_metadata: { rol: opts.rol, org_id: opts.orgId },
    });
    if (error || !data.user) return { ok: false, error: errorDeAlta(error?.message) };
    userId = data.user.id;
  }

  const { error: upErr } = await admin
    .from("profiles")
    .update({
      nombre: opts.nombre,
      rol: opts.rol,
      org_id: opts.orgId,
      station_id: opts.rol === "jefe" ? null : opts.stationId,
      encargado_id: null,
      activo: true,
    })
    .eq("id", userId);
  if (upErr) {
    await admin.auth.admin.deleteUser(userId);
    return { ok: false, error: "No pudimos terminar el registro. Probá de nuevo." };
  }
  return confirmacion
    ? { ok: true, id: userId, requiereConfirmacion: true, ...confirmacion }
    : { ok: true, id: userId, requiereConfirmacion: false };
}

/** Borra una cuenta recién creada (si no se pudo mandar el email de confirmación). */
export async function borrarCuenta(id: string) {
  await createAdminClient().auth.admin.deleteUser(id);
}
