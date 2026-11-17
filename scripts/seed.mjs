// Seed de datos de prueba — SOLO para proyectos de Supabase de desarrollo.
//
// Uso:
//   npm run seed                      crea los usuarios demo que falten
//   npm run seed -- --reset-passwords además cambia la contraseña de los demo existentes
//
// Seguridad:
//   - Exige SEED_ALLOW=1 en .env.local (confirmás que el proyecto NO tiene datos reales).
//   - La contraseña sale de SEED_PASSWORD o se genera al azar y se muestra una sola vez.
//   - Nunca promueve una cuenta que no haya creado el propio seed (verifica app_metadata.rol).
//   - No reactiva usuarios que el jefe haya desactivado.
import { randomBytes, randomUUID } from "node:crypto";
import { deflateSync } from "node:zlib";
import { createClient } from "@supabase/supabase-js";
import ws from "ws";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) {
  console.error("✘ Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en .env.local");
  process.exit(1);
}
if (process.env.SEED_ALLOW !== "1") {
  console.error(
    "✘ El seed crea cuentas demo (incluido un jefe). Solo se corre contra proyectos de desarrollo.\n" +
      "  Si este proyecto no tiene datos reales, agregá SEED_ALLOW=1 a .env.local y volvé a correrlo.",
  );
  process.exit(1);
}

const RESET_PASSWORDS = process.argv.includes("--reset-passwords");
const fromEnv = process.env.SEED_PASSWORD?.trim();
if (fromEnv && fromEnv.length < 10) {
  console.error("✘ SEED_PASSWORD debe tener al menos 10 caracteres");
  process.exit(1);
}
const PASSWORD = fromEnv || `Demo-${randomBytes(9).toString("base64url")}`;

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
  realtime: { transport: ws },
});

const JEFE = { email: "jefe@demo.com", nombre: "Laura Fernández", rol: "jefe" };
const ENCARGADOS = [
  { email: "encargado1@demo.com", nombre: "Martín Gómez", rol: "encargado" },
  { email: "encargado2@demo.com", nombre: "Sofía Romero", rol: "encargado" },
];
const EMPLEADOS = [
  { email: "empleado1@demo.com", nombre: "Juan Pérez", equipo: 0 },
  { email: "empleado2@demo.com", nombre: "Lucía Díaz", equipo: 0 },
  { email: "empleado3@demo.com", nombre: "Diego Sosa", equipo: 0 },
  { email: "empleado4@demo.com", nombre: "Camila Torres", equipo: 1 },
  { email: "empleado5@demo.com", nombre: "Nicolás Ruiz", equipo: 1 },
  { email: "empleado6@demo.com", nombre: "Valentina Acosta", equipo: 1 },
];

let created = 0;
let ORG_ID = null;

async function ensureDemoOrg() {
  const { data, error } = await supabase.from("organizations").select("id").eq("slug", "demo").maybeSingle();
  if (error) throw new Error(`No se pudo leer organizations (${error.message}). ¿Corriste la migración 0005?`);
  if (data) return data.id;
  const { data: org, error: insErr } = await supabase
    .from("organizations")
    .insert({ nombre: "Demo", slug: "demo" })
    .select("id")
    .single();
  if (insErr) throw insErr;
  return org.id;
}
let passwordsChanged = 0;

