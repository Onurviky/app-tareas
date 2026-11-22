"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { STATION_COOKIE } from "@/lib/estacion";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { enviarConfirmacion, siteUrl } from "@/lib/email";
import { borrarCuenta, crearCuenta, normalizarCodigo, permitirIntento, slugDesdeNombre } from "@/lib/registro";

export type RegistroState = {
  error?: string;
  /** Email al que se mandó el link de confirmación (correo habilitado). */
  enviado?: string;
  fields?: Partial<Record<"empresa" | "nombre" | "email" | "password" | "codigo", string>>;
  values?: Record<string, string>;
};

const persona = {
  nombre: z.string().trim().min(2, "Escribí tu nombre y apellido.").max(120),
  email: z.email("Ese email no es válido.").trim().toLowerCase(),
  password: z.string().min(10, "Usá al menos 10 caracteres.").max(72, "Máximo 72 caracteres."),
};

function fieldErrors(err: z.ZodError) {
  const out: RegistroState["fields"] = {};
  for (const i of err.issues) {
    const k = i.path[0] as keyof NonNullable<RegistroState["fields"]>;
    if (k && !out[k]) out[k] = i.message;
  }
  return out;
}

function valores(fd: FormData, keys: string[]) {
  return Object.fromEntries(keys.map((k) => [k, String(fd.get(k) ?? "")]));
}

/** Manda el link de confirmación. Devuelve false si el envío falló. */
async function confirmarPorEmail(
  cuenta: { tokenHash: string; tipo: string },
  datos: { email: string; nombre: string; empresa: string; next: string },
) {
  const link =
    `${await siteUrl()}/auth/confirmar?token_hash=${encodeURIComponent(cuenta.tokenHash)}` +
    `&type=${encodeURIComponent(cuenta.tipo)}&next=${encodeURIComponent(datos.next)}`;
  try {
    await enviarConfirmacion(datos.email, datos.nombre, link, datos.empresa);
    return true;
  } catch {
    return false;
  }
}

async function iniciarSesion(email: string, password: string) {
  const supabase = await createClient();
  await supabase.auth.signInWithPassword({ email, password });
}

// ---------------------------------------------------------------------------
// Crear empresa: el dueño queda como jefe y recibe el código para su equipo.
// ---------------------------------------------------------------------------
const crearSchema = z.object({ empresa: z.string().trim().min(2, "Escribí el nombre de la empresa.").max(120), ...persona });

