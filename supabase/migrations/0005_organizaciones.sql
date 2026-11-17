-- =====================================================================
-- App Tareas — Multi-empresa (organizaciones)
-- Ejecutar DESPUÉS de 0001-0004 (SQL Editor → pegar y correr).
--
-- Cada empresa cliente es una organización. Toda persona y toda tarea
-- pertenece a una sola organización, y RLS garantiza que nadie vea ni
-- toque datos de otra empresa (tampoco un jefe). Una organización
-- suspendida (activo = false) deja a toda su gente sin acceso.
-- Las organizaciones se crean con service_role (scripts/org-create.mjs).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tabla de organizaciones
-- ---------------------------------------------------------------------
create table public.organizations (
  id          uuid primary key default gen_random_uuid(),
  nombre      text not null check (char_length(trim(nombre)) between 2 and 120),
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,48}$'),
  activo      boolean not null default true,
  created_at  timestamptz not null default now()
);
alter table public.organizations enable row level security;

-- Los datos que ya existían (demo) pasan a una organización "Demo".
insert into public.organizations (nombre, slug) values ('Demo', 'demo');

-- ---------------------------------------------------------------------
-- 2. org_id en personas y tareas
-- ---------------------------------------------------------------------
alter table public.profiles add column org_id uuid references public.organizations (id) on delete restrict;
alter table public.tasks    add column org_id uuid references public.organizations (id) on delete restrict;

update public.profiles set org_id = (select id from public.organizations where slug = 'demo') where org_id is null;
update public.tasks    set org_id = (select id from public.organizations where slug = 'demo') where org_id is null;
alter table public.tasks alter column org_id set not null;
-- profiles.org_id queda nullable: un autoregistro (si alguien deja el signup
-- abierto) nace inactivo y sin organización, o sea, sin ningún acceso.

create index profiles_org_idx on public.profiles (org_id);
create index tasks_org_estado_idx on public.tasks (org_id, estado);

-- ---------------------------------------------------------------------
-- 3. Funciones auxiliares con organización
-- ---------------------------------------------------------------------
-- Organización del usuario logueado (null si está inactivo o su empresa suspendida)
create or replace function public.current_org_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select p.org_id
  from public.profiles p
  join public.organizations o on o.id = p.org_id and o.activo
  where p.id = auth.uid() and p.activo
$$;

-- El rol efectivo ahora también exige una organización activa.
create or replace function public.current_user_role()
returns public.user_role
language sql stable security definer set search_path = public
as $$
  select p.rol
  from public.profiles p
  join public.organizations o on o.id = p.org_id and o.activo
  where p.id = auth.uid() and p.activo
$$;

create or replace function public.is_in_my_team(p_user uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = p_user and encargado_id = auth.uid() and rol = 'empleado'
      and org_id = public.current_org_id()
  ) and public.is_encargado()
$$;

create or replace function public.can_view_task(p_task uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.tasks t
    where t.id = p_task
      and t.org_id = public.current_org_id()
      and (
        public.is_jefe()
        or (public.is_encargado() and public.is_in_my_team(t.asignado_a))
        or (public.current_user_role() = 'empleado' and t.asignado_a = auth.uid())
      )
  )
$$;

create or replace function public.can_review_task(p_task uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.tasks t
    where t.id = p_task
      and t.org_id = public.current_org_id()
      and (public.is_jefe() or (public.is_encargado() and public.is_in_my_team(t.asignado_a)))
  )
$$;

revoke execute on function public.current_org_id() from public, anon;
grant execute on function public.current_org_id() to authenticated;

-- ---------------------------------------------------------------------
-- 4. Triggers: integridad entre organizaciones
-- ---------------------------------------------------------------------
-- Equipo: el encargado tiene que ser de la misma empresa.
create or replace function public.validate_profile()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.rol <> 'empleado' then
    new.encargado_id := null;
  end if;

  if new.encargado_id is not null and not exists (
    select 1 from public.profiles
    where id = new.encargado_id and rol = 'encargado' and activo and org_id is not distinct from new.org_id
  ) then
    raise exception 'El encargado asignado no existe, no es encargado, está inactivo o es de otra empresa'
      using errcode = 'check_violation';
  end if;

  if tg_op = 'UPDATE' and old.rol = 'encargado' and (new.rol <> 'encargado' or not new.activo) then
    update public.profiles set encargado_id = null where encargado_id = new.id;
  end if;

  return new;
