// Seed de datos de prueba — SOLO para proyectos de Supabase de desarrollo.
//
// Crea: 1 dueño (jefe) con 2 empresas y 2 estaciones por empresa; en cada
// estación 1 encargado y 2 empleados, con tareas en distintos estados y
// tareas repetitivas de ejemplo (diarias, semanales, mensuales y cada X días).
//
// Uso:
//   npm run seed                      crea lo que falte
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

// ---------------------------------------------------------------------------
// Estructura demo
// ---------------------------------------------------------------------------
const JEFE = { email: "jefe@demo.com", nombre: "Laura Fernández", rol: "jefe" };

const EMPRESAS = [
  {
    nombre: "Logística Norte",
    telefono: "+54 11 4555-1000",
    direccion: "Av. Libertador 1200, CABA",
    estaciones: [
      { nombre: "Planta Norte", telefono: "+54 11 4555-1001", direccion: "Ruta 9 km 35, Garín" },
      { nombre: "Depósito Central", telefono: "+54 11 4555-1002", direccion: "Av. Mitre 450, Avellaneda" },
    ],
  },
  {
    nombre: "Servicios Sur",
    telefono: "+54 223 480-2000",
    direccion: "Colón 2100, Mar del Plata",
    estaciones: [
      { nombre: "Sucursal Mar del Plata", telefono: "+54 223 480-2001", direccion: "Independencia 900, Mar del Plata" },
      { nombre: "Base Costa", telefono: "+54 2255 45-2002", direccion: "Av. 3 y Paseo 120, Villa Gesell" },
    ],
  },
];

// Una entrada por estación, en el mismo orden que EMPRESAS[*].estaciones (0-3).
const PERSONAL = [
  {
    encargado: { email: "encargado1@demo.com", nombre: "Martín Gómez" },
    empleados: [
      { email: "empleado1@demo.com", nombre: "Juan Pérez" },
      { email: "empleado2@demo.com", nombre: "Lucía Díaz" },
    ],
  },
  {
    encargado: { email: "encargado2@demo.com", nombre: "Sofía Romero" },
    empleados: [
      { email: "empleado3@demo.com", nombre: "Diego Sosa" },
      { email: "empleado4@demo.com", nombre: "Camila Torres" },
    ],
  },
  {
    encargado: { email: "encargado3@demo.com", nombre: "Pablo Medina" },
    empleados: [
      { email: "empleado5@demo.com", nombre: "Nicolás Ruiz" },
      { email: "empleado6@demo.com", nombre: "Valentina Acosta" },
    ],
  },
  {
    encargado: { email: "encargado4@demo.com", nombre: "Carla Benítez" },
    empleados: [
      { email: "empleado7@demo.com", nombre: "Tomás Herrera" },
      { email: "empleado8@demo.com", nombre: "Julieta Castro" },
    ],
  },
];

let created = 0;
let passwordsChanged = 0;
let ORG_ID = null;

// ---------------------------------------------------------------------------
// Cuenta, empresas y estaciones
// ---------------------------------------------------------------------------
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

async function ensureCompany(e, ownerId) {
  const { data, error } = await supabase
    .from("companies")
    .select("id")
    .eq("org_id", ORG_ID)
    .eq("nombre", e.nombre)
    .maybeSingle();
  if (error) throw new Error(`No se pudo leer companies (${error.message}). ¿Corriste la migración 0008?`);
  if (data) return data.id;
  const { data: c, error: insErr } = await supabase
    .from("companies")
    .insert({ org_id: ORG_ID, owner_id: ownerId, nombre: e.nombre, telefono: e.telefono, direccion: e.direccion })
    .select("id")
    .single();
  if (insErr) throw insErr;
  return c.id;
}

async function ensureStation(companyId, s) {
  const { data, error } = await supabase
    .from("stations")
    .select("id")
    .eq("company_id", companyId)
    .eq("nombre", s.nombre)
    .maybeSingle();
  if (error) throw error;
  if (data) return data.id;
  const { data: st, error: insErr } = await supabase
    .from("stations")
    .insert({ company_id: companyId, nombre: s.nombre, telefono: s.telefono, direccion: s.direccion })
    .select("id")
    .single();
  if (insErr) throw insErr;
  return st.id;
}

