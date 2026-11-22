// Utilidades compartidas por los scripts de administración (service_role).
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import ws from "ws";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const PRIVADO = join(ROOT, "privado"); // ignorado por git: credenciales y planillas reales

export function adminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    fail("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el archivo de entorno.");
  }
  console.log(`Proyecto Supabase: ${new URL(url).hostname}\n`);
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
    realtime: { transport: ws },
  });
}

export function fail(msg) {
  console.error(`✘ ${msg}`);
  process.exit(1);
}

/** Lee --clave valor de la línea de comandos. */
export function args() {
  const out = {};
  const a = process.argv.slice(2);
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith("--")) continue;
    const key = a[i].slice(2);
    const next = a[i + 1];
    out[key] = next && !next.startsWith("--") ? (i++, next) : true;
  }
  return out;
}

/** Contraseña temporal de 12 caracteres legibles (sin 0/O/1/l). */
export function tempPassword() {
  const alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(randomBytes(12), (b) => alphabet[b % alphabet.length]).join("");
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const ROLES = ["jefe", "encargado", "empleado"];

/**
 * Crea una cuenta NUEVA en la empresa indicada. Nunca reutiliza ni asciende
 * una cuenta existente encontrada por email.
 */
export async function createAccount(supabase, { nombre, email, rol, orgId, stationId = null, encargadoId = null }) {
  const password = tempPassword();
  const { data, error } = await supabase.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { nombre },
    app_metadata: { rol, org_id: orgId },
  });
  if (error || !data?.user) {
    if (/already|registered|exists/i.test(error?.message ?? "")) {
      return { ok: false, reason: "ya existe una cuenta con ese email" };
    }
    return { ok: false, reason: error?.message ?? "error desconocido" };
  }
  // El trigger crea el perfil inactivo y sin empresa; acá se completa y activa.
  const { error: upErr } = await supabase
    .from("profiles")
    .update({
      nombre,
      rol,
      org_id: orgId,
      station_id: rol === "jefe" ? null : stationId, // encargados y empleados pertenecen a una estación
      encargado_id: rol === "empleado" ? encargadoId : null,
      activo: true,
    })
    .eq("id", data.user.id);
  if (upErr) {
    await supabase.auth.admin.deleteUser(data.user.id); // no dejar cuentas a medias
    return { ok: false, reason: `no se pudo completar el perfil (${upErr.message})` };
  }
  return { ok: true, id: data.user.id, password };
}

/**
 * Estación de una organización para dar de alta gente: la que se llama
 * `nombre` (sin distinguir mayúsculas) o, si la cuenta tiene una sola, esa.
 */
export async function findStation(supabase, orgId, nombre) {
  const { data, error } = await supabase
    .from("stations")
    .select("id, nombre, company:companies!inner(nombre, org_id)")
    .eq("company.org_id", orgId);
  if (error) fail(`No se pudieron leer las estaciones (${error.message}). ¿Corriste la migración 0008?`);
  const all = (data ?? []).map((s) => ({ id: s.id, nombre: s.nombre, empresa: s.company.nombre }));
  const label = (s) => `"${s.empresa} › ${s.nombre}"`;
  if (nombre) {
    const q = nombre.trim().toLowerCase();
    const hits = all.filter((s) => s.nombre.toLowerCase() === q || `${s.empresa} › ${s.nombre}`.toLowerCase() === q);
    if (hits.length === 1) return hits[0];
    fail(
      hits.length
        ? `Hay varias estaciones "${nombre}". Usá "Empresa › Estación": ${hits.map(label).join(", ")}`
        : `No existe la estación "${nombre}". Disponibles: ${all.map(label).join(", ") || "ninguna"}`,
    );
  }
  if (all.length === 1) return all[0];
  fail(`La cuenta tiene ${all.length} estaciones. Indicá cuál con --estacion: ${all.map(label).join(", ")}`);
}

function csvCell(v) {
  const s = String(v ?? "");
  return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Guarda las credenciales en privado/ (nunca se suben a git). */
export function saveCredentials(slug, rows) {
  mkdirSync(PRIVADO, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const lines = [["nombre", "email", "rol", "contraseña_temporal"], ...rows.map((r) => [r.nombre, r.email, r.rol, r.password])];
  // BOM para que Excel abra bien los acentos
  const content = "﻿" + lines.map((l) => l.map(csvCell).join(",")).join("\n");
  // Nunca pisar un archivo existente: las contraseñas no se pueden recuperar.
  for (let n = 1; ; n++) {
    const file = join(PRIVADO, `credenciales-${slug}-${stamp}${n > 1 ? `-${n}` : ""}.csv`);
    try {
      writeFileSync(file, content, { encoding: "utf8", flag: "wx" });
      return file;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
}

/** Parser CSV simple (comillas, comas o punto y coma como separador). */
export function parseCsv(text) {
  const clean = text.replace(/^﻿/, "");
  const sep = (clean.split("\n")[0].match(/;/g)?.length ?? 0) > (clean.split("\n")[0].match(/,/g)?.length ?? 0) ? ";" : ",";
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && clean[i + 1] === "\n") i++;
      row.push(cell);
      cell = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  if (!rows.length) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((r, i) => ({ _linea: i + 2, ...Object.fromEntries(header.map((h, j) => [h, (r[j] ?? "").trim()])) }));
}