export async function crearEmpresa(_prev: RegistroState, fd: FormData): Promise<RegistroState> {
  const values = valores(fd, ["empresa", "nombre", "email"]);
  const parsed = crearSchema.safeParse({
    empresa: fd.get("empresa"),
    nombre: fd.get("nombre"),
    email: fd.get("email"),
    password: fd.get("password"),
  });
  if (!parsed.success) return { error: "Revisá los campos marcados.", fields: fieldErrors(parsed.error), values };

  if (!(await permitirIntento("crear_empresa"))) {
    return { error: "Hubo demasiados registros desde esta conexión. Esperá una hora y probá de nuevo.", values };
  }

  const { empresa, nombre, email, password } = parsed.data;
  const admin = createAdminClient();
  const { data: org, error } = await admin
    .from("organizations")
    .insert({ nombre: empresa, slug: slugDesdeNombre(empresa) })
    .select("id")
    .single();
  if (error || !org) return { error: "No pudimos crear la empresa. Probá de nuevo en unos minutos.", values };

  // Deshace todo el alta (no dejar cuentas ni empresas sin dueño).
  const deshacer = async (userId?: string) => {
    if (userId) await borrarCuenta(userId);
    const { data: comps } = await admin.from("companies").select("id").eq("org_id", org.id);
    const ids = (comps ?? []).map((c) => c.id);
    if (ids.length) {
      await admin.from("stations").delete().in("company_id", ids);
      await admin.from("companies").delete().in("id", ids);
    }
    await admin.from("organizations").delete().eq("id", org.id);
  };

  const cuenta = await crearCuenta({ nombre, email, password, rol: "jefe", orgId: org.id, stationId: null });
  if (!cuenta.ok) {
    await deshacer();
    return { error: cuenta.error, values };
  }

  // Primera empresa (el dueño es quien se registra) con su "Estación principal".
  const { data: company } = await admin
    .from("companies")
    .insert({ org_id: org.id, owner_id: cuenta.id, nombre: empresa })
    .select("id")
    .single();
  const { data: station } = company
    ? await admin.from("stations").insert({ company_id: company.id, nombre: "Estación principal" }).select("id").single()
    : { data: null };
  if (!company || !station) {
    await deshacer(cuenta.id);
    return { error: "No pudimos crear la empresa. Probá de nuevo en unos minutos.", values };
  }

  if (cuenta.requiereConfirmacion) {
    const enviado = await confirmarPorEmail(cuenta, { email, nombre, empresa, next: "/empresas" });
    if (!enviado) {
      await deshacer(cuenta.id);
      return { error: "No pudimos mandarte el email de confirmación. Revisá la dirección y probá de nuevo.", values };
    }
    return { enviado: email };
  }

  await iniciarSesion(email, password);
  // Entra directo a su estación para compartir el código con el equipo.
  (await cookies()).set(STATION_COOKIE, station.id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  redirect("/personas?bienvenida=1");
}

// ---------------------------------------------------------------------------
// Sumarse con código: entra como empleado, sin equipo hasta que el jefe lo asigne.
// ---------------------------------------------------------------------------
const unirseSchema = z.object({
  codigo: z
    .string()
    .transform(normalizarCodigo)
    .refine((c) => /^[A-HJKMNP-Z2-9]{8}$/.test(c), "El código tiene 8 letras y números (te lo pasa tu jefe)."),
  ...persona,
});

export async function unirseConCodigo(_prev: RegistroState, fd: FormData): Promise<RegistroState> {
  const values = valores(fd, ["codigo", "nombre", "email"]);
  const parsed = unirseSchema.safeParse({
    codigo: fd.get("codigo") ?? "",
    nombre: fd.get("nombre"),
    email: fd.get("email"),
    password: fd.get("password"),
  });
  if (!parsed.success) return { error: "Revisá los campos marcados.", fields: fieldErrors(parsed.error), values };

  if (!(await permitirIntento("unirse"))) {
    return { error: "Hubo demasiados intentos desde esta conexión. Esperá una hora y probá de nuevo.", values };
  }

  const { codigo, nombre, email, password } = parsed.data;
  const admin = createAdminClient();
  // El código es de una estación: la persona entra directo ahí.
  const { data: found } = await admin
    .from("stations")
    .select("id, nombre, union_activa, company:companies(nombre, org_id, organization:organizations(activo))")
    .eq("codigo_union", codigo)
    .maybeSingle();
  const st = found as unknown as {
    id: string;
    nombre: string;
    union_activa: boolean;
    company: { nombre: string; org_id: string; organization: { activo: boolean } | null } | null;
  } | null;
  const org = st?.company ? { id: st.company.org_id, nombre: `${st.company.nombre} · ${st.nombre}` } : null;
  // Mismo mensaje si el código no existe o está apagado: no revela qué códigos son válidos.
  if (!st || !org || !st.union_activa || !st.company?.organization?.activo) {
    return {
      error: "Ese código no es válido o ya no está habilitado. Pedile el código actual a tu jefe.",
      fields: { codigo: "Código no válido." },
      values,
    };
  }

  const cuenta = await crearCuenta({ nombre, email, password, rol: "empleado", orgId: org.id, stationId: st.id });
  if (!cuenta.ok) return { error: cuenta.error, values };

  if (cuenta.requiereConfirmacion) {
    const enviado = await confirmarPorEmail(cuenta, { email, nombre, empresa: org.nombre, next: "/tareas?bienvenida=1" });
    if (!enviado) {
      await borrarCuenta(cuenta.id);
      return { error: "No pudimos mandarte el email de confirmación. Revisá la dirección y probá de nuevo.", values };
    }
    return { enviado: email };
  }

  await iniciarSesion(email, password);
  redirect("/tareas?bienvenida=1");
}