/**
 * La migración 0008 crea una empresa "Demo" con una "Estación principal" para
 * los datos que ya existían. Si quedó vacía después del seed, se borra.
 */
async function removeEmptyMigratedCompany(keepIds) {
  const { data: comps } = await supabase.from("companies").select("id, nombre, stations(id)").eq("org_id", ORG_ID);
  for (const c of comps ?? []) {
    if (keepIds.includes(c.id)) continue;
    const stationIds = c.stations.map((s) => s.id);
    if (stationIds.length) {
      const [{ count: people }, { count: tasks }] = await Promise.all([
        supabase.from("profiles").select("id", { count: "exact", head: true }).in("station_id", stationIds),
        supabase.from("tasks").select("id", { count: "exact", head: true }).in("station_id", stationIds),
      ]);
      if ((people ?? 0) > 0 || (tasks ?? 0) > 0) continue;
      await supabase.from("stations").delete().in("id", stationIds);
    }
    await supabase.from("companies").delete().eq("id", c.id);
    console.log(`  − Se borró la empresa vacía "${c.nombre}" que creó la migración`);
  }
}

// ---------------------------------------------------------------------------
// Usuarios
// ---------------------------------------------------------------------------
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
  const placement = { station_id: user.station_id ?? null, encargado_id: user.encargado_id ?? null };

  if (existing) {
    await assertSeedOwned(existing, user);
    // Ubicar en la estación y el equipo del seed (cuentas demo de corridas anteriores).
    // En dos pasos: al cambiar de estación el trigger deja a la persona sin equipo.
    for (const patch of [{ station_id: placement.station_id }, { encargado_id: placement.encargado_id }]) {
      const { error: upErr } = await supabase.from("profiles").update(patch).eq("id", existing);
      if (upErr) throw new Error(`${user.email}: no se pudo ubicar en su estación (${upErr.message})`);
    }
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
  // después del insert). El rol, la estación, el equipo y la activación se fijan acá.
  const { error: upErr } = await supabase
    .from("profiles")
    .update({ nombre: user.nombre, rol: user.rol, activo: true, org_id: ORG_ID, ...placement })
    .eq("id", data.user.id);
  if (upErr) throw new Error(`${user.email}: no se pudo configurar el perfil (${upErr.message})`);

  created++;
  console.log(`  ✔ ${user.email} (${user.rol})`);
  return data.user.id;
}

async function seedStructure() {
  ORG_ID = await ensureDemoOrg();
  console.log("Dueño:");
  const jefeId = await ensureUser(JEFE);

  const stations = []; // [{ id, nombre, encargadoId, empleadoIds }]
  const companyIds = [];
  for (const e of EMPRESAS) {
    const companyId = await ensureCompany(e, jefeId);
    companyIds.push(companyId);
    for (const s of e.estaciones) {
      const stationId = await ensureStation(companyId, s);
      stations.push({ id: stationId, nombre: `${e.nombre} › ${s.nombre}` });
    }
  }

  for (const [i, st] of stations.entries()) {
    console.log(`\n${st.nombre}:`);
    const p = PERSONAL[i];
    st.encargadoId = await ensureUser({ ...p.encargado, rol: "encargado", station_id: st.id });
    st.empleadoIds = [];
    for (const emp of p.empleados) {
      st.empleadoIds.push(await ensureUser({ ...emp, rol: "empleado", station_id: st.id, encargado_id: st.encargadoId }));
    }
  }

  await removeEmptyMigratedCompany(companyIds);
  return { jefeId, stations };
}

// ---------------------------------------------------------------------------
// Tareas de prueba en distintos estados. Se crean solo en estaciones sin tareas.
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