async function findProfileByEmail(email) {
  const { data, error } = await supabase.from("profiles").select("id").eq("email", email).maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

// Una cuenta existente solo se reutiliza si la creó el flujo de administración
// con el rol esperado. app_metadata solo lo puede escribir service_role, así que
// una cuenta autoregistrada por un tercero nunca pasa este control.
async function assertSeedOwned(id, user) {
  const { data, error } = await supabase.auth.admin.getUserById(id);
  if (error) throw new Error(`${user.email}: no se pudo leer la cuenta (${error.message})`);
  const rol = data.user?.app_metadata?.rol;
  if (rol !== user.rol) {
    throw new Error(
      `${user.email} ya existe pero NO fue creada por el seed (app_metadata.rol = ${rol ?? "vacío"}). ` +
        "No se la promueve. Revisala en Authentication → Users.",
    );
  }
}

async function ensureUser(user) {
  const existing = await findProfileByEmail(user.email);

  if (existing) {
    await assertSeedOwned(existing, user);
    if (RESET_PASSWORDS) {
      const { error } = await supabase.auth.admin.updateUserById(existing, { password: PASSWORD });
      if (error) throw new Error(`${user.email}: no se pudo cambiar la contraseña (${error.message})`);
      passwordsChanged++;
      console.log(`  ↻ ${user.email} (${user.rol}) · contraseña nueva`);
    } else {
      console.log(`  · ${user.email} ya existía (${user.rol})`);
    }
    return existing;
  }

  const { data, error } = await supabase.auth.admin.createUser({
    email: user.email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { nombre: user.nombre },
    app_metadata: { rol: user.rol, org_id: ORG_ID },
  });
  if (error) throw new Error(`${user.email}: ${error.message}`);

  // El trigger crea el perfil inactivo y como empleado (GoTrue guarda app_metadata
  // después del insert). El rol, el equipo y la activación se fijan acá.
  const { error: upErr } = await supabase
    .from("profiles")
    .update({ nombre: user.nombre, rol: user.rol, encargado_id: user.encargado_id ?? null, activo: true, org_id: ORG_ID })
    .eq("id", data.user.id);
  if (upErr) throw new Error(`${user.email}: no se pudo configurar el perfil (${upErr.message})`);

  created++;
  console.log(`  ✔ ${user.email} (${user.rol})`);
  return data.user.id;
}

async function seedUsers() {
  ORG_ID = await ensureDemoOrg();
  console.log("Empresa: Demo\nUsuarios:");
  const jefeId = await ensureUser(JEFE);
  const encargadoIds = [];
  for (const e of ENCARGADOS) encargadoIds.push(await ensureUser(e));
  const empleadoIds = [];
  for (const e of EMPLEADOS) {
    empleadoIds.push(await ensureUser({ ...e, rol: "empleado", encargado_id: encargadoIds[e.equipo] }));
  }
  return { jefeId, encargadoIds, empleadoIds };
}

// ---------------------------------------------------------------------------
// Tareas de prueba: 15 en distintos estados. Solo se crean si no hay ninguna.
// ---------------------------------------------------------------------------

// PNG liso generado en memoria, para que las entregas tengan "fotos".
function solidPng(w, h, [r, g, b]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x++) row.set([r, g, b], 1 + x * 3);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const H = 3_600_000;
const D = 24 * H;
const at = (ms) => new Date(Date.now() + ms).toISOString();

// e = índice de empleado (0-2 equipo de Martín, 3-5 equipo de Sofía)
const TASKS = [
  { t: "Cambiar disyuntor del tablero 3", d: "Reemplazar el disyuntor diferencial del tablero 3 del sector envasado. Sacar foto del tablero abierto, del disyuntor nuevo y del tablero cerrado con precinto.", p: "alta", e: 0, f: 8 * H, u: "Planta Norte · envasado", s: "rechazada", motivo: "Falta la foto del tablero cerrado con el precinto." },
  { t: "Revisar pérdida en cámara de frío", d: "Hay agua en el piso frente a la cámara 2. Encontrar el origen y dejar el sector seco y señalizado.", p: "urgente", e: 0, f: -20 * H, u: "Depósito 2", s: "en_progreso" },
  { t: "Limpieza de filtros de aire", d: "Limpiar los filtros de los 4 equipos split del primer piso. Foto de cada filtro antes y después.", p: "media", e: 1, f: 3 * D, u: "Oficinas, 1er piso", s: "pendiente" },
  { t: "Pintar demarcación de pasillos", d: "Repintar las líneas amarillas del pasillo central.", p: "media", e: 1, f: 1 * D, u: "Depósito 1", s: "en_revision" },
  { t: "Inventario de matafuegos", d: "Relevar el vencimiento de carga de todos los matafuegos del sector. Foto de cada tarjeta.", p: "baja", e: 2, f: 4 * D, u: "Planta Norte", s: "pendiente" },
  { t: "Reponer señalética de salida", d: "Colocar los carteles de salida de emergencia que faltan en el primer piso.", p: "alta", e: 2, f: -2 * D, u: "Oficinas", s: "aprobada" },
  { t: "Ajustar puerta del portón 2", d: "El portón roza contra el piso al cerrar. Ajustar las guías.", p: "media", e: 2, f: 2 * D, u: "Playa de carga", s: "en_revision" },
  { t: "Cambio de luminarias nave 2", d: "Reemplazar los 6 tubos quemados por LED. Foto de la nave encendida.", p: "alta", e: 3, f: -3 * D, u: "Nave 2", s: "pendiente" },
  { t: "Limpieza de canaletas", d: "Destapar las canaletas del techo del galpón antes de las lluvias.", p: "media", e: 3, f: 2 * D, u: "Galpón principal", s: "en_progreso" },
  { t: "Control de botiquines", d: "Revisar y completar los 3 botiquines. Foto del contenido de cada uno.", p: "baja", e: 4, f: 5 * D, u: "Todos los sectores", s: "pendiente" },
  { t: "Reparar canilla del vestuario", d: "La canilla del lavatorio 2 gotea. Cambiar el cuerito o la canilla.", p: "media", e: 4, f: -1 * D, u: "Vestuario", s: "aprobada" },
  { t: "Ordenar depósito de herramientas", d: "Ordenar el panel de herramientas y etiquetar los estantes.", p: "baja", e: 4, f: 6 * D, u: "Depósito de herramientas", s: "en_revision" },
  { t: "Mantenimiento autoelevador", d: "Revisar niveles de aceite y presión de cubiertas del autoelevador 1.", p: "alta", e: 5, f: 1 * D, u: "Playa de carga", s: "rechazada", motivo: "No se ve el nivel de aceite en las fotos. Sacala con el motor detenido." },
  { t: "Cortar el pasto del ingreso", d: "Corte de pasto y bordes del ingreso principal.", p: "baja", e: 5, f: -4 * D, u: "Ingreso principal", s: "aprobada" },
  { t: "Revisar cámaras de seguridad", d: "Verificar que las 8 cámaras graben. Foto del monitor con las 8 imágenes.", p: "urgente", e: 5, f: 10 * H, u: "Sala de monitoreo", s: "pendiente" },
];

async function uploadPhotos(taskId, empleadoId, count, color) {
  const paths = [];
  for (let i = 0; i < count; i++) {
    const path = `${taskId}/${empleadoId}/${randomUUID()}.png`;
    const shade = color.map((c) => Math.max(0, c - i * 25));
    const { error } = await supabase.storage
      .from("evidencias")
      .upload(path, solidPng(320, 240, shade), { contentType: "image/png" });
    if (error) throw new Error(`No se pudo subir una foto de prueba (${error.message}). ¿Corriste la migración 0003?`);
    paths.push(path);
  }
  return paths;
}

async function addSubmission(taskId, empleadoId, comentario, nFotos, color) {
  const { data: sub, error } = await supabase
    .from("task_submissions")
    .insert({ task_id: taskId, empleado_id: empleadoId, comentario })
    .select("id")
    .single();
  if (error) throw error;
  const paths = await uploadPhotos(taskId, empleadoId, nFotos, color);
  const { error: phErr } = await supabase
    .from("submission_photos")
    .insert(paths.map((storage_path) => ({ submission_id: sub.id, storage_path })));
  if (phErr) throw phErr;
  return sub.id;
}

async function seedTasks({ jefeId, encargadoIds, empleadoIds }) {
  const { count, error } = await supabase
    .from("tasks")
    .select("id", { count: "exact", head: true })
    .eq("org_id", ORG_ID);
  if (error) throw error;
  if (count > 0) {
    console.log(`\nTareas: ya hay ${count}, no se crean tareas de prueba.`);
    return;
  }
  const { error: bucketErr } = await supabase.storage.getBucket("evidencias");
  if (bucketErr) {
    console.log(
      "\nTareas: se saltean porque falta el bucket de fotos.\n" +
        "  Corré supabase/migrations/0003_entregas_y_revision.sql en el SQL Editor y volvé a correr `npm run seed`.",
    );
    return;
  }
  console.log("\nTareas:");
  for (const [i, x] of TASKS.entries()) {
    const empleado = empleadoIds[x.e];
    const encargado = encargadoIds[x.e < 3 ? 0 : 1];
    const creador = i % 5 === 0 ? jefeId : encargado;
    // Con service_role el trigger permite crear la tarea directamente en su estado.
    const { data: task, error: tErr } = await supabase
      .from("tasks")
      .insert({
        titulo: x.t,
        descripcion: x.d,
        prioridad: x.p,
        fecha_limite: at(x.f),
        ubicacion: x.u,
        estado: x.s,
        creado_por: creador,
        asignado_a: empleado,
        org_id: ORG_ID,
      })
      .select("id")
      .single();
    if (tErr) throw tErr;

    try {
    if (x.s === "en_revision") {
      await addSubmission(task.id, empleado, "Terminé el trabajo. Dejo las fotos de cómo quedó.", 2, [70, 110, 160]);
    }
    if (x.s === "aprobada") {
      const sub = await addSubmission(task.id, empleado, "Listo, quedó hecho y probado.", 2, [60, 130, 90]);
      await supabase.from("task_reviews").insert({ submission_id: sub, revisor_id: encargado, resultado: "aprobada" });
    }
    if (x.s === "rechazada") {
      const sub = await addSubmission(task.id, empleado, "Hecho. Adjunto las fotos del trabajo.", 1, [150, 90, 70]);
      await supabase
        .from("task_reviews")
        .insert({ submission_id: sub, revisor_id: encargado, resultado: "rechazada", motivo: x.motivo });
    }
    } catch (err) {
      await supabase.from("tasks").delete().eq("id", task.id); // limpieza: borra la tarea y su entrega
      throw err;
    }
    console.log(`  ✔ ${x.t} (${x.s})`);
  }
}

try {
  const ids = await seedUsers();
  // Se muestra YA: si algo falla después, la contraseña no se pierde.
  if (created + passwordsChanged > 0) {
    console.log(`\n>> Contraseña de las cuentas nuevas o reseteadas: ${PASSWORD}`);
    if (!fromEnv) console.log("   (Se generó al azar y no se guarda en ningún lado: anotala ahora.)");
  } else {
    console.log("\nUsuarios sin cambios (usá --reset-passwords para cambiar las contraseñas).");
  }
  await seedTasks(ids);
  console.log("\nListo.");
} catch (err) {
  console.error("✘ Error en el seed:", err.message ?? err);
  process.exit(1);
}
