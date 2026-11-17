"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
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

  const cuenta = await crearCuenta({ nombre, email, password, rol: "jefe", orgId: org.id });
  if (!cuenta.ok) {
    await admin.from("organizations").delete().eq("id", org.id); // no dejar empresas sin dueño
    return { error: cuenta.error, values };
  }

  if (cuenta.requiereConfirmacion) {
    const enviado = await confirmarPorEmail(cuenta, { email, nombre, empresa, next: "/personas?bienvenida=1" });
    if (!enviado) {
      await borrarCuenta(cuenta.id);
      await admin.from("organizations").delete().eq("id", org.id);
      return { error: "No pudimos mandarte el email de confirmación. Revisá la dirección y probá de nuevo.", values };
    }
    return { enviado: email };
  }

  await iniciarSesion(email, password);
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
  const { data: org } = await admin
    .from("organizations")
    .select("id, nombre, activo, union_activa")
    .eq("codigo_union", codigo)
    .maybeSingle();
  // Mismo mensaje si el código no existe o está apagado: no revela qué códigos son válidos.
  if (!org || !org.activo || !org.union_activa) {
    return {
      error: "Ese código no es válido o ya no está habilitado. Pedile el código actual a tu jefe.",
      fields: { codigo: "Código no válido." },
      values,
    };
  }

  const cuenta = await crearCuenta({ nombre, email, password, rol: "empleado", orgId: org.id });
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