// st = índice de estación (0-3), e = empleado dentro de la estación (0-1)
const TASKS = [
  { st: 0, e: 0, t: "Cambiar disyuntor del tablero 3", d: "Reemplazar el disyuntor diferencial del tablero 3 del sector envasado. Sacar foto del tablero abierto, del disyuntor nuevo y del tablero cerrado con precinto.", p: "alta", f: 8 * H, u: "Envasado", s: "rechazada", motivo: "Falta la foto del tablero cerrado con el precinto." },
  { st: 0, e: 0, t: "Revisar pérdida en cámara de frío", d: "Hay agua en el piso frente a la cámara 2. Encontrar el origen y dejar el sector seco y señalizado.", p: "urgente", f: -20 * H, u: "Cámara 2", s: "en_progreso" },
  { st: 0, e: 1, t: "Limpieza de filtros de aire", d: "Limpiar los filtros de los 4 equipos split del primer piso. Foto de cada filtro antes y después.", p: "media", f: 3 * D, u: "Oficinas, 1er piso", s: "pendiente" },
  { st: 0, e: 1, t: "Pintar demarcación de pasillos", d: "Repintar las líneas amarillas del pasillo central.", p: "media", f: 1 * D, u: "Pasillo central", s: "en_revision" },
  { st: 1, e: 0, t: "Inventario de matafuegos", d: "Relevar el vencimiento de carga de todos los matafuegos del sector. Foto de cada tarjeta.", p: "baja", f: 4 * D, u: "Todo el depósito", s: "pendiente" },
  { st: 1, e: 0, t: "Reponer señalética de salida", d: "Colocar los carteles de salida de emergencia que faltan en el primer piso.", p: "alta", f: -2 * D, u: "Oficinas", s: "aprobada" },
  { st: 1, e: 1, t: "Ajustar puerta del portón 2", d: "El portón roza contra el piso al cerrar. Ajustar las guías.", p: "media", f: 2 * D, u: "Playa de carga", s: "en_revision" },
  { st: 1, e: 1, t: "Cambio de luminarias nave 2", d: "Reemplazar los 6 tubos quemados por LED. Foto de la nave encendida.", p: "alta", f: -3 * D, u: "Nave 2", s: "pendiente" },
  { st: 2, e: 0, t: "Limpieza de canaletas", d: "Destapar las canaletas del techo antes de las lluvias.", p: "media", f: 2 * D, u: "Techo del local", s: "en_progreso" },
  { st: 2, e: 0, t: "Control de botiquines", d: "Revisar y completar los 3 botiquines. Foto del contenido de cada uno.", p: "baja", f: 5 * D, u: "Todos los sectores", s: "pendiente" },
  { st: 2, e: 1, t: "Reparar canilla del vestuario", d: "La canilla del lavatorio 2 gotea. Cambiar el cuerito o la canilla.", p: "media", f: -1 * D, u: "Vestuario", s: "aprobada" },
  { st: 3, e: 0, t: "Ordenar depósito de herramientas", d: "Ordenar el panel de herramientas y etiquetar los estantes.", p: "baja", f: 6 * D, u: "Depósito de herramientas", s: "en_revision" },
  { st: 3, e: 0, t: "Mantenimiento autoelevador", d: "Revisar niveles de aceite y presión de cubiertas del autoelevador 1.", p: "alta", f: 1 * D, u: "Playa de carga", s: "rechazada", motivo: "No se ve el nivel de aceite en las fotos. Sacala con el motor detenido." },
  { st: 3, e: 1, t: "Cortar el pasto del ingreso", d: "Corte de pasto y bordes del ingreso principal.", p: "baja", f: -4 * D, u: "Ingreso principal", s: "aprobada" },
  { st: 3, e: 1, t: "Revisar cámaras de seguridad", d: "Verificar que las 8 cámaras graben. Foto del monitor con las 8 imágenes.", p: "urgente", f: 10 * H, u: "Sala de monitoreo", s: "pendiente" },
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

async function seedTasks({ jefeId, stations }) {
  const { error: bucketErr } = await supabase.storage.getBucket("evidencias");
  if (bucketErr) {
    console.log(
      "\nTareas: se saltean porque falta el bucket de fotos.\n" +
        "  Corré supabase/migrations/0003_entregas_y_revision.sql en el SQL Editor y volvé a correr `npm run seed`.",
    );
    return;
  }
  for (const [si, st] of stations.entries()) {
    const { count, error } = await supabase
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .eq("station_id", st.id);
    if (error) throw error;
    if (count > 0) {
      console.log(`\nTareas de ${st.nombre}: ya hay ${count}, no se crean.`);
      continue;
    }
    console.log(`\nTareas de ${st.nombre}:`);
    for (const [i, x] of TASKS.filter((t) => t.st === si).entries()) {
      const empleado = st.empleadoIds[x.e];
      const creador = i % 3 === 0 ? jefeId : st.encargadoId;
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
          station_id: st.id,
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
          await supabase.from("task_reviews").insert({ submission_id: sub, revisor_id: st.encargadoId, resultado: "aprobada" });
        }
        if (x.s === "rechazada") {
          const sub = await addSubmission(task.id, empleado, "Hecho. Adjunto las fotos del trabajo.", 1, [150, 90, 70]);
          await supabase
            .from("task_reviews")
            .insert({ submission_id: sub, revisor_id: st.encargadoId, resultado: "rechazada", motivo: x.motivo });
        }
      } catch (err) {
        await supabase.from("tasks").delete().eq("id", task.id); // limpieza: borra la tarea y su entrega
        throw err;
      }
      console.log(`  ✔ ${x.t} (${x.s})`);
    }
  }
}

