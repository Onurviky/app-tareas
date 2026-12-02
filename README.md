# Tareas — gestión operativa con verificación fotográfica

Sistema multi-empresa: cada empresa cliente ve solo su gente y sus tareas (aislamiento por RLS en Postgres).
**Para publicar:** seguí [LANZAMIENTO.md](LANZAMIENTO.md).

Next.js 15 (App Router) + TypeScript + Tailwind v4 + shadcn/ui + Supabase (Auth, Postgres, Storage, RLS, Realtime).

## Estado del proyecto

| Fase | Contenido | Estado |
|------|-----------|--------|
| 1 | Base de datos, RLS, auth y roles | ✅ |
| 2 | Tareas, Asignar y Personas | ✅ |
| 3 | Entrega con fotos y flujo de revisión | ✅ |
| 4 | Notificaciones y dashboard | ⏳ |
| — | Multi-empresa, alta de clientes, rendimiento | ✅ |

## Puesta en marcha (local)

### 1. Crear el proyecto en Supabase
1. Entrá a <https://supabase.com/dashboard> → **New project**.
2. **Authentication → Sign In / Providers → Email**: dejá Email habilitado y **desactivá "Allow new users to sign up"**. Las altas las hace el jefe desde la app (o el seed); nadie se registra solo.
3. **SQL Editor → New query**: ejecutá, en orden, todos los archivos de `supabase/migrations/` (`0001` a `0005`).
   (Con la CLI: `npx supabase link --project-ref <ref>` y `npx supabase db push`.)

### 2. Variables de entorno
```bash
cp .env.example .env.local
```
Completá con los datos de **Project Settings → API**:
- `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (solo servidor: nunca la expongas en el cliente ni la subas a git)

### 3. Instalar, sembrar y correr
```bash
npm install
npm run seed     # 1 jefe, 2 encargados, 6 empleados y 15 tareas (requiere SEED_ALLOW=1)
npm run dev      # http://localhost:3000
```

Usuarios de prueba: `jefe@demo.com` (dueño de **Logística Norte** y **Servicios Sur**, con 2 estaciones cada una) y, por estación, un encargado con 2 empleados:

| Estación | Encargado | Empleados |
|---|---|---|
| Logística Norte › Planta Norte | `encargado1@demo.com` | `empleado1`, `empleado2` |
| Logística Norte › Depósito Central | `encargado2@demo.com` | `empleado3`, `empleado4` |
| Servicios Sur › Sucursal Mar del Plata | `encargado3@demo.com` | `empleado5`, `empleado6` |
| Servicios Sur › Base Costa | `encargado4@demo.com` | `empleado7`, `empleado8` |
La contraseña la imprime el seed **una sola vez** (al azar, o la de `SEED_PASSWORD`). Para cambiarla: `npm run seed -- --reset-passwords`.

> El seed es solo para proyectos de desarrollo. Antes de cargar datos reales o desplegar, borrá los usuarios `@demo.com`.

## Administración de empresas

```bash
npm run empresa:crear -- --nombre "Empresa" --slug empresa --jefe-nombre "Nombre" --jefe-email jefe@empresa.com [--estacion "Sucursal Centro"]
npm run personas:importar -- --empresa empresa --archivo privado/personal.csv [--estacion "Sucursal Centro"] [--probar]
```

Jerarquía: **cuenta** (organización, se puede suspender) → **empresas** → **estaciones**. El jefe es el dueño: ve todas
sus empresas y estaciones y elige en cuál trabajar desde el selector del header. Encargados y empleados pertenecen a
una sola estación y entran directo a ella. Cada estación tiene su propio código para sumarse.

Plantilla de planilla: `scripts/plantilla-personas.csv`. Las credenciales generadas quedan en `privado/` (ignorado por git).

## Seguridad: cómo se aplican los permisos

Todo se valida en Postgres, no en la interfaz:

- **RLS** en todas las tablas. Funciones `security definer` (`is_jefe()`, `is_in_my_team()`, `can_view_task()`…) evitan la recursión de políticas sobre `profiles`.
- **Usuario desactivado = sin rol efectivo**: pierde acceso a todo aunque tenga una sesión vigente.
- **El rol vive en `app_metadata`** (solo editable con service_role), nunca en `user_metadata`, que el usuario puede modificar.
- **El estado de una tarea no se puede cambiar con un UPDATE directo**: solo a través de las funciones del flujo (`start_task`, y en la Fase 3 `submit_task` / `review_submission`). Así nadie puede aprobar sin pasar por la revisión.
- **Auditoría**: un trigger registra en `task_history` el alta, cada cambio de estado, cada reasignación y cada edición.
- Solo el jefe cambia rol, equipo o estado activo de un perfil (lo controla un trigger, además de RLS).

## Estructura

```
supabase/migrations/   SQL (esquema, RLS, triggers, RPC)
scripts/seed.mjs       datos de prueba vía Admin API
src/middleware.ts      refresco de sesión + redirección a /login
src/lib/supabase/      clientes browser / server / admin
src/lib/auth.ts        perfil actual y guardas por rol
src/app/login/         login (server action)
src/app/(app)/         paneles por rol: /empleado, /encargado, /jefe
```
