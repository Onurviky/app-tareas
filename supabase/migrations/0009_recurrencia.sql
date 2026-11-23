-- =====================================================================
-- App Tareas — Tareas repetitivas (Fase 2)
-- Ejecutar DESPUÉS de 0001-0008 (SQL Editor → pegar y correr).
--
-- - task_templates guarda la "serie": qué tarea, a quién y la regla
--   (diaria, semanal con días, mensual con día, o cada X días).
-- - Cada repetición es una tarea normal en tasks (con su estado, entregas y
--   revisión), marcada con template_id + fecha_ocurrencia.
-- - Las repeticiones se generan el mismo día (hora de la empresa) con
--   pg_cron cada 15 minutos. Es idempotente: unique (template_id,
--   fecha_ocurrencia) + una marca de "último día generado" por serie, así
--   que una repetición borrada a mano no vuelve a aparecer.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tabla de series
-- ---------------------------------------------------------------------
-- Se puede volver a correr entera sin problemas: completa lo que falte.
do $$
begin
  if not exists (select 1 from pg_type t join pg_namespace n on n.oid = t.typnamespace
                 where t.typname = 'task_frequency' and n.nspname = 'public') then
    create type public.task_frequency as enum ('diaria', 'semanal', 'mensual', 'cada_x_dias');
  end if;
end;
$$;

create table if not exists public.task_templates (
  id               uuid primary key default gen_random_uuid(),
  org_id           uuid not null references public.organizations (id) on delete restrict,
  station_id       uuid not null references public.stations (id) on delete restrict,
  creado_por       uuid not null references public.profiles (id) on delete restrict,
  asignado_a       uuid not null references public.profiles (id) on delete restrict,
  titulo           text not null check (char_length(trim(titulo)) between 3 and 160),
  descripcion      text not null default '' check (char_length(descripcion) <= 4000),
  prioridad        public.task_priority not null default 'media',
  ubicacion        text check (ubicacion is null or char_length(ubicacion) <= 300),
  frecuencia       public.task_frequency not null,
  dias_semana      smallint[] check (dias_semana is null or dias_semana <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]), -- 1 = lunes … 7 = domingo
  dia_mes          smallint check (dia_mes between 1 and 31), -- si el mes es más corto, el último día
  intervalo_dias   smallint check (intervalo_dias between 2 and 365),
  hora_limite      time not null default '18:00',
  fecha_inicio     date not null,
  fecha_fin        date,
  pausada          boolean not null default false,
  ultima_generada  date, -- último día ya procesado (lo maneja la base)
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint regla_completa check (
       frecuencia = 'diaria'
    or (frecuencia = 'semanal' and coalesce(cardinality(dias_semana), 0) >= 1)
    or (frecuencia = 'mensual' and dia_mes is not null)
    or (frecuencia = 'cada_x_dias' and intervalo_dias is not null)
  ),
  constraint fin_despues_de_inicio check (fecha_fin is null or fecha_fin >= fecha_inicio)
);
create index if not exists task_templates_station_idx  on public.task_templates (station_id);
create index if not exists task_templates_asignado_idx on public.task_templates (asignado_a);
alter table public.task_templates enable row level security;

-- ---------------------------------------------------------------------
-- 2. Repeticiones en tasks
-- ---------------------------------------------------------------------
alter table public.tasks add column if not exists template_id uuid references public.task_templates (id) on delete set null;
alter table public.tasks add column if not exists fecha_ocurrencia date;
create unique index if not exists tasks_template_ocurrencia_key on public.tasks (template_id, fecha_ocurrencia) where template_id is not null;

-- ---------------------------------------------------------------------
-- 3. Funciones auxiliares
-- ---------------------------------------------------------------------
-- Día de hoy en la zona horaria de la empresa de la estación
create or replace function public.station_today(p_station uuid)
returns date
language sql stable security definer set search_path = public
as $$
  select (now() at time zone coalesce(
    (select c.timezone from public.stations s join public.companies c on c.id = s.company_id where s.id = p_station),
    'America/Argentina/Buenos_Aires'))::date
$$;