// ---------------------------------------------------------------------------
// Tareas repetitivas de ejemplo (st = estación, e = empleado de la estación).
// Solo en estaciones que todavía no tienen series.
// ---------------------------------------------------------------------------
const SERIES = [
  { st: 0, e: 0, t: "Limpieza de baños", d: "Limpieza completa de los baños del sector. Foto de cada baño terminado.", p: "media", frecuencia: "diaria", hora: "10:00", u: "Baños planta baja" },
  { st: 0, e: 1, t: "Control de matafuegos", d: "Revisar presión y precinto de todos los matafuegos. Foto de cada manómetro.", p: "alta", frecuencia: "semanal", dias: [1], hora: "12:00", u: "Toda la planta" },
  { st: 1, e: 0, t: "Inventario de insumos", d: "Contar insumos de limpieza y seguridad y cargar faltantes. Foto de la planilla completa.", p: "media", frecuencia: "mensual", diaMes: 1, hora: "17:00", u: "Depósito de insumos" },
  { st: 1, e: 1, t: "Revisión de luces de emergencia", d: "Probar cada luz de emergencia cortando la alimentación. Foto de cada una encendida.", p: "alta", frecuencia: "cada_x_dias", intervalo: 3, hora: "16:00", u: "Pasillos y salidas" },
  { st: 2, e: 0, t: "Apertura y checklist del local", d: "Abrir el local, encender equipos y completar el checklist de apertura. Foto del checklist.", p: "urgente", frecuencia: "semanal", dias: [1, 2, 3, 4, 5], hora: "09:00", u: "Local" },
  { st: 3, e: 0, t: "Limpieza de vestuarios", d: "Limpieza y reposición de papel y jabón en los vestuarios.", p: "baja", frecuencia: "diaria", hora: "18:00", u: "Vestuarios" },
  { st: 3, e: 1, t: "Riego del ingreso", d: "Regar canteros y césped del ingreso. Foto general al terminar.", p: "baja", frecuencia: "cada_x_dias", intervalo: 2, hora: "08:30", u: "Ingreso principal" },
];

const todayAR = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

