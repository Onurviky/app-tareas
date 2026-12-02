// Importa las personas de una empresa desde una planilla CSV (se exporta de Excel).
//
// Columnas: nombre, email, rol, encargado_email
//   - rol: jefe | encargado | empleado
//   - encargado_email: solo para empleados (opcional); el email de su encargado,
//     que tiene que estar en la misma planilla o ya existir en la empresa.
// Plantilla de ejemplo: scripts/plantilla-personas.csv
//
// Uso:
//   npm run personas:importar -- --empresa transportes-sur --archivo privado/personal.csv [--estacion "Sucursal Centro"]
//   (agregá --probar para revisar la planilla sin crear nada)
//
// Encargados y empleados quedan en la estación indicada con --estacion (nombre de la
// estación, o "Empresa › Estación" si se repite). Si la cuenta tiene una sola, no hace falta.
// Para varias estaciones, corré una planilla por estación.
//
// Producción: node --env-file=.env.produccion scripts/personas-importar.mjs --empresa ... --archivo ...
//
// - Cada persona recibe una contraseña temporal al azar.
// - Las credenciales se guardan en privado/ (ignorado por git), nunca en el repo.
// - Si un email ya existe, esa fila se saltea: nunca se modifica ni asciende una cuenta existente.
import { readFileSync } from "node:fs";
import { EMAIL_RE, ROLES, adminClient, args, createAccount, fail, findStation, parseCsv, saveCredentials } from "./lib/admin.mjs";

const a = args();
const slug = typeof a.empresa === "string" ? a.empresa.trim().toLowerCase() : "";
const archivo = typeof a.archivo === "string" ? a.archivo : "";
const probar = a.probar === true;
if (!slug) fail("Falta --empresa <slug>.");
if (!archivo) fail("Falta --archivo <ruta al CSV>.");

let filas;
try {
  filas = parseCsv(readFileSync(archivo, "utf8"));
} catch (e) {
  fail(`No se pudo leer ${archivo}: ${e.message}`);
}
if (!filas.length) fail("La planilla está vacía.");

// ---- Validación completa antes de crear nada
const errores = [];
const vistos = new Set();
for (const f of filas) {
  f.email = (f.email ?? "").toLowerCase();
  f.rol = (f.rol ?? "").toLowerCase();
  f.encargado_email = (f.encargado_email ?? "").toLowerCase();
  if ((f.nombre ?? "").length < 2) errores.push(`Línea ${f._linea}: falta el nombre.`);
  if (!EMAIL_RE.test(f.email)) errores.push(`Línea ${f._linea}: email inválido "${f.email}".`);
  if (!ROLES.includes(f.rol)) errores.push(`Línea ${f._linea}: rol "${f.rol}" (usá jefe, encargado o empleado).`);
  if (vistos.has(f.email)) errores.push(`Línea ${f._linea}: el email ${f.email} está repetido.`);
  vistos.add(f.email);
  if (f.rol !== "empleado" && f.encargado_email) errores.push(`Línea ${f._linea}: solo los empleados llevan encargado_email.`);
}
if (errores.length) fail("Revisá la planilla:\n  " + errores.join("\n  "));

const supabase = adminClient();
const { data: org } = await supabase.from("organizations").select("id, nombre, activo").eq("slug", slug).maybeSingle();
if (!org) fail(`No existe la empresa "${slug}". Creala primero con npm run empresa:crear.`);
if (!org.activo) fail(`La empresa "${org.nombre}" está suspendida.`);

const station = filas.some((f) => f.rol !== "jefe")
  ? await findStation(supabase, org.id, typeof a.estacion === "string" ? a.estacion : null)
  : null;

// Encargados ya existentes en la estación (para empleados que referencian a alguien de antes)
const { data: existentes } = station
  ? await supabase.from("profiles").select("id, email, rol, org_id").eq("org_id", org.id).eq("station_id", station.id)
  : { data: [] };
const encargadoPorEmail = new Map((existentes ?? []).filter((p) => p.rol === "encargado").map((p) => [p.email, p.id]));
const planillaEncargados = new Set(filas.filter((f) => f.rol === "encargado").map((f) => f.email));
for (const f of filas) {
  if (f.rol === "empleado" && f.encargado_email && !planillaEncargados.has(f.encargado_email) && !encargadoPorEmail.has(f.encargado_email)) {
    errores.push(`Línea ${f._linea}: el encargado ${f.encargado_email} no está en la planilla ni en la estación.`);
  }
}
if (errores.length) fail("Revisá la planilla:\n  " + errores.join("\n  "));

const resumen = ROLES.map((r) => `${filas.filter((f) => f.rol === r).length} ${r}s`).join(", ");
console.log(
  `Empresa: ${org.nombre}${station ? ` · estación ${station.empresa} › ${station.nombre}` : ""} · ${filas.length} personas (${resumen})`,
);
if (probar) {
  console.log("\n✔ La planilla está bien. No se creó nada (--probar).");
  process.exit(0);
}

// ---- Alta: jefes y encargados primero, después empleados (que referencian encargados)
const creadas = [];
const salteadas = [];
for (const rol of ["jefe", "encargado", "empleado"]) {
  for (const f of filas.filter((x) => x.rol === rol)) {
    const encargadoId = rol === "empleado" && f.encargado_email ? encargadoPorEmail.get(f.encargado_email) ?? null : null;
    const r = await createAccount(supabase, {
      nombre: f.nombre,
      email: f.email,
      rol,
      orgId: org.id,
      stationId: station?.id ?? null,
      encargadoId,
    });
    if (!r.ok) {
      salteadas.push(`${f.email}: ${r.reason}`);
      console.log(`  · ${f.email} — salteada (${r.reason})`);
      continue;
    }
    if (rol === "encargado") encargadoPorEmail.set(f.email, r.id);
    creadas.push({ nombre: f.nombre, email: f.email, rol, password: r.password });
    console.log(`  ✔ ${f.nombre} <${f.email}> (${rol})`);
  }
}

if (creadas.length) {
  const file = saveCredentials(slug, creadas);
  console.log(`\n${creadas.length} cuentas creadas. Credenciales en: ${file}`);
  console.log("Repartilas por un canal privado; cada persona puede pedir otra contraseña a su jefe desde Personas.");
}
if (salteadas.length) console.log(`\n${salteadas.length} filas salteadas (revisalas):\n  ` + salteadas.join("\n  "));