end;
$$;

-- La empresa de una persona solo la cambia la administración (service_role).
create or replace function public.protect_profile_columns()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.org_id is distinct from old.org_id then
    raise exception 'No se puede cambiar la empresa de una persona' using errcode = 'insufficient_privilege';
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

-- Tareas: toman la empresa de quien las crea, el asignado debe ser de la
-- misma empresa y la empresa de una tarea no cambia nunca.
create or replace function public.validate_task()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.org_id := public.current_org_id();
    if new.org_id is null then
      raise exception 'Tu usuario no pertenece a una empresa activa' using errcode = 'insufficient_privilege';
    end if;
  end if;
  if tg_op = 'UPDATE' and new.org_id is distinct from old.org_id then
    raise exception 'No se puede cambiar la empresa de una tarea' using errcode = 'insufficient_privilege';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = new.asignado_a and rol = 'empleado' and activo and org_id = new.org_id
  ) then
    raise exception 'La tarea debe asignarse a un empleado activo de la misma empresa' using errcode = 'check_violation';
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

  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.created_at := now();
      new.updated_at := now();
    elsif new.creado_por is distinct from old.creado_por
       or new.created_at is distinct from old.created_at then
      raise exception 'El autor y la fecha de alta de una tarea no se pueden modificar'
        using errcode = 'insufficient_privilege';
    end if;
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Políticas RLS con aislamiento por empresa
-- ---------------------------------------------------------------------
create policy organizations_select on public.organizations
  for select to authenticated
  using (id = (select public.current_org_id()));

drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (
      org_id = (select public.current_org_id())
      and (
        (select public.is_jefe())
        or rol in ('jefe', 'encargado')
        or ((select public.is_encargado()) and encargado_id = (select auth.uid()))
      )
    )
  );

drop policy if exists profiles_update_jefe on public.profiles;
create policy profiles_update_jefe on public.profiles
  for update to authenticated
  using ((select public.is_jefe()) and org_id = (select public.current_org_id()))
  with check ((select public.is_jefe()) and org_id = (select public.current_org_id()));

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select to authenticated
  using (
    org_id = (select public.current_org_id())
    and (
      (select public.is_jefe())
      or ((select public.is_encargado()) and public.is_in_my_team(asignado_a))
      or ((select public.current_user_role()) = 'empleado' and asignado_a = (select auth.uid()))
    )
  );

drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks
  for insert to authenticated
  with check (
    creado_por = (select auth.uid())
    and org_id = (select public.current_org_id())
    and ((select public.is_jefe()) or ((select public.is_encargado()) and public.is_in_my_team(asignado_a)))
  );

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks
  for update to authenticated
  using (
    org_id = (select public.current_org_id())
    and ((select public.is_jefe()) or ((select public.is_encargado()) and public.is_in_my_team(asignado_a)))
  )
  with check (
    org_id = (select public.current_org_id())
    and ((select public.is_jefe()) or ((select public.is_encargado()) and public.is_in_my_team(asignado_a)))
  );

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks
  for delete to authenticated
  using ((select public.is_jefe()) and org_id = (select public.current_org_id()));

-- ---------------------------------------------------------------------
-- 6. Alta de cuentas: nombre por defecto válido aunque el email sea corto
--    (p. ej. "x@empresa.com" sin nombre fallaba por el mínimo de 2 letras).
--    Toda cuenta nueva nace inactiva y sin empresa: la activa la administración.
-- ---------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_nombre text := nullif(trim(new.raw_user_meta_data ->> 'nombre'), '');
begin
  if v_nombre is null or char_length(v_nombre) < 2 then
    v_nombre := split_part(new.email, '@', 1);
  end if;
  if char_length(coalesce(v_nombre, '')) < 2 then
    v_nombre := left(coalesce(new.email, 'Usuario nuevo'), 120);
  end if;
  insert into public.profiles (id, nombre, email, rol, encargado_id, activo, org_id)
  values (new.id, left(v_nombre, 120), new.email, 'empleado', null, false, null);
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;