async function seedSeries({ stations }) {
  const { error: tblErr } = await supabase.from("task_templates").select("id", { head: true, count: "exact" }).limit(1);
  if (tblErr) {
    console.log("\nTareas repetitivas: se saltean (falta la migración 0009_recurrencia.sql).");
    return;
  }
  for (const [si, st] of stations.entries()) {
    const { count } = await supabase.from("task_templates").select("id", { count: "exact", head: true }).eq("station_id", st.id);
    if (count > 0) {
      console.log(`\nTareas repetitivas de ${st.nombre}: ya hay ${count}, no se crean.`);
      continue;
    }
    console.log(`\nTareas repetitivas de ${st.nombre}:`);
    for (const s of SERIES.filter((x) => x.st === si)) {
      const { error } = await supabase.from("task_templates").insert({
        org_id: ORG_ID,
        station_id: st.id,
        creado_por: st.encargadoId,
        asignado_a: st.empleadoIds[s.e],
        titulo: s.t,
        descripcion: s.d,
        prioridad: s.p,
        ubicacion: s.u,
        frecuencia: s.frecuencia,
        dias_semana: s.dias ?? null,
        dia_mes: s.diaMes ?? null,
        intervalo_dias: s.intervalo ?? null,
        hora_limite: s.hora,
        fecha_inicio: todayAR(),
      });
      if (error) throw new Error(`Serie "${s.t}": ${error.message}`);
      console.log(`  ✔ ${s.t} (${s.frecuencia})`);
    }
  }
  // Genera ya las repeticiones de hoy (después lo hace pg_cron cada 15 minutos).
  const { data: n, error } = await supabase.rpc("generate_recurring_tasks");
  if (error) throw new Error(`No se pudieron generar las repeticiones (${error.message})`);
  console.log(`\nRepeticiones generadas para hoy: ${n ?? 0}`);
}

// ---------------------------------------------------------------------------
// Biblioteca de ejemplo por estación (carpetas + archivos) y algunos adjuntos.
// Solo en estaciones que todavía no tienen archivos.
// ---------------------------------------------------------------------------

