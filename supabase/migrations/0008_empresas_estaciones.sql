-- =====================================================================
-- App Tareas — Empresas y estaciones (Fase 1 multiempresa)
-- Ejecutar DESPUÉS de 0001-0007 (SQL Editor → pegar y correr).
--
-- Jerarquía: Organización (cuenta del dueño, se puede suspender)
--              └─ Empresas (companies)
--                   └─ Estaciones (stations)
-- - El jefe (dueño) ve y gestiona todas las empresas y estaciones de su
--   organización. Encargados y empleados pertenecen a UNA estación y solo
--   ven datos de esa estación.
-- - El código para sumarse pasa a ser por estación: quien se suma con
--   código cae directo en esa estación.
-- - Incluye la migración de datos: cada organización existente recibe una
--   empresa con su mismo nombre y una "Estación principal" con todo lo actual.
--   Los códigos que ya repartiste siguen funcionando.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tablas
-- ---------------------------------------------------------------------
create table public.companies (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id) on delete restrict,
  owner_id    uuid references public.profiles (id) on delete set null,
  nombre      text not null check (char_length(trim(nombre)) between 2 and 120),
  telefono    text check (telefono is null or char_length(telefono) <= 40),
  direccion   text check (direccion is null or char_length(direccion) <= 300),
  timezone    text not null default 'America/Argentina/Buenos_Aires' check (char_length(timezone) <= 64),
  created_at  timestamptz not null default now()
);
create index companies_org_idx   on public.companies (org_id);
create index companies_owner_idx on public.companies (owner_id);

create table public.stations (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references public.companies (id) on delete restrict,
  nombre        text not null check (char_length(trim(nombre)) between 2 and 120),
  telefono      text check (telefono is null or char_length(telefono) <= 40),
  direccion     text check (direccion is null or char_length(direccion) <= 300),
  codigo_union  text,
  union_activa  boolean not null default true,
  created_at    timestamptz not null default now()
);
create index stations_company_idx on public.stations (company_id);

alter table public.companies enable row level security;
alter table public.stations  enable row level security;

-- ---------------------------------------------------------------------
-- 2. Columnas nuevas
-- ---------------------------------------------------------------------
alter table public.profiles add column station_id uuid references public.stations (id) on delete restrict;
alter table public.profiles add column telefono   text check (telefono is null or char_length(telefono) <= 40);
alter table public.tasks    add column station_id uuid references public.stations (id) on delete restrict;

-- ---------------------------------------------------------------------
-- 3. Migración de datos: una empresa + "Estación principal" por organización
--    (los triggers de validación se apagan solo durante el pase de datos).
-- ---------------------------------------------------------------------
insert into public.companies (org_id, owner_id, nombre)
select o.id,
       (select p.id from public.profiles p
         where p.org_id = o.id and p.rol = 'jefe'
         order by p.activo desc, p.created_at
         limit 1),
       o.nombre
from public.organizations o
where not exists (select 1 from public.companies c where c.org_id = o.id);

insert into public.stations (company_id, nombre, codigo_union, union_activa)
select c.id, 'Estación principal', o.codigo_union, o.union_activa
from public.companies c
join public.organizations o on o.id = c.org_id
where not exists (select 1 from public.stations s where s.company_id = c.id);

alter table public.profiles disable trigger user;
update public.profiles p
   set station_id = s.id
  from public.stations s
  join public.companies c on c.id = s.company_id
 where c.org_id = p.org_id
   and p.rol <> 'jefe'
   and p.station_id is null;
alter table public.profiles enable trigger user;

alter table public.tasks disable trigger user;
update public.tasks t
   set station_id = coalesce(
         (select p.station_id from public.profiles p where p.id = t.asignado_a),
         (select s.id from public.stations s
            join public.companies c on c.id = s.company_id
           where c.org_id = t.org_id
           order by s.created_at
           limit 1))
 where t.station_id is null;
alter table public.tasks enable trigger user;

alter table public.tasks alter column station_id set not null;

create index profiles_station_idx        on public.profiles (station_id) where station_id is not null;
create index tasks_station_estado_idx    on public.tasks (station_id, estado);
create index tasks_station_created_idx   on public.tasks (station_id, created_at desc);

-- ---------------------------------------------------------------------
-- 4. Código para sumarse: ahora vive en la estación
-- ---------------------------------------------------------------------
-- security definer: es el default de stations.codigo_union y el dueño crea
-- estaciones con su sesión (no puede leer los códigos ajenos, la función sí).
-- Solo devuelve un código al azar que no exista: no expone datos.
create or replace function public.gen_codigo_union()
returns text
language plpgsql volatile security definer
set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea;
  out text := '';
  i int;
