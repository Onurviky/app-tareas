-- =====================================================================
-- App Tareas — Fase 1: esquema base, roles, RLS y auditoría
-- Ejecutar en Supabase: SQL Editor → pegar y correr (o `supabase db push`)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. ENUMS
-- ---------------------------------------------------------------------
create type public.user_role as enum ('jefe', 'encargado', 'empleado');
create type public.task_priority as enum ('baja', 'media', 'alta', 'urgente');
create type public.task_status as enum ('pendiente', 'en_progreso', 'en_revision', 'aprobada', 'rechazada');
create type public.review_result as enum ('aprobada', 'rechazada');

-- ---------------------------------------------------------------------
-- 2. TABLAS
-- ---------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  nombre        text not null check (char_length(trim(nombre)) between 2 and 120),
  email         text not null unique,
  rol           public.user_role not null default 'empleado',
  encargado_id  uuid references public.profiles (id) on delete set null,
  activo        boolean not null default true,
  created_at    timestamptz not null default now(),
  constraint encargado_only_for_empleados
    check (encargado_id is null or rol = 'empleado'),
  constraint not_own_encargado
    check (encargado_id is null or encargado_id <> id)
);

create table public.tasks (
  id            uuid primary key default gen_random_uuid(),
  titulo        text not null check (char_length(trim(titulo)) between 3 and 160),
  descripcion   text not null default '' check (char_length(descripcion) <= 4000),
  prioridad     public.task_priority not null default 'media',
  fecha_limite  timestamptz,
  ubicacion     text check (ubicacion is null or char_length(ubicacion) <= 300),
  estado        public.task_status not null default 'pendiente',
  creado_por    uuid not null references public.profiles (id) on delete restrict,
  asignado_a    uuid not null references public.profiles (id) on delete restrict,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table public.task_submissions (
  id           uuid primary key default gen_random_uuid(),
  task_id      uuid not null references public.tasks (id) on delete cascade,
  empleado_id  uuid not null references public.profiles (id) on delete restrict,
  comentario   text not null check (char_length(trim(comentario)) between 10 and 2000),
  created_at   timestamptz not null default now()
);

create table public.submission_photos (
  id             uuid primary key default gen_random_uuid(),
  submission_id  uuid not null references public.task_submissions (id) on delete cascade,
  storage_path   text not null unique,
  created_at     timestamptz not null default now() -- hora del servidor, nunca del dispositivo
);

create table public.task_reviews (
  id             uuid primary key default gen_random_uuid(),
  submission_id  uuid not null unique references public.task_submissions (id) on delete cascade,
  revisor_id     uuid not null references public.profiles (id) on delete restrict,
  resultado      public.review_result not null,
  motivo         text,
  created_at     timestamptz not null default now(),
  constraint motivo_required_on_reject
    check (resultado = 'aprobada' or char_length(trim(coalesce(motivo, ''))) >= 5)
);

create table public.task_history (
  id          bigint generated always as identity primary key,
  task_id     uuid not null references public.tasks (id) on delete cascade,
  usuario_id  uuid references public.profiles (id) on delete set null,
  accion      text not null,
  detalle     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 3. ÍNDICES
-- ---------------------------------------------------------------------
create index profiles_encargado_idx      on public.profiles (encargado_id) where encargado_id is not null;
create index profiles_rol_idx            on public.profiles (rol);
create index tasks_asignado_estado_idx   on public.tasks (asignado_a, estado);
create index tasks_creado_por_idx        on public.tasks (creado_por);
create index tasks_estado_idx            on public.tasks (estado);
create index tasks_fecha_limite_idx      on public.tasks (fecha_limite) where estado <> 'aprobada';
create index tasks_created_at_idx        on public.tasks (created_at desc);
create index submissions_task_idx        on public.task_submissions (task_id, created_at desc);
create index submissions_empleado_idx    on public.task_submissions (empleado_id);
create index photos_submission_idx       on public.submission_photos (submission_id);
create index reviews_revisor_idx         on public.task_reviews (revisor_id);
create index history_task_idx            on public.task_history (task_id, created_at desc);

-- ---------------------------------------------------------------------
-- 4. FUNCIONES AUXILIARES (security definer → evitan recursión en RLS)
--    Un usuario desactivado no tiene rol efectivo: pierde todo acceso.
-- ---------------------------------------------------------------------
create or replace function public.current_user_role()
returns public.user_role
language sql stable security definer set search_path = public
as $$
  select rol from public.profiles where id = auth.uid() and activo
$$;

create or replace function public.is_jefe()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(public.current_user_role() = 'jefe', false)
$$;

create or replace function public.is_encargado()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(public.current_user_role() = 'encargado', false)
$$;

-- ¿El empleado pertenece al equipo del encargado logueado?
create or replace function public.is_in_my_team(p_user uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = p_user and encargado_id = auth.uid() and rol = 'empleado'
  ) and public.is_encargado()
$$;

-- ¿Puede el usuario logueado ver la tarea?
create or replace function public.can_view_task(p_task uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.tasks t
    where t.id = p_task
      and (
        public.is_jefe()
        or (public.is_encargado() and (public.is_in_my_team(t.asignado_a) or t.creado_por = auth.uid()))
        or (public.current_user_role() = 'empleado' and t.asignado_a = auth.uid())
      )
  )
$$;

-- ¿Puede el usuario logueado revisar (aprobar/rechazar) la tarea?
create or replace function public.can_review_task(p_task uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.tasks t
    where t.id = p_task
      and (public.is_jefe() or (public.is_encargado() and public.is_in_my_team(t.asignado_a)))
  )
$$;

-- ---------------------------------------------------------------------
-- 5. TRIGGERS
-- ---------------------------------------------------------------------

-- 5.1 Alta automática de profile al crear un usuario en Auth.
--     El rol se toma de app_metadata (solo editable con service_role),
--     nunca de user_metadata (editable por el propio usuario).
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_rol public.user_role;
begin
  v_rol := coalesce(nullif(new.raw_app_meta_data ->> 'rol', '')::public.user_role, 'empleado');
  insert into public.profiles (id, nombre, email, rol, encargado_id)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'nombre'), ''), split_part(new.email, '@', 1)),
    new.email,
    v_rol,
    case when v_rol = 'empleado'
         then nullif(new.raw_app_meta_data ->> 'encargado_id', '')::uuid end
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 5.2 Integridad de profiles: encargado_id debe apuntar a un encargado activo;
--     al dejar de ser empleado se limpia encargado_id; al dejar de ser
--     encargado se liberan sus empleados.
create or replace function public.validate_profile()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.rol <> 'empleado' then
    new.encargado_id := null;
  end if;

  if new.encargado_id is not null and not exists (
    select 1 from public.profiles where id = new.encargado_id and rol = 'encargado' and activo
  ) then
    raise exception 'El encargado asignado no existe, no es encargado o está inactivo'
      using errcode = 'check_violation';
  end if;

  if tg_op = 'UPDATE' and old.rol = 'encargado' and (new.rol <> 'encargado' or not new.activo) then
    update public.profiles set encargado_id = null where encargado_id = new.id;
  end if;

  return new;
