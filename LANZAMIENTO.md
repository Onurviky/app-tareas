# Guía de lanzamiento (producción)

Tiempo estimado: 1 a 2 horas. Hacelo en este orden.

---

## 1. Supabase de producción (proyecto NUEVO)

No uses el proyecto de desarrollo: tiene usuarios demo y su región no se puede cambiar.

1. <https://supabase.com/dashboard> → **New project**
   - **Region: South America (São Paulo)** — es lo que más acelera la app para usuarios en Argentina.
   - Contraseña de base de datos: generala y guardala en tu gestor de contraseñas.
2. **Billing → Pro plan** (≈ US$ 25/mes). El plan gratis pausa el proyecto por inactividad y no tiene backups diarios.
3. **Authentication → Sign In / Providers → Email**
   - **Allow new users to sign up: OFF**. Igual cualquiera puede registrarse desde la app ("Crear empresa" y "Tengo un código"): esas altas las hace el servidor de la app, validadas y con límite de intentos, no Supabase directamente.
   - **Confirm email: ON**.
   - **Minimum password length: 10**.
4. **Authentication → URL Configuration → Site URL**: la URL de la app (paso 3), p. ej. `https://tareas.tuempresa.com`.
5. **SQL Editor**: ejecutá **en orden** los archivos de `supabase/migrations/`:
   `0001_schema.sql` → `0002_security_fixes.sql` → `0003_entregas_y_revision.sql` → `0004_rendimiento.sql` → `0005_organizaciones.sql` → `0006_registro_y_codigos.sql` → `0007_recuperar_contrasena.sql` → `0008_empresas_estaciones.sql` → `0009_recurrencia.sql` → `0010_adjuntos.sql`.
   - **0010 (adjuntos y biblioteca)** crea el bucket privado `adjuntos` (20 MB por archivo). Se puede volver a correr sin problemas.
   - **0011 (notificaciones)** necesita las extensiones **pg_cron** y **pg_net** (Database → Extensions). Después del
     deploy, para que los emails salgan solos, corré una vez en el SQL Editor (con tu URL y el mismo `CRON_SECRET`
     que cargaste en Vercel):
     ```sql
     select public.configure_notifications('https://tareas.tuempresa.com/api/cron/notificaciones', 'TU_CRON_SECRET');
     ```
     Los emails usan Resend (paso 3b). Sin Resend, los avisos igual aparecen en la campanita de la app.
   - **0012 (términos y reglamento)** crea el bucket privado `reglamentos`. Después de correrla, todos tienen que
     aceptar los términos al próximo ingreso. El texto está en `src/components/legal/terms-content.tsx` (es un
     modelo: hacelo revisar por un abogado). Para publicar una versión nueva, cambiá el texto y `TERMS_VERSION`
     en `src/lib/legal.ts`.
   - **0009 (tareas repetitivas)** programa con **pg_cron** un job cada 15 minutos que crea las repeticiones del día.
     Si al correrla aparece el aviso "pg_cron no está disponible", activá la extensión en
     **Database → Extensions → pg_cron** y volvé a correr la 0009. Para verificar el job:
     `select jobname, schedule from cron.job;` (tiene que aparecer `generar-tareas-recurrentes`).
   - **Proyecto que ya estaba en uso:** corré solo `0008`. Pasa todo lo actual a una empresa (con el nombre de la
     cuenta) y una "Estación principal"; los códigos para sumarse que ya repartiste siguen sirviendo. Desplegá el
     código nuevo justo después (la app vieja no funciona con la 0008).
6. La migración 0005 crea una empresa "Demo" vacía (y la 0008 le agrega su estación). En producción, borrala:
   ```sql
   delete from public.stations  where company_id in (select c.id from public.companies c join public.organizations o on o.id = c.org_id where o.slug = 'demo');
   delete from public.companies where org_id in (select id from public.organizations where slug = 'demo');
   delete from public.organizations where slug = 'demo';
   ```
7. **Project Settings → API Keys**: anotá la URL, la *publishable key* y la *secret key*.

## 2. Archivo de entorno de producción (en tu PC, nunca en git)

Creá `.env.produccion` en la carpeta del proyecto (git lo ignora por empezar con `.env`):

```
NEXT_PUBLIC_SUPABASE_URL=https://<proyecto-de-produccion>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable key>
SUPABASE_SERVICE_ROLE_KEY=<secret key>
```

**No** pongas `SEED_ALLOW` en este archivo: el seed de datos demo se niega a correr sin él.

## 3. Vercel (hosting)