begin
  loop
    bytes := uuid_send(gen_random_uuid()) || uuid_send(gen_random_uuid());
    out := '';
    for i in 0..7 loop
      out := out || substr(alphabet, (get_byte(bytes, i) % 31) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.stations where codigo_union = out);
  end loop;
  return out;
end;
$$;
revoke all on function public.gen_codigo_union() from public, anon;
grant execute on function public.gen_codigo_union() to authenticated;

update public.stations set codigo_union = public.gen_codigo_union() where codigo_union is null;
alter table public.stations alter column codigo_union set not null;
alter table public.stations alter column codigo_union set default public.gen_codigo_union();
alter table public.stations add constraint stations_codigo_union_key unique (codigo_union);
alter table public.stations add constraint stations_codigo_union_format check (codigo_union ~ '^[A-HJKMNP-Z2-9]{8}$');

drop function if exists public.get_codigo_union();
drop function if exists public.regenerar_codigo_union();
drop function if exists public.set_union_activa(boolean);
alter table public.organizations drop column if exists codigo_union;
alter table public.organizations drop column if exists union_activa;

-- ---------------------------------------------------------------------
-- 5. Funciones auxiliares (security definer → sin recursión en RLS)
-- ---------------------------------------------------------------------
-- Estación del usuario logueado (null para el jefe o sin acceso)
create or replace function public.current_station_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select p.station_id
  from public.profiles p
  join public.organizations o on o.id = p.org_id and o.activo
  where p.id = auth.uid() and p.activo
$$;

-- Empresa de la estación del usuario logueado
create or replace function public.current_company_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select s.company_id from public.stations s where s.id = public.current_station_id()
$$;

-- Estaciones a las que el usuario logueado tiene acceso:
-- el jefe, todas las de su organización; el resto, solo la suya.
create or replace function public.accessible_station_ids()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select s.id
  from public.stations s
  join public.companies c on c.id = s.company_id
  where c.org_id = public.current_org_id()
    and (public.is_jefe() or s.id = public.current_station_id())
$$;