// PDF mínimo de una página con un texto, generado en memoria.
function simplePdf(lines) {
  const esc = (s) => s.replace(/[\\()]/g, (c) => "\\" + c).replace(/[^\x20-\x7e]/g, "?");
  const text = lines.map((l, i) => `BT /F1 ${i === 0 ? 18 : 12} Tf 60 ${760 - i * 24} Td (${esc(l)}) Tj ET`).join("\n");
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = [];
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

const LIBRARY = [
  {
    carpeta: "Manuales",
    nombre: "Manual de seguridad",
    ext: "pdf",
    mime: "application/pdf",
    body: () =>
      simplePdf([
        "Manual de seguridad",
        "1. Usar siempre los elementos de proteccion personal.",
        "2. Revisar matafuegos: presion en zona verde y precinto sano.",
        "3. Mantener libres las salidas de emergencia.",
        "4. Ante un accidente, avisar al encargado de inmediato.",
      ]),
    adjuntarA: "Control de matafuegos",
  },
  {
    carpeta: "Checklists",
    nombre: "Checklist de apertura",
    ext: "txt",
    mime: "text/plain",
    body: () =>
      Buffer.from(
        "CHECKLIST DE APERTURA\n\n[ ] Desactivar alarma\n[ ] Encender luces y equipos\n[ ] Revisar heladeras (temperatura)\n[ ] Limpiar mostrador\n[ ] Abrir caja con el cambio del día\n",
      ),
    adjuntarA: "Apertura y checklist del local",
  },
  {
    carpeta: "Checklists",
    nombre: "Procedimiento de limpieza",
    ext: "txt",
    mime: "text/plain",
    body: () =>
      Buffer.from(
        "PROCEDIMIENTO DE LIMPIEZA\n\n1. Ventilar el ambiente.\n2. Barrer y retirar residuos.\n3. Lavar con detergente y enjuagar.\n4. Desinfectar con lavandina diluida (1 en 10).\n5. Reponer papel y jabón.\n",
      ),
    adjuntarA: "Limpieza de baños",
  },
];

async function seedLibrary({ stations }) {
  const { error: bucketErr } = await supabase.storage.getBucket("adjuntos");
  if (bucketErr) {
    console.log("\nBiblioteca: se saltea (falta la migración 0010_adjuntos.sql).");
    return;
  }
  for (const st of stations) {
    const { data: hay } = await supabase.from("files").select("id").eq("station_id", st.id).limit(1);
    if (hay?.length) {
      console.log(`\nBiblioteca de ${st.nombre}: ya tiene archivos, no se crean.`);
      continue;
    }
    console.log(`\nBiblioteca de ${st.nombre}:`);
    const folderIds = new Map();
    for (const nombre of [...new Set(LIBRARY.map((x) => x.carpeta))]) {
      const { data, error } = await supabase.from("file_folders").insert({ station_id: st.id, nombre }).select("id").single();
      if (error) throw new Error(`Carpeta "${nombre}": ${error.message}`);
      folderIds.set(nombre, data.id);
    }
    for (const item of LIBRARY) {
      const path = `${st.id}/${randomUUID()}.${item.ext}`;
      const { error: upErr } = await supabase.storage.from("adjuntos").upload(path, item.body(), { contentType: item.mime });
      if (upErr) throw new Error(`No se pudo subir "${item.nombre}" (${upErr.message})`);
      const { data: file, error } = await supabase
        .from("files")
        .insert({
          station_id: st.id,
          folder_id: folderIds.get(item.carpeta),
          nombre: item.nombre,
          storage_path: path,
          tipo: item.mime,
          tamano: 1,
          subido_por: st.encargadoId,
        })
        .select("id")
        .single();
      if (error) throw new Error(`Archivo "${item.nombre}": ${error.message}`);

      // Si en esta estación hay una serie con ese nombre, se adjunta a la serie y a sus repeticiones.
      const { data: serie } = await supabase
        .from("task_templates")
        .select("id")
        .eq("station_id", st.id)
        .eq("titulo", item.adjuntarA)
        .maybeSingle();
      let detalle = "";
      if (serie) {
        await supabase.from("template_attachments").insert({ template_id: serie.id, file_id: file.id });
        const { data: inst } = await supabase.from("tasks").select("id").eq("template_id", serie.id);
        if (inst?.length) await supabase.from("task_attachments").insert(inst.map((t) => ({ task_id: t.id, file_id: file.id })));
        detalle = ` · adjunto a «${item.adjuntarA}»`;
      }
      console.log(`  ✔ ${item.carpeta} / ${item.nombre}${detalle}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Reglamento interno de ejemplo para la primera empresa (si no tiene).
// ---------------------------------------------------------------------------
async function seedRegulation() {
  const { error: tblErr } = await supabase.from("company_regulations").select("company_id").limit(1);
  if (tblErr) {
    console.log("\nReglamento: se saltea (falta la migración 0012_terminos_reglamento.sql).");
    return;
  }
  const { data: company } = await supabase.from("companies").select("id, nombre").eq("org_id", ORG_ID).eq("nombre", EMPRESAS[0].nombre).maybeSingle();
  if (!company) return;
  const { data: hay } = await supabase.from("company_regulations").select("company_id").eq("company_id", company.id).maybeSingle();
  if (hay) {
    console.log(`\nReglamento de ${company.nombre}: ya existe, no se crea.`);
    return;
  }
  const html =
    "<h2>Horarios</h2><p>El horario de trabajo es de <strong>8 a 17 h</strong>, con una hora de almuerzo. Las ausencias se avisan al encargado antes del inicio del turno.</p>" +
    "<h2>Seguridad</h2><ul><li>Usar siempre los elementos de protección personal.</li><li>No bloquear salidas de emergencia ni matafuegos.</li><li>Informar cualquier accidente o incidente de inmediato.</li></ul>" +
    "<h2>Uso de la app</h2><ol><li>Revisar las tareas asignadas al comenzar el día.</li><li>Entregar cada tarea con fotos que muestren el trabajo terminado.</li></ol>";
  const { error } = await supabase.from("company_regulations").insert({ company_id: company.id, contenido_html: html });
  if (error) throw new Error(`Reglamento: ${error.message}`);
  console.log(`\nReglamento de ${company.nombre}: ✔ publicado (los empleados van a tener que confirmarlo)`);
}

try {
  const ids = await seedStructure();
  // Se muestra YA: si algo falla después, la contraseña no se pierde.
  if (created + passwordsChanged > 0) {
    console.log(`\n>> Contraseña de las cuentas nuevas o reseteadas: ${PASSWORD}`);
    if (!fromEnv) console.log("   (Se generó al azar y no se guarda en ningún lado: anotala ahora.)");
  } else {
    console.log("\nUsuarios sin cambios (usá --reset-passwords para cambiar las contraseñas).");
  }
  await seedTasks(ids);
  await seedSeries(ids);
  await seedLibrary(ids);
  await seedRegulation();
  console.log("\nListo.");
} catch (err) {
  console.error("✘ Error en el seed:", err.message ?? err);
  process.exit(1);
}
