"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentProfile } from "@/lib/auth";
import { friendlyError, type ActionResult } from "@/lib/errors";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

// Toda acción de esta página exige ser jefe activo. RLS y los triggers lo
// vuelven a verificar en la base; el cliente admin solo se usa para Auth.
async function requireJefe() {
  const me = await getCurrentProfile();
  if (!me || !me.activo || me.rol !== "jefe") throw new Error("Solo el jefe puede gestionar personas.");
  return me;
}

function tempPassword() {
  // 12 caracteres legibles (sin 0/O/1/l) para dictarla o copiarla fácil.
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(12);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

const rolSchema = z.enum(["jefe", "encargado", "empleado"]);

const createSchema = z.object({
  nombre: z.string().trim().min(2, "Escribí nombre y apellido.").max(120),
  email: z.email("Ese email no es válido.").trim().toLowerCase(),
  rol: rolSchema,
  encargado_id: z.uuid().nullable().optional(),
});

export async function createPersona(
  input: z.input<typeof createSchema>,
): Promise<ActionResult<{ password: string }>> {
  let me;
  try {
    me = await requireJefe();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (!me.org_id) return { ok: false, error: "Tu usuario no pertenece a una empresa." };
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos." };
  const { nombre, email, rol } = parsed.data;
  const encargado_id = rol === "empleado" ? (parsed.data.encargado_id ?? null) : null;

  const admin = createAdminClient();
  const password = tempPassword();
  // Siempre una cuenta NUEVA: nunca se promueve una cuenta existente encontrada por email.
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { nombre },
    app_metadata: { rol, org_id: me.org_id },
  });
  if (error || !data.user) {
    if (/already|registered|exists/i.test(error?.message ?? "")) {
      return { ok: false, error: "Ya hay una cuenta con ese email. Si es alguien dado de baja, reactivalo desde la lista." };
    }
    return { ok: false, error: "No pudimos crear la cuenta. Probá de nuevo en unos segundos." };
  }

  // El trigger crea el perfil inactivo; acá se fija rol, equipo y se activa.
  const { error: upErr } = await admin
    .from("profiles")
    .update({ nombre, rol, encargado_id, activo: true, org_id: me.org_id })
    .eq("id", data.user.id);
  if (upErr) {
    await admin.auth.admin.deleteUser(data.user.id); // no dejar cuentas a medias
    return { ok: false, error: friendlyError(upErr, "No pudimos terminar el alta. No se creó la cuenta.") };
  }

  revalidatePath("/personas");
  return { ok: true, data: { password }, message: `Agregaste a ${nombre}.` };
}

const updateSchema = z.object({
  id: z.uuid(),
  rol: rolSchema,
  encargado_id: z.uuid().nullable().optional(),
});

export async function updatePersona(input: z.input<typeof updateSchema>): Promise<ActionResult> {
  let me;
  try {
    me = await requireJefe();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const parsed = updateSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Datos inválidos." };
  const { id, rol } = parsed.data;
  if (id === me.id && rol !== "jefe") return { ok: false, error: "No podés cambiarte tu propio rol." };
  const encargado_id = rol === "empleado" ? (parsed.data.encargado_id ?? null) : null;

  // Con la sesión del jefe: RLS + triggers validan rol, equipo y permisos.
  const supabase = await createClient();
  const { data: row, error } = await supabase
    .from("profiles")
    .update({ rol, encargado_id })
    .eq("id", id)
    .select("id")
    .maybeSingle();
  if (error) return { ok: false, error: friendlyError(error) };
  if (!row) return { ok: false, error: "No encontramos a esa persona." };

  // Mantener app_metadata.rol alineado (lo usan el seed y futuras verificaciones).
  await createAdminClient().auth.admin.updateUserById(id, { app_metadata: { rol, org_id: me.org_id } });

  revalidatePath("/personas");
  return { ok: true, message: "Guardaste los cambios." };
}

export async function setActivo(id: string, activo: boolean): Promise<ActionResult> {
  let me;
  try {
    me = await requireJefe();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Persona inválida." };
  if (id === me.id) return { ok: false, error: "No podés darte de baja a vos mismo." };

  const supabase = await createClient();
  const { data: row, error } = await supabase.from("profiles").update({ activo }).eq("id", id).select("nombre").maybeSingle();
  if (error) return { ok: false, error: friendlyError(error) };
  if (!row) return { ok: false, error: "No encontramos a esa persona." };

  // Dar de baja también corta sus sesiones abiertas (ban en Auth). Nunca se borra.
  await createAdminClient().auth.admin.updateUserById(id, { ban_duration: activo ? "none" : "876000h" });

  revalidatePath("/personas");
  return {
    ok: true,
    message: activo ? `${row.nombre} puede volver a entrar.` : `Diste de baja a ${row.nombre}. Su historial se conserva.`,
  };
}

export async function resetPassword(id: string): Promise<ActionResult<{ password: string }>> {
  try {
    await requireJefe();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "Persona inválida." };
  // Con la sesión del jefe: RLS solo devuelve personas de su empresa.
  const { data: target } = await (await createClient()).from("profiles").select("id").eq("id", id).maybeSingle();
  if (!target) return { ok: false, error: "No encontramos a esa persona." };
  const password = tempPassword();
  const { error } = await createAdminClient().auth.admin.updateUserById(id, { password });
  if (error) return { ok: false, error: "No pudimos cambiar la contraseña. Probá de nuevo." };
  return { ok: true, data: { password }, message: "Generaste una contraseña nueva." };
}

// ---------------------------------------------------------------------------
// Código de ingreso (solo jefe; las funciones SQL también lo verifican)
// ---------------------------------------------------------------------------
export async function regenerarCodigo(): Promise<ActionResult<{ codigo: string }>> {
  try {
    await requireJefe();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("regenerar_codigo_union");
  if (error || !data) return { ok: false, error: friendlyError(error, "No pudimos generar el código. Probá de nuevo.") };
  return { ok: true, data: { codigo: data } };
}

export async function setIngresoConCodigo(activa: boolean): Promise<ActionResult> {
  try {
    await requireJefe();
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_union_activa", { p_activa: activa });
  if (error) return { ok: false, error: friendlyError(error) };
  return { ok: true };
}