create or replace function public.can_access_station(p_station uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(p_station in (select public.accessible_station_ids()), false)
$$;

-- ¿La empresa es de la organización del jefe logueado?
create or replace function public.owns_company(p_company uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_jefe() and exists (
    select 1 from public.companies c where c.id = p_company and c.org_id = public.current_org_id()
  )
$$;

-- Equipo: además, el empleado tiene que estar en la misma estación.
create or replace function public.is_in_my_team(p_user uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = p_user and encargado_id = auth.uid() and rol = 'empleado'
      and org_id = public.current_org_id()
      and station_id = public.current_station_id()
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
      and t.station_id in (select public.accessible_station_ids())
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
      and t.station_id in (select public.accessible_station_ids())
      and (public.is_jefe() or (public.is_encargado() and public.is_in_my_team(t.asignado_a)))
  )
$$;

revoke execute on function public.current_station_id()       from public, anon;
revoke execute on function public.current_company_id()       from public, anon;
revoke execute on function public.accessible_station_ids()   from public, anon;
revoke execute on function public.can_access_station(uuid)   from public, anon;
revoke execute on function public.owns_company(uuid)         from public, anon;
grant execute on function public.current_station_id()        to authenticated;
grant execute on function public.current_company_id()        to authenticated;
grant execute on function public.accessible_station_ids()    to authenticated;
grant execute on function public.can_access_station(uuid)    to authenticated;
grant execute on function public.owns_company(uuid)          to authenticated;

-- ---------------------------------------------------------------------
-- 6. Triggers de integridad
-- ---------------------------------------------------------------------
-- 6.1 Empresas: la organización y el dueño los pone el servidor.
create or replace function public.validate_company()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is not null then
    if tg_op = 'INSERT' then
      new.org_id := public.current_org_id();
      new.owner_id := auth.uid();
      new.created_at := now();
      if new.org_id is null then
        raise exception 'Tu usuario no pertenece a una cuenta activa' using errcode = 'insufficient_privilege';
      end if;
    elsif new.org_id is distinct from old.org_id or new.owner_id is distinct from old.owner_id then
      raise exception 'No se puede cambiar la cuenta ni el dueño de una empresa' using errcode = 'insufficient_privilege';
    end if;
  end if;
  return new;
end;
$$;

create trigger companies_validate
  before insert or update on public.companies
  for each row execute function public.validate_company();

-- 6.2 Estaciones: no se mudan de empresa.
create or replace function public.validate_station()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.company_id is distinct from old.company_id then
    raise exception 'Una estación no se puede pasar a otra empresa' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'INSERT' and auth.uid() is not null then
    new.created_at := now();
  end if;
  return new;
end;
$$;

create trigger stations_validate
  before insert or update on public.stations
  for each row execute function public.validate_station();

-- 6.3 Personas: estación obligatoria para encargados y empleados activos,
--     de la misma organización; el equipo tiene que ser de la misma estación.
create or replace function public.validate_profile()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.rol <> 'empleado' then
    new.encargado_id := null;
  end if;
  if new.rol = 'jefe' then
    new.station_id := null;
  end if;

  -- Si cambia de estación y no se eligió un equipo nuevo, queda sin equipo.
  if tg_op = 'UPDATE' and new.station_id is distinct from old.station_id
     and new.encargado_id is not distinct from old.encargado_id then
    new.encargado_id := null;
  end if;

  if new.station_id is not null and not exists (
    select 1 from public.stations s
    join public.companies c on c.id = s.company_id
    where s.id = new.station_id and c.org_id is not distinct from new.org_id
  ) then
    raise exception 'La estación no existe o es de otra cuenta' using errcode = 'check_violation';
  end if;

  if new.activo and new.rol <> 'jefe' and new.org_id is not null and new.station_id is null then
    raise exception 'Los encargados y empleados tienen que pertenecer a una estación' using errcode = 'check_violation';
  end if;

  if new.encargado_id is not null and not exists (
    select 1 from public.profiles
    where id = new.encargado_id and rol = 'encargado' and activo
      and org_id is not distinct from new.org_id
      and station_id is not distinct from new.station_id
  ) then
    raise exception 'El encargado asignado no existe, no es encargado, está inactivo o es de otra estación'
      using errcode = 'check_violation';
  end if;

  if tg_op = 'UPDATE' and old.rol = 'encargado'
     and (new.rol <> 'encargado' or not new.activo or new.station_id is distinct from old.station_id) then
    update public.profiles set encargado_id = null where encargado_id = new.id;
  end if;

  return new;
end;
$$;

-- 6.4 Solo el jefe cambia rol / equipo / estación / activo / email.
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
    or new.station_id is distinct from old.station_id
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

-- 6.5 Tareas: la estación se toma del empleado asignado y no cambia nunca.
--     Reasignar solo a empleados activos de la misma estación.
create or replace function public.validate_task()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.org_id := public.current_org_id();
      if new.org_id is null then
        raise exception 'Tu usuario no pertenece a una empresa activa' using errcode = 'insufficient_privilege';
      end if;
      new.station_id := null; -- siempre la del empleado asignado
    end if;
    if new.station_id is null then
      select p.station_id into new.station_id from public.profiles p where p.id = new.asignado_a;
    end if;
  else
    if new.org_id is distinct from old.org_id then
      raise exception 'No se puede cambiar la empresa de una tarea' using errcode = 'insufficient_privilege';
    end if;
    if new.station_id is distinct from old.station_id then
      raise exception 'No se puede cambiar la estación de una tarea' using errcode = 'insufficient_privilege';
    end if;
  end if;

  if not exists (
    select 1 from public.stations s
    join public.companies c on c.id = s.company_id
    where s.id = new.station_id and c.org_id = new.org_id
  ) then
    raise exception 'La persona asignada no tiene una estación válida' using errcode = 'check_violation';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = new.asignado_a and rol = 'empleado' and activo and org_id = new.org_id
  ) then
    raise exception 'La tarea debe asignarse a un empleado activo de la misma empresa' using errcode = 'check_violation';
  end if;

  if (tg_op = 'INSERT' or new.asignado_a is distinct from old.asignado_a) and not exists (
    select 1 from public.profiles where id = new.asignado_a and station_id = new.station_id
  ) then
    raise exception 'Solo podés asignar la tarea a alguien de la misma estación' using errcode = 'check_violation';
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
-- 7. Políticas RLS
-- ---------------------------------------------------------------------
-- EMPRESAS: el jefe ve y edita las de su cuenta; el resto solo lee la suya.
create policy companies_select on public.companies
  for select to authenticated
  using (
    org_id = (select public.current_org_id())
    and ((select public.is_jefe()) or id = (select public.current_company_id()))
  );

create policy companies_insert on public.companies
  for insert to authenticated
  with check ((select public.is_jefe()) and org_id = (select public.current_org_id()));

create policy companies_update on public.companies
  for update to authenticated
  using ((select public.is_jefe()) and org_id = (select public.current_org_id()))
  with check ((select public.is_jefe()) and org_id = (select public.current_org_id()));
-- Sin DELETE: las empresas no se borran desde la app.

revoke insert, update, delete on public.companies from authenticated, anon;
grant insert (nombre, telefono, direccion, timezone) on public.companies to authenticated;
grant update (nombre, telefono, direccion, timezone) on public.companies to authenticated;

-- ESTACIONES: el jefe las gestiona; el resto solo lee la suya.
-- El código para sumarse no se lee directo (se usa get_codigo_union).
-- Se evalúa sobre las columnas de la fila (no con accessible_station_ids()) para
-- que "insert ... returning" vea la estación recién creada en la misma sentencia.
create policy stations_select on public.stations
  for select to authenticated
  using (public.owns_company(company_id) or id = (select public.current_station_id()));

create policy stations_insert on public.stations
  for insert to authenticated
  with check (public.owns_company(company_id));

create policy stations_update on public.stations
  for update to authenticated
  using (public.owns_company(company_id))
  with check (public.owns_company(company_id));

revoke select, insert, update, delete on public.stations from authenticated, anon;
grant select (id, company_id, nombre, telefono, direccion, created_at) on public.stations to authenticated;
grant insert (company_id, nombre, telefono, direccion) on public.stations to authenticated;
grant update (nombre, telefono, direccion) on public.stations to authenticated;

-- PERSONAS: cada uno se ve a sí mismo; todos ven a los jefes de su cuenta;
-- en la estación se ven los encargados y el encargado ve a su equipo;
-- el jefe ve a todos los de su cuenta.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (
      org_id = (select public.current_org_id())
      and (
        (select public.is_jefe())
        or rol = 'jefe'
        or (
          station_id = (select public.current_station_id())
          and (rol = 'encargado' or ((select public.is_encargado()) and encargado_id = (select auth.uid())))
        )
      )
    )
  );

