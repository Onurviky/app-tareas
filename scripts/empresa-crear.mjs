// Da de alta una cuenta cliente (organización), su primera empresa con una
// "Estación principal" y su dueño (rol jefe).
//
// Uso:
//   npm run empresa:crear -- --nombre "Transportes Sur" --slug transportes-sur \
//                            --jefe-nombre "Ana López" --jefe-email ana@transportessur.com \
//                            [--estacion "Sucursal Centro"]
//
// Para producción, con el archivo de entorno de producción:
//   node --env-file=.env.produccion scripts/empresa-crear.mjs --nombre ... (mismos datos)
//
// El dueño después agrega más empresas y estaciones desde la app (Empresas).
// La contraseña temporal del dueño se guarda en privado/ (ignorado por git).
import { EMAIL_RE, adminClient, args, createAccount, fail, saveCredentials } from "./lib/admin.mjs";

const a = args();
const nombre = typeof a.nombre === "string" ? a.nombre.trim() : "";
const slug = typeof a.slug === "string" ? a.slug.trim().toLowerCase() : "";
const jefeNombre = typeof a["jefe-nombre"] === "string" ? a["jefe-nombre"].trim() : "";
const jefeEmail = typeof a["jefe-email"] === "string" ? a["jefe-email"].trim().toLowerCase() : "";
const estacion = typeof a.estacion === "string" && a.estacion.trim().length >= 2 ? a.estacion.trim() : "Estación principal";

if (nombre.length < 2) fail('Falta --nombre "Nombre de la empresa".');
if (!/^[a-z0-9][a-z0-9-]{1,48}$/.test(slug)) fail("Falta --slug (minúsculas, números y guiones; ej.: transportes-sur).");
if (jefeNombre.length < 2) fail('Falta --jefe-nombre "Nombre y apellido".');
if (!EMAIL_RE.test(jefeEmail)) fail("Falta --jefe-email válido.");

const supabase = adminClient();

const { data: existing } = await supabase.from("organizations").select("id").eq("slug", slug).maybeSingle();
if (existing) fail(`Ya existe una empresa con el slug "${slug}". Para agregar gente usá personas:importar.`);

const { data: org, error } = await supabase.from("organizations").insert({ nombre, slug }).select("id").single();
if (error) fail(`No se pudo crear la empresa: ${error.message}`);

async function deshacer() {
  const { data: comps } = await supabase.from("companies").select("id").eq("org_id", org.id);
  const ids = (comps ?? []).map((c) => c.id);
  if (ids.length) {
    await supabase.from("stations").delete().in("company_id", ids);
    await supabase.from("companies").delete().in("id", ids);
  }
  await supabase.from("organizations").delete().eq("id", org.id);
}

const jefe = await createAccount(supabase, { nombre: jefeNombre, email: jefeEmail, rol: "jefe", orgId: org.id });
if (!jefe.ok) {
  await deshacer(); // no dejar empresas sin dueño
  fail(`No se pudo crear al dueño (${jefe.reason}). Se deshizo el alta de la empresa.`);
}

const { data: company, error: cErr } = await supabase
  .from("companies")
  .insert({ org_id: org.id, owner_id: jefe.id, nombre })
  .select("id")
  .single();
const { error: sErr } = company
  ? await supabase.from("stations").insert({ company_id: company.id, nombre: estacion })
  : { error: cErr };
if (cErr || sErr) {
  await supabase.auth.admin.deleteUser(jefe.id);
  await deshacer();
  fail(`No se pudo crear la empresa o su estación (${(cErr ?? sErr).message}). Se deshizo todo.`);
}
console.log(`✔ Empresa creada: ${nombre} (${slug}) · estación "${estacion}"`);
console.log(`✔ Dueño creado: ${jefeNombre} <${jefeEmail}>`);

const file = saveCredentials(slug, [{ nombre: jefeNombre, email: jefeEmail, rol: "jefe", password: jefe.password }]);
console.log(`\nCredenciales guardadas en: ${file}`);
console.log("Pasáselas al dueño por un canal privado. Desde la app (Personas) puede dar de alta al resto,");
console.log("o importalos de una vez con: npm run personas:importar -- --empresa " + slug + " --archivo privado/<planilla>.csv");