create or replace function public.station_timezone(p_station uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select coalesce(
    (select c.timezone from public.stations s join public.companies c on c.id = s.company_id where s.id = p_station),
    'America/Argentina/Buenos_Aires')
$$;

-- ¿La serie tiene una repetición ese día?
create or replace function public.template_occurs_on(t public.task_templates, d date)
returns boolean
language sql immutable
as $$
  select d >= t.fecha_inicio
     and (t.fecha_fin is null or d <= t.fecha_fin)
     and case t.frecuencia
           when 'diaria' then true
           when 'semanal' then extract(isodow from d)::smallint = any (t.dias_semana)
           when 'mensual' then extract(day from d)::int =
                least(t.dia_mes, extract(day from (date_trunc('month', d) + interval '1 month - 1 day'))::int)
           when 'cada_x_dias' then (d - t.fecha_inicio) % t.intervalo_dias = 0
         end
$$;

-- ¿El usuario logueado puede gestionar la serie? (mismas reglas que las tareas)
create or replace function public.can_manage_template(p_template uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.task_templates t
    where t.id = p_template
      and t.org_id = public.current_org_id()
      and t.station_id in (select public.accessible_station_ids())
      and (public.is_jefe() or (public.is_encargado() and public.is_in_my_team(t.asignado_a)))
  )
$$;

revoke execute on function public.station_today(uuid)       from public, anon;
revoke execute on function public.station_timezone(uuid)    from public, anon;
revoke execute on function public.can_manage_template(uuid) from public, anon;
grant execute on function public.station_today(uuid)        to authenticated, service_role;
grant execute on function public.station_timezone(uuid)     to authenticated, service_role;
grant execute on function public.can_manage_template(uuid)  to authenticated;

-- ---------------------------------------------------------------------
-- 4. Triggers de series
-- ---------------------------------------------------------------------
create or replace function public.validate_template()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_today date;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.org_id := public.current_org_id();
      if new.org_id is null then
        raise exception 'Tu usuario no pertenece a una empresa activa' using errcode = 'insufficient_privilege';
      end if;
      new.created_at := now();
      new.station_id := null; -- siempre la del empleado asignado
    end if;
    if new.station_id is null then
      select p.station_id into new.station_id from public.profiles p where p.id = new.asignado_a;
    end if;
  else
    if new.org_id is distinct from old.org_id or new.station_id is distinct from old.station_id
       or new.creado_por is distinct from old.creado_por or new.created_at is distinct from old.created_at then
      raise exception 'La empresa, la estación y el autor de una serie no se pueden cambiar' using errcode = 'insufficient_privilege';
    end if;
  end if;

  if not exists (
    select 1 from public.profiles
    where id = new.asignado_a and rol = 'empleado' and activo
      and org_id = new.org_id and station_id = new.station_id
  ) then
    raise exception 'La serie debe asignarse a un empleado activo de la misma estación' using errcode = 'check_violation';
  end if;

  -- Solo se guarda lo que usa la regla elegida.
  if new.frecuencia <> 'semanal' then new.dias_semana := null;
  else new.dias_semana := (select array_agg(distinct x order by x) from unnest(new.dias_semana) x);
  end if;
  if new.frecuencia <> 'mensual' then new.dia_mes := null; end if;
  if new.frecuencia <> 'cada_x_dias' then new.intervalo_dias := null; end if;

  v_today := public.station_today(new.station_id);
  if tg_op = 'INSERT' then
    -- Nunca se generan repeticiones de días pasados.
    new.ultima_generada := greatest(new.fecha_inicio, v_today) - 1;
  else
    -- La marca la maneja la base (el generador), no el usuario.
    if auth.uid() is not null and coalesce(current_setting('app.recurrence', true), '') <> 'on' then
      new.ultima_generada := old.ultima_generada;
    end if;
    -- Al reanudar no se recuperan los días que estuvo pausada.
    if old.pausada and not new.pausada then
      new.ultima_generada := greatest(coalesce(old.ultima_generada, v_today - 1), v_today - 1);
    end if;
    -- Si se cambia el inicio a una fecha futura, se respeta.
    if new.fecha_inicio is distinct from old.fecha_inicio and new.fecha_inicio > v_today then
      new.ultima_generada := new.fecha_inicio - 1;
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists task_templates_validate on public.task_templates;
create trigger task_templates_validate
  before insert or update on public.task_templates
  for each row execute function public.validate_template();

-- Editar la serie actualiza las repeticiones de hoy en adelante que todavía
-- no se empezaron ni se entregaron. Las demás quedan como están.
create or replace function public.sync_template_instances()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_tz text := public.station_timezone(new.station_id);
  v_today date := public.station_today(new.station_id);
begin
  if (new.titulo, new.descripcion, new.prioridad, new.ubicacion, new.asignado_a, new.hora_limite)
     is distinct from
     (old.titulo, old.descripcion, old.prioridad, old.ubicacion, old.asignado_a, old.hora_limite) then
    update public.tasks t
       set titulo = new.titulo,
           descripcion = new.descripcion,
           prioridad = new.prioridad,
           ubicacion = new.ubicacion,
           asignado_a = new.asignado_a,
           fecha_limite = (t.fecha_ocurrencia + new.hora_limite) at time zone v_tz
     where t.template_id = new.id
       and t.estado = 'pendiente'
       and t.fecha_ocurrencia >= v_today
       and not exists (select 1 from public.task_submissions s where s.task_id = t.id);
  end if;
  return new;
end;
$$;

drop trigger if exists task_templates_sync_instances on public.task_templates;
create trigger task_templates_sync_instances
  after update on public.task_templates
  for each row execute function public.sync_template_instances();

-- El vínculo de una tarea con su serie solo lo pone la base.
create or replace function public.protect_task_recurrence()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is null or coalesce(current_setting('app.recurrence', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.template_id := null;
    new.fecha_ocurrencia := null;
  elsif new.template_id is distinct from old.template_id or new.fecha_ocurrencia is distinct from old.fecha_ocurrencia then
    raise exception 'No se puede cambiar la serie de una tarea' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_protect_recurrence on public.tasks;
create trigger tasks_protect_recurrence
  before insert or update on public.tasks
  for each row execute function public.protect_task_recurrence();

-- ---------------------------------------------------------------------
-- 5. Generación de repeticiones
-- ---------------------------------------------------------------------
-- Genera las repeticiones pendientes de UNA serie, hasta hoy inclusive.
-- Si el job estuvo caído, recupera como máximo los últimos 7 días.
create or replace function public._generate_template(p_template uuid)
returns int
language plpgsql security definer set search_path = public
as $$
declare
  t public.task_templates;
  v_tz text;
  v_today date;
  v_from date;
  v_to date;
  d date;
  n int := 0;
begin
  -- El lock evita duplicados si dos corridas coinciden.
  select * into t from public.task_templates where id = p_template for update;
  if not found or t.pausada then
    return 0;
  end if;

  v_tz := public.station_timezone(t.station_id);
  v_today := public.station_today(t.station_id);
  v_from := greatest(t.fecha_inicio, coalesce(t.ultima_generada + 1, t.fecha_inicio), v_today - 6);
  v_to := least(v_today, coalesce(t.fecha_fin, v_today));
  if v_from > v_to then
    return 0;
  end if;

  perform set_config('app.recurrence', 'on', true);
  -- Si el empleado ya no está activo en la estación, esos días se saltean.
  if exists (
    select 1 from public.profiles p
    where p.id = t.asignado_a and p.rol = 'empleado' and p.activo and p.station_id = t.station_id
  ) then
    for d in select generate_series(v_from, v_to, interval '1 day')::date loop
      if public.template_occurs_on(t, d) then
        insert into public.tasks (titulo, descripcion, prioridad, ubicacion, fecha_limite, creado_por, asignado_a,
                                  org_id, station_id, template_id, fecha_ocurrencia)
        values (t.titulo, t.descripcion, t.prioridad, t.ubicacion, (d + t.hora_limite) at time zone v_tz,
                t.creado_por, t.asignado_a, t.org_id, t.station_id, t.id, d)
        on conflict (template_id, fecha_ocurrencia) where template_id is not null do nothing;
        if found then
          n := n + 1;
        end if;
      end if;
    end loop;
  end if;

  update public.task_templates set ultima_generada = v_to where id = t.id;
  perform set_config('app.recurrence', 'off', true);
  return n;
end;
$$;

-- Todas las series activas de cuentas activas (lo corre pg_cron).
-- Un error en una serie no frena a las demás.
create or replace function public.generate_recurring_tasks()
returns int
language plpgsql security definer set search_path = public
as $$
declare
  r record;
  n int := 0;
begin
  for r in
    select t.id
    from public.task_templates t
    join public.organizations o on o.id = t.org_id and o.activo
    where not t.pausada
      and (t.fecha_fin is null or t.fecha_fin > coalesce(t.ultima_generada, t.fecha_inicio - 1))
  loop
    begin
      n := n + public._generate_template(r.id);
    exception when others then
      raise warning 'Serie %: %', r.id, sqlerrm;
    end;
  end loop;
  return n;
end;
$$;

-- Desde la app: genera ya la repetición de hoy de una serie recién creada o reanudada.
create or replace function public.generate_template_now(p_template uuid)
returns int
language plpgsql security definer set search_path = public
as $$
begin
  if not public.can_manage_template(p_template) then
    raise exception 'No podés gestionar esta serie' using errcode = 'insufficient_privilege';
  end if;
  return public._generate_template(p_template);
end;
$$;

-- Eliminar la serie: borra las repeticiones de hoy en adelante que siguen
-- pendientes sin entregas; las que ya tienen trabajo se conservan (quedan
-- como tareas sueltas).
create or replace function public.delete_task_template(p_template uuid)
returns int
language plpgsql security definer set search_path = public
as $$
declare
  t public.task_templates;
  n int;
begin
  if not public.can_manage_template(p_template) then
    raise exception 'No podés eliminar esta serie' using errcode = 'insufficient_privilege';
  end if;
  select * into t from public.task_templates where id = p_template for update;

  delete from public.tasks k
   where k.template_id = t.id
     and k.estado = 'pendiente'
     and k.fecha_ocurrencia >= public.station_today(t.station_id)
     and not exists (select 1 from public.task_submissions s where s.task_id = k.id);
  get diagnostics n = row_count;

  perform set_config('app.recurrence', 'on', true); -- el FK desvincula las demás repeticiones
  delete from public.task_templates where id = t.id;
  perform set_config('app.recurrence', 'off', true);
  return n;
end;
$$;

revoke all on function public.template_occurs_on(public.task_templates, date) from public, anon;
revoke all on function public._generate_template(uuid) from public, anon, authenticated;
revoke all on function public.generate_recurring_tasks() from public, anon, authenticated;
revoke all on function public.generate_template_now(uuid) from public, anon;
revoke all on function public.delete_task_template(uuid) from public, anon;
revoke all on function public.validate_template() from public, anon, authenticated;
revoke all on function public.sync_template_instances() from public, anon, authenticated;
revoke all on function public.protect_task_recurrence() from public, anon, authenticated;
grant execute on function public.template_occurs_on(public.task_templates, date) to authenticated, service_role;
grant execute on function public.generate_recurring_tasks() to service_role;
grant execute on function public.generate_template_now(uuid) to authenticated;
grant execute on function public.delete_task_template(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. RLS de series: mismas reglas que las tareas. Los empleados no ven
--    las series (ven cada repetición como una tarea más).
-- ---------------------------------------------------------------------
drop policy if exists task_templates_select on public.task_templates;
drop policy if exists task_templates_insert on public.task_templates;
drop policy if exists task_templates_update on public.task_templates;
create policy task_templates_select on public.task_templates
  for select to authenticated
  using (
    org_id = (select public.current_org_id())
    and station_id in (select public.accessible_station_ids())
    and ((select public.is_jefe()) or ((select public.is_encargado()) and public.is_in_my_team(asignado_a)))
  );

create policy task_templates_insert on public.task_templates
  for insert to authenticated
  with check (
    creado_por = (select auth.uid())
    and org_id = (select public.current_org_id())
    and station_id in (select public.accessible_station_ids())
    and ((select public.is_jefe()) or ((select public.is_encargado()) and public.is_in_my_team(asignado_a)))
  );

create policy task_templates_update on public.task_templates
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
-- Sin DELETE directo: se elimina con delete_task_template().
revoke delete on public.task_templates from authenticated, anon;

-- ---------------------------------------------------------------------
-- 7. Job programado: cada 15 minutos (pg_cron)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('generar-tareas-recurrentes', '*/15 * * * *', 'select public.generate_recurring_tasks()');
  else
    raise notice 'pg_cron no está disponible: activalo en Database → Extensions y volvé a correr esta sección.';
  end if;
end;
$$;

-- Que la API (PostgREST) vea ya la tabla y las columnas nuevas.
notify pgrst, 'reload schema';