end;
$$;

create trigger profiles_validate
  before insert or update on public.profiles
  for each row execute function public.validate_profile();

-- 5.3 Solo el jefe puede cambiar rol / equipo / activo / email de un perfil.
--     (El propio usuario puede cambiar su nombre.)
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  -- service_role (scripts de admin / seed) o sesión sin usuario: se permite
  if auth.uid() is null then
    return new;
  end if;
  if not public.is_jefe() and (
       new.rol is distinct from old.rol
    or new.encargado_id is distinct from old.encargado_id
    or new.activo is distinct from old.activo
    or new.email is distinct from old.email
  ) then
    raise exception 'No tenés permisos para modificar estos datos' using errcode = 'insufficient_privilege';
  end if;
  if new.id = auth.uid() and (new.rol is distinct from old.rol or new.activo is distinct from old.activo) then
    raise exception 'No podés cambiar tu propio rol ni desactivarte' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_columns
  before update on public.profiles
  for each row execute function public.protect_profile_columns();

-- 5.4 updated_at automático
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger tasks_set_updated_at
  before update on public.tasks
  for each row execute function public.set_updated_at();

-- 5.5 Validaciones de tareas:
--     - el asignado debe ser un empleado activo
--     - el estado SOLO cambia a través de las funciones del flujo
--       (start_task / submit_task / review_submission), que activan
--       la variable de sesión app.status_change. Nadie puede saltear
--       la revisión con un UPDATE directo.
create or replace function public.validate_task()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (
    select 1 from public.profiles where id = new.asignado_a and rol = 'empleado' and activo
  ) then
    raise exception 'La tarea debe asignarse a un empleado activo' using errcode = 'check_violation';
  end if;

  if tg_op = 'INSERT' then
    if new.estado <> 'pendiente' and auth.uid() is not null then
      raise exception 'Una tarea nueva siempre arranca en estado pendiente' using errcode = 'check_violation';
    end if;
  elsif new.estado is distinct from old.estado
        and auth.uid() is not null
        and coalesce(current_setting('app.status_change', true), '') <> 'on' then
    raise exception 'El estado de una tarea solo cambia mediante el flujo de trabajo' using errcode = 'insufficient_privilege';
  end if;

  return new;