1. <https://vercel.com> → entrá con tu cuenta de GitHub → **Add New → Project** → importá `Onurviky/app-tareas`.
2. **Plan Pro** (≈ US$ 20/mes por usuario administrador). El plan Hobby **no permite uso comercial**.
3. **Environment Variables** (Production): las 3 variables del paso 2.
4. **Deploy**. La región de las funciones ya está fijada en São Paulo (`vercel.json` → `gru1`), al lado de la base.
5. **Settings → Domains**: agregá tu dominio (p. ej. `tareas.tuempresa.com`) y configurá el DNS que te indica Vercel.
6. Volvé a Supabase (paso 1.4) y poné ese dominio como Site URL.

Cada `git push` a `main` vuelve a publicar automáticamente.

## 3b. Correos con Resend ("Olvidé mi contraseña" y confirmación de email)

Opcional pero recomendado. Sin esto la app funciona igual: las cuentas se crean al instante y la
contraseña olvidada la resetea el jefe desde Personas.

1. Necesitás un **dominio** (p. ej. `tudominio.com`, ~US$ 10/año, o un subdominio del de la empresa).
   Resend no deja mandar correos a terceros sin un dominio verificado.
2. <https://resend.com> → crear cuenta (plan gratis: 3.000 correos/mes, sobra para 25 personas).
3. **Domains → Add Domain** → cargá en tu proveedor de DNS los registros que te muestra (SPF y DKIM) → **Verify**.
4. **API Keys → Create API Key** (permiso *Sending access*).
5. En Vercel → Settings → Environment Variables (Production), agregá:
   ```
   RESEND_API_KEY=re_...
   EMAIL_FROM=Tareas <no-responder@tudominio.com>
   NEXT_PUBLIC_SITE_URL=https://<la URL de la app>
   ```
   y volvé a publicar (Deployments → Redeploy).
6. En Supabase: **Authentication → Sign In / Providers → Email → Confirm email: ON**.

Con eso se activan solos: el link **Olvidé mi contraseña** del login y la **confirmación de email** al
crear empresa o sumarse con código (hasta confirmar, la cuenta no puede ingresar). Las personas que
da de alta el jefe desde Personas no necesitan confirmar.

## 4. Cómo se suman las empresas

**Autoservicio (lo normal):**
1. El dueño entra a la app → **Crear empresa** → completa empresa, nombre, email y contraseña. Queda como jefe.
2. En **Personas** ve el **código de su empresa** (p. ej. `K7PM-3QXD`) y un botón para copiar el link de ingreso.
3. Cada empleado entra a **Tengo un código** (o abre el link), crea su cuenta y queda adentro como empleado, sin equipo.
4. El jefe le asigna encargado desde **Personas** (la app avisa cuántos están sin equipo).

El jefe puede **generar un código nuevo** (el anterior deja de servir) o **pausar** el ingreso con código en cualquier momento.

**Carga masiva (opcional, si te pasan una planilla):** para cada empresa:

```bash
# 1. La empresa y su primer jefe
node --env-file=.env.produccion scripts/empresa-crear.mjs \
  --nombre "Transportes Sur" --slug transportes-sur \
  --jefe-nombre "Ana López" --jefe-email ana@transportessur.com

# 2. El resto del personal desde una planilla (opcional; el jefe también puede cargarlos desde Personas)
#    Copiá scripts/plantilla-personas.csv a privado/, completala (se edita con Excel y se guarda como CSV)
node --env-file=.env.produccion scripts/personas-importar.mjs --empresa transportes-sur --archivo privado/transportes-sur.csv --probar
node --env-file=.env.produccion scripts/personas-importar.mjs --empresa transportes-sur --archivo privado/transportes-sur.csv
```

Las contraseñas temporales quedan en `privado/credenciales-<empresa>-<fecha>.csv`. Esa carpeta **no se sube a git**.
Repartilas por un canal privado (no por un grupo). Cada jefe puede generar una contraseña nueva desde **Personas**.

Para suspender a una empresa que deja de pagar (todo su personal pierde acceso al instante, sin borrar datos):

```sql
update public.organizations set activo = false where slug = 'transportes-sur';
```

## 5. Prueba final (10 minutos)

- [ ] Entrar como el jefe de cada empresa y ver **solo** su gente y sus tareas.
- [ ] Asignar una tarea, entrar como el empleado desde el celular, entregarla con fotos.
- [ ] Entrar como encargado, aprobar y rechazar.
- [ ] Probar el login desde la red de datos del celular (no solo desde Wi-Fi).

## 6. Antes de cobrarle a una empresa

- **Verificación de email:** ya está programada; se activa al configurar Resend (paso 3b).

- **Datos personales (Ley 25.326):** la app guarda nombres, emails y fotos de trabajadores. Necesitás
  una política de privacidad, términos de uso y, como responsable de la base, evaluar su inscripción
  ante la AAIP. Consultalo con un abogado: no lo resuelve el código.
- **Backups:** con Supabase Pro hay backups diarios automáticos (Database → Backups).
- **Claves:** rotá la *secret key* del proyecto de desarrollo (quedó escrita en un chat) y nunca
  compartas la de producción.