-- TAREAS: misma lógica por rol, siempre dentro de las estaciones accesibles.
drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select to authenticated
  using (
    org_id = (select public.current_org_id())
    and station_id in (select public.accessible_station_ids())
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
    and station_id in (select public.accessible_station_ids())
    and ((select public.is_jefe()) or ((select public.is_encargado()) and public.is_in_my_team(asignado_a)))
  );

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks
  for update to authenticated
  using (
    org_id = (select public.current_org_id())
    and station_id in (select public.accessible_station_ids())
    and ((select public.is_jefe()) or ((select public.is_encargado()) and public.is_in_my_team(asignado_a)))
  )
  with check (
    org_id = (select public.current_org_id())
    and station_id in (select public.accessible_station_ids())
    and ((select public.is_jefe()) or ((select public.is_encargado()) and public.is_in_my_team(asignado_a)))
  );

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks
  for delete to authenticated
  using (
    (select public.is_jefe())
    and org_id = (select public.current_org_id())
    and station_id in (select public.accessible_station_ids())
  );

-- ---------------------------------------------------------------------
-- 8. Código de cada estación (solo el jefe)
-- ---------------------------------------------------------------------
create or replace function public.get_codigo_union(p_station uuid)
returns table (codigo text, activo boolean)
language sql stable security definer set search_path = public
as $$
  select s.codigo_union, s.union_activa
  from public.stations s
  where s.id = p_station and public.owns_company(s.company_id)
$$;

create or replace function public.regenerar_codigo_union(p_station uuid)
returns text
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_code text;
begin
  if not exists (select 1 from public.stations s where s.id = p_station and public.owns_company(s.company_id)) then
    raise exception 'Solo el jefe puede cambiar el código de esta estación' using errcode = 'insufficient_privilege';
  end if;
  v_code := public.gen_codigo_union();
  update public.stations set codigo_union = v_code where id = p_station;
  return v_code;
end;
$$;

create or replace function public.set_union_activa(p_station uuid, p_activa boolean)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.stations s where s.id = p_station and public.owns_company(s.company_id)) then
    raise exception 'Solo el jefe puede cambiar esta opción' using errcode = 'insufficient_privilege';
  end if;
  update public.stations set union_activa = p_activa where id = p_station;
  return p_activa;
end;
$$;

revoke all on function public.get_codigo_union(uuid) from public, anon;
revoke all on function public.regenerar_codigo_union(uuid) from public, anon;
revoke all on function public.set_union_activa(uuid, boolean) from public, anon;
grant execute on function public.get_codigo_union(uuid) to authenticated;
grant execute on function public.regenerar_codigo_union(uuid) to authenticated;
grant execute on function public.set_union_activa(uuid, boolean) to authenticated;