end;
$$;

create trigger tasks_validate
  before insert or update on public.tasks
  for each row execute function public.validate_task();

-- 5.6 Auditoría: cada alta, cambio de estado, reasignación y edición queda en task_history
create or replace function public.log_task_history()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_user uuid := coalesce(auth.uid(), case when tg_op = 'INSERT' then new.creado_por end);
  v_changes jsonb := '{}'::jsonb;
begin
  if tg_op = 'INSERT' then
    insert into public.task_history (task_id, usuario_id, accion, detalle)
    values (new.id, v_user, 'creada',
            jsonb_build_object('asignado_a', new.asignado_a, 'prioridad', new.prioridad, 'estado', new.estado));
    return new;
  end if;

  if new.estado is distinct from old.estado then
    insert into public.task_history (task_id, usuario_id, accion, detalle)
    values (new.id, v_user, 'cambio_estado',
            jsonb_build_object('de', old.estado, 'a', new.estado));
  end if;

  if new.asignado_a is distinct from old.asignado_a then
    insert into public.task_history (task_id, usuario_id, accion, detalle)
    values (new.id, v_user, 'reasignada',
            jsonb_build_object('de', old.asignado_a, 'a', new.asignado_a));
  end if;

  if new.titulo is distinct from old.titulo then
    v_changes := v_changes || jsonb_build_object('titulo', jsonb_build_object('de', old.titulo, 'a', new.titulo));
  end if;
  if new.descripcion is distinct from old.descripcion then
    v_changes := v_changes || jsonb_build_object('descripcion', true);
  end if;
  if new.prioridad is distinct from old.prioridad then
    v_changes := v_changes || jsonb_build_object('prioridad', jsonb_build_object('de', old.prioridad, 'a', new.prioridad));
  end if;
  if new.fecha_limite is distinct from old.fecha_limite then
    v_changes := v_changes || jsonb_build_object('fecha_limite', jsonb_build_object('de', old.fecha_limite, 'a', new.fecha_limite));
  end if;
  if new.ubicacion is distinct from old.ubicacion then
    v_changes := v_changes || jsonb_build_object('ubicacion', jsonb_build_object('de', old.ubicacion, 'a', new.ubicacion));
  end if;

  if v_changes <> '{}'::jsonb then
    insert into public.task_history (task_id, usuario_id, accion, detalle)
    values (new.id, v_user, 'editada', v_changes);
  end if;

  return new;
end;
$$;

create trigger tasks_log_history
  after insert or update on public.tasks
  for each row execute function public.log_task_history();

