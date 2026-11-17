// Da de alta una empresa cliente y su primer jefe.
//
// Uso:
//   npm run empresa:crear -- --nombre "Transportes Sur" --slug transportes-sur \
//                            --jefe-nombre "Ana López" --jefe-email ana@transportessur.com
//
// Para producción, con el archivo de entorno de producción:
//   node --env-file=.env.produccion scripts/empresa-crear.mjs --nombre ... (mismos datos)
//
// La contraseña temporal del jefe se guarda en privado/ (ignorado por git).
import { EMAIL_RE, adminClient, args, createAccount, fail, saveCredentials } from "./lib/admin.mjs";

const a = args();
const nombre = typeof a.nombre === "string" ? a.nombre.trim() : "";
const slug = typeof a.slug === "string" ? a.slug.trim().toLowerCase() : "";
const jefeNombre = typeof a["jefe-nombre"] === "string" ? a["jefe-nombre"].trim() : "";
const jefeEmail = typeof a["jefe-email"] === "string" ? a["jefe-email"].trim().toLowerCase() : "";

if (nombre.length < 2) fail('Falta --nombre "Nombre de la empresa".');
if (!/^[a-z0-9][a-z0-9-]{1,48}$/.test(slug)) fail("Falta --slug (minúsculas, números y guiones; ej.: transportes-sur).");
if (jefeNombre.length < 2) fail('Falta --jefe-nombre "Nombre y apellido".');
if (!EMAIL_RE.test(jefeEmail)) fail("Falta --jefe-email válido.");

const supabase = adminClient();

const { data: existing } = await supabase.from("organizations").select("id").eq("slug", slug).maybeSingle();
if (existing) fail(`Ya existe una empresa con el slug "${slug}". Para agregar gente usá personas:importar.`);

const { data: org, error } = await supabase.from("organizations").insert({ nombre, slug }).select("id").single();
if (error) fail(`No se pudo crear la empresa: ${error.message}`);
console.log(`✔ Empresa creada: ${nombre} (${slug})`);

const jefe = await createAccount(supabase, { nombre: jefeNombre, email: jefeEmail, rol: "jefe", orgId: org.id });
if (!jefe.ok) {
  await supabase.from("organizations").delete().eq("id", org.id); // no dejar empresas sin jefe
  fail(`No se pudo crear al jefe (${jefe.reason}). Se deshizo el alta de la empresa.`);
}
console.log(`✔ Jefe creado: ${jefeNombre} <${jefeEmail}>`);

const file = saveCredentials(slug, [{ nombre: jefeNombre, email: jefeEmail, rol: "jefe", password: jefe.password }]);
console.log(`\nCredenciales guardadas en: ${file}`);
console.log("Pasáselas al jefe por un canal privado. Desde la app (Personas) puede dar de alta al resto,");
console.log("o importalos de una vez con: npm run personas:importar -- --empresa " + slug + " --archivo privado/<planilla>.csv");