-- ---------------------------------------------------------------------
-- 6. FLUJO DE ESTADOS (RPC). Fase 1 incluye "En progreso";
--    entrega y revisión se agregan en la migración de Fase 3.
-- ---------------------------------------------------------------------
create or replace function public.start_task(p_task uuid)
returns public.tasks
language plpgsql security definer set search_path = public
as $$
declare
  v_task public.tasks;
begin
  select * into v_task from public.tasks where id = p_task for update;
  if not found then
    raise exception 'Tarea inexistente' using errcode = 'no_data_found';
  end if;
  if v_task.asignado_a <> auth.uid() or public.current_user_role() <> 'empleado' then
    raise exception 'Solo el empleado asignado puede iniciar la tarea' using errcode = 'insufficient_privilege';
  end if;
  if v_task.estado <> 'pendiente' then
    raise exception 'Solo se pueden iniciar tareas pendientes' using errcode = 'check_violation';
  end if;

  perform set_config('app.status_change', 'on', true);
  update public.tasks set estado = 'en_progreso' where id = p_task returning * into v_task;
  perform set_config('app.status_change', 'off', true);
  return v_task;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table public.profiles          enable row level security;
alter table public.tasks             enable row level security;
alter table public.task_submissions  enable row level security;
alter table public.submission_photos enable row level security;
alter table public.task_reviews      enable row level security;
alter table public.task_history      enable row level security;

-- PROFILES -------------------------------------------------------------
-- Cada uno se ve a sí mismo; jefes y encargados son visibles para todos
-- los usuarios activos; el encargado ve a su equipo; el jefe ve todo.
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or public.is_jefe()
    or (public.current_user_role() is not null and rol in ('jefe', 'encargado'))
    or (public.is_encargado() and encargado_id = auth.uid())
  );

create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid() and public.current_user_role() is not null)
  with check (id = auth.uid());

create policy profiles_update_jefe on public.profiles
  for update to authenticated
  using (public.is_jefe())
  with check (public.is_jefe());
-- Altas: solo vía Auth Admin API (server action del jefe con service_role).
-- Bajas: no se borran, se desactivan (activo = false).

-- TASKS ----------------------------------------------------------------
create policy tasks_select on public.tasks
  for select to authenticated
  using (
    public.is_jefe()
    or (public.is_encargado() and (public.is_in_my_team(asignado_a) or creado_por = auth.uid()))
    or (public.current_user_role() = 'empleado' and asignado_a = auth.uid())
  );

create policy tasks_insert on public.tasks
  for insert to authenticated
  with check (
    creado_por = auth.uid()
    and (public.is_jefe() or (public.is_encargado() and public.is_in_my_team(asignado_a)))
  );

create policy tasks_update on public.tasks
  for update to authenticated
  using (public.is_jefe() or (public.is_encargado() and public.is_in_my_team(asignado_a)))
  with check (public.is_jefe() or (public.is_encargado() and public.is_in_my_team(asignado_a)));

create policy tasks_delete on public.tasks
  for delete to authenticated
  using (public.is_jefe());

-- SUBMISSIONS / PHOTOS / REVIEWS: lectura según visibilidad de la tarea.
-- La escritura se hace exclusivamente por RPC (Fase 3).
create policy submissions_select on public.task_submissions
  for select to authenticated
  using (public.can_view_task(task_id));

create policy photos_select on public.submission_photos
  for select to authenticated
  using (exists (
    select 1 from public.task_submissions s
    where s.id = submission_id and public.can_view_task(s.task_id)
  ));

create policy reviews_select on public.task_reviews
  for select to authenticated
  using (exists (
    select 1 from public.task_submissions s
    where s.id = submission_id and public.can_view_task(s.task_id)
  ));

-- HISTORY: solo lectura; lo escriben los triggers.
create policy history_select on public.task_history
  for select to authenticated
  using (public.can_view_task(task_id));

-- ---------------------------------------------------------------------
-- 8. GRANTS
-- ---------------------------------------------------------------------
revoke all on function public.start_task(uuid) from public, anon;
grant execute on function public.start_task(uuid) to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;
