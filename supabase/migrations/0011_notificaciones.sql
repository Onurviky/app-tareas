-- =====================================================================
-- App Tareas — Notificaciones (Fase 3)
-- Ejecutar DESPUÉS de 0001-0010 (SQL Editor → pegar y correr).
-- Se puede volver a correr entera sin problemas: completa lo que falte.
--
-- - notifications: avisos in-app de cada persona (en vivo con Realtime).
-- - notification_deliveries: cola de salida por canal (email hoy; push y
--   WhatsApp después). Los triggers solo encolan; la app envía.
-- - notification_preferences: qué canales quiere recibir cada persona.
-- - Avisos: tarea asignada (también repeticiones), tarea creada/reasignada
--   en la estación (a los encargados), entrega para revisar, resultado de
--   la revisión, tarea por vencer (2 h antes) y tarea vencida.
-- - Jobs: pg_cron revisa vencimientos cada 15 min; si configurás la URL de
--   la app (configure_notifications), pg_net la llama cada minuto para
--   mandar los emails pendientes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tablas
-- ---------------------------------------------------------------------
create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles (id) on delete cascade,
  station_id  uuid references public.stations (id) on delete cascade,
  task_id     uuid references public.tasks (id) on delete cascade,
  tipo        text not null check (tipo in (
                'tarea_asignada', 'tarea_creada', 'tarea_reasignada', 'entrega_para_revisar',
                'entrega_aprobada', 'entrega_rechazada', 'tarea_por_vencer', 'tarea_vencida')),
  titulo      text not null,
  cuerpo      text not null default '',
  leida_at    timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists notifications_user_idx on public.notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on public.notifications (user_id) where leida_at is null;
create index if not exists notifications_task_idx on public.notifications (task_id);

create table if not exists public.notification_preferences (
  user_id     uuid primary key references public.profiles (id) on delete cascade,
  email       boolean not null default true,
  push        boolean not null default false,
  whatsapp    boolean not null default false,
  updated_at  timestamptz not null default now()
);

create table if not exists public.notification_deliveries (
  id               bigint generated always as identity primary key,
  notification_id  uuid not null references public.notifications (id) on delete cascade,
  canal            text not null check (canal in ('email', 'push', 'whatsapp')),
  estado           text not null default 'pendiente' check (estado in ('pendiente', 'enviando', 'enviado', 'error', 'omitido')),
  intentos         int not null default 0,
  error            text,
  enviar_despues   timestamptz not null default now(),
  enviado_at       timestamptz,
  updated_at       timestamptz not null default now(),
  created_at       timestamptz not null default now(),
  unique (notification_id, canal)
);
create index if not exists deliveries_pending_idx on public.notification_deliveries (enviar_despues) where estado in ('pendiente', 'enviando');

alter table public.notifications            enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.notification_deliveries  enable row level security;

-- Marcas para no repetir los avisos de vencimiento.
alter table public.tasks add column if not exists aviso_proximo_at timestamptz;
alter table public.tasks add column if not exists aviso_vencida_at timestamptz;

-- Las tareas que ya estaban vencidas o por vencer al instalar esto no
-- disparan una ola de avisos viejos.
update public.tasks set aviso_vencida_at = now()
 where aviso_vencida_at is null and fecha_limite is not null and fecha_limite < now();
update public.tasks set aviso_proximo_at = now()
 where aviso_proximo_at is null and fecha_limite is not null and fecha_limite < now() + interval '2 hours';

-- ---------------------------------------------------------------------
-- 2. Encolar un aviso
-- ---------------------------------------------------------------------
-- Crea el aviso in-app y su envío por cada canal que la persona tenga
-- activado. No avisa a quien hizo la acción ni a personas inactivas.
create or replace function public.notify(
  p_user uuid, p_tipo text, p_task uuid, p_titulo text, p_cuerpo text default ''
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_id uuid;
  v_station uuid;
  v_pref public.notification_preferences;
begin
  if p_user is null or p_user = auth.uid() then
    return null;
  end if;
  if not exists (select 1 from public.profiles where id = p_user and activo) then
    return null;
  end if;
  select station_id into v_station from public.tasks where id = p_task;

  insert into public.notifications (user_id, station_id, task_id, tipo, titulo, cuerpo)
  values (p_user, v_station, p_task, p_tipo, left(p_titulo, 200), left(coalesce(p_cuerpo, ''), 500))
  returning id into v_id;

  select * into v_pref from public.notification_preferences where user_id = p_user;
  if coalesce(v_pref.email, true) then
    insert into public.notification_deliveries (notification_id, canal) values (v_id, 'email') on conflict do nothing;
  end if;
  if coalesce(v_pref.whatsapp, false) then
    insert into public.notification_deliveries (notification_id, canal) values (v_id, 'whatsapp') on conflict do nothing;
  end if;
  if coalesce(v_pref.push, false) then
    insert into public.notification_deliveries (notification_id, canal) values (v_id, 'push') on conflict do nothing;
  end if;
  return v_id;
end;
$$;

-- Encargados activos de una estación
create or replace function public.station_managers(p_station uuid)
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select id from public.profiles where station_id = p_station and rol = 'encargado' and activo
$$;

-- "lun 24/11 18:00" en la hora de la estación
create or replace function public.fmt_deadline(p_ts timestamptz, p_station uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select case when p_ts is null then null
    else to_char(p_ts at time zone public.station_timezone(p_station), 'DD/MM HH24:MI') end
$$;

create or replace function public.person_name(p_user uuid)
returns text
language sql stable security definer set search_path = public
as $$ select coalesce((select nombre from public.profiles where id = p_user), 'Alguien') $$;

-- ---------------------------------------------------------------------
-- 3. Triggers que generan avisos
-- ---------------------------------------------------------------------
create or replace function public.notify_task_changes()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_actor uuid := coalesce(auth.uid(), new.creado_por);
  v_vence text := public.fmt_deadline(new.fecha_limite, new.station_id);
  v_m uuid;
begin
  if tg_op = 'INSERT' then
    perform public.notify(
      new.asignado_a, 'tarea_asignada', new.id,
      'Nueva tarea: ' || new.titulo,
      case when v_vence is not null then 'Vence ' || v_vence || '. ' else '' end
        || 'Te la asignó ' || public.person_name(new.creado_por) || '.');
    -- A los encargados de la estación (salvo las repeticiones diarias de
    -- una serie, que ya conocen: no llenarles la bandeja).
    if new.template_id is null then
      for v_m in select public.station_managers(new.station_id) loop
        if v_m <> v_actor then
          perform public.notify(v_m, 'tarea_creada', new.id,
            'Tarea nueva en tu estación: ' || new.titulo,
            public.person_name(v_actor) || ' se la asignó a ' || public.person_name(new.asignado_a) || '.');
        end if;
      end loop;
    end if;
    return new;
  end if;

  -- UPDATE
  if new.asignado_a is distinct from old.asignado_a then
    perform public.notify(
      new.asignado_a, 'tarea_asignada', new.id,
      'Nueva tarea: ' || new.titulo,
      case when v_vence is not null then 'Vence ' || v_vence || '. ' else '' end
        || 'Te la asignó ' || public.person_name(v_actor) || '.');
    for v_m in select public.station_managers(new.station_id) loop
      if v_m <> v_actor then
        perform public.notify(v_m, 'tarea_reasignada', new.id,
          'Tarea reasignada: ' || new.titulo,
          'Ahora la tiene ' || public.person_name(new.asignado_a) || ' (antes ' || public.person_name(old.asignado_a) || ').');
      end if;
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_notify on public.tasks;
create trigger tasks_notify
  after insert or update of asignado_a on public.tasks
  for each row execute function public.notify_task_changes();

-- Si cambia la fecha límite, se vuelven a avisar los vencimientos.
create or replace function public.reset_due_alerts()
returns trigger
language plpgsql
as $$
begin
  if new.fecha_limite is distinct from old.fecha_limite then
    new.aviso_proximo_at := case when new.fecha_limite is not null and new.fecha_limite < now() + interval '2 hours' then now() end;
    new.aviso_vencida_at := case when new.fecha_limite is not null and new.fecha_limite < now() then now() end;
  end if;
  return new;
end;
$$;

drop trigger if exists tasks_reset_due_alerts on public.tasks;
create trigger tasks_reset_due_alerts
  before update of fecha_limite on public.tasks
  for each row execute function public.reset_due_alerts();

-- Entrega nueva → a quien la revisa (el encargado del equipo; si el
-- empleado no tiene equipo, a los jefes de la cuenta).
create or replace function public.notify_submission()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  t public.tasks;
  v_enc uuid;
  v_j uuid;
begin
  select * into t from public.tasks where id = new.task_id;
  select encargado_id into v_enc from public.profiles where id = t.asignado_a;
  if v_enc is not null then
    perform public.notify(v_enc, 'entrega_para_revisar', t.id,
      'Para revisar: ' || t.titulo, public.person_name(new.empleado_id) || ' entregó el trabajo. Revisalo y aprobalo o pedí cambios.');
  else
    for v_j in select id from public.profiles where org_id = t.org_id and rol = 'jefe' and activo loop
      perform public.notify(v_j, 'entrega_para_revisar', t.id,
        'Para revisar: ' || t.titulo, public.person_name(new.empleado_id) || ' entregó el trabajo (no tiene encargado asignado).');
    end loop;
  end if;
  return new;
end;
$$;

drop trigger if exists task_submissions_notify on public.task_submissions;
create trigger task_submissions_notify
  after insert on public.task_submissions
  for each row execute function public.notify_submission();

-- Revisión → al empleado
create or replace function public.notify_review()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  t public.tasks;
begin
  select k.* into t from public.tasks k join public.task_submissions s on s.task_id = k.id where s.id = new.submission_id;
  if new.resultado = 'aprobada' then
    perform public.notify(t.asignado_a, 'entrega_aprobada', t.id, 'Aprobada: ' || t.titulo,
      public.person_name(new.revisor_id) || ' aprobó tu trabajo.');
  else
    perform public.notify(t.asignado_a, 'entrega_rechazada', t.id, 'Te pidieron cambios: ' || t.titulo,
      coalesce(new.motivo, ''));
  end if;
  return new;
end;
$$;

drop trigger if exists task_reviews_notify on public.task_reviews;
create trigger task_reviews_notify
  after insert on public.task_reviews
  for each row execute function public.notify_review();

-- ---------------------------------------------------------------------
-- 4. Vencimientos (lo corre pg_cron cada 15 minutos)
-- ---------------------------------------------------------------------
create or replace function public.check_due_tasks()
returns int
language plpgsql security definer set search_path = public
as $$
declare
  t record;
  v_m uuid;
  n int := 0;
begin
  -- Por vencer: en las próximas 2 horas y todavía sin entregar.
  for t in
    update public.tasks k set aviso_proximo_at = now()
     where k.aviso_proximo_at is null
       and k.estado in ('pendiente', 'en_progreso', 'rechazada')
       and k.fecha_limite between now() and now() + interval '2 hours'
       and exists (select 1 from public.profiles p where p.id = k.asignado_a and p.activo and p.rol = 'empleado')
    returning k.id, k.titulo, k.asignado_a, k.station_id, k.fecha_limite
  loop
    perform public.notify(t.asignado_a, 'tarea_por_vencer', t.id, 'Vence pronto: ' || t.titulo,
      'Vence ' || public.fmt_deadline(t.fecha_limite, t.station_id) || '. Si ya la hiciste, entregala desde la app.');
    n := n + 1;
  end loop;

  -- Vencidas sin completar: al empleado y a los encargados de la estación.
  for t in
    update public.tasks k set aviso_vencida_at = now(), aviso_proximo_at = coalesce(k.aviso_proximo_at, now())
     where k.aviso_vencida_at is null
       and k.estado in ('pendiente', 'en_progreso', 'rechazada')
       and k.fecha_limite < now()
       -- (las de empleados dados de baja no se avisan: el validador de tareas las rechazaría)
       and exists (select 1 from public.profiles p where p.id = k.asignado_a and p.activo and p.rol = 'empleado')
    returning k.id, k.titulo, k.asignado_a, k.station_id, k.fecha_limite
  loop
    perform public.notify(t.asignado_a, 'tarea_vencida', t.id, 'Tarea vencida: ' || t.titulo,
      'Venció ' || public.fmt_deadline(t.fecha_limite, t.station_id) || '. Entregala lo antes posible.');
    for v_m in select public.station_managers(t.station_id) loop
      perform public.notify(v_m, 'tarea_vencida', t.id, 'Vencida sin completar: ' || t.titulo,
        public.person_name(t.asignado_a) || ' no la entregó a tiempo (venció ' || public.fmt_deadline(t.fecha_limite, t.station_id) || ').');
    end loop;
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Cola de envío (la usa la app con service_role)
-- ---------------------------------------------------------------------
-- Toma un lote de envíos pendientes y los marca "enviando" (dos procesos
-- a la vez no toman el mismo). Los que quedaron colgados más de 10 min
-- se reintentan.
create or replace function public.claim_notification_deliveries(p_canal text, p_limit int default 50)
returns table (
  delivery_id bigint, intentos int, email text, nombre text, telefono text,
  tipo text, titulo text, cuerpo text, task_id uuid
)
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
begin
  return query
  with picked as (
    select d.id
      from public.notification_deliveries d
     where d.canal = p_canal
       and ((d.estado = 'pendiente' and d.enviar_despues <= now())
         or (d.estado = 'enviando' and d.updated_at < now() - interval '10 minutes'))
     order by d.enviar_despues
     limit p_limit
     for update skip locked
  ), upd as (
    update public.notification_deliveries d
       set estado = 'enviando', intentos = d.intentos + 1, updated_at = now()
      from picked where d.id = picked.id
    returning d.id, d.intentos, d.notification_id
  )
  select upd.id, upd.intentos, p.email, p.nombre, p.telefono, n.tipo, n.titulo, n.cuerpo, n.task_id
    from upd
    join public.notifications n on n.id = upd.notification_id
    join public.profiles p on p.id = n.user_id;
end;
$$;

-- Resultado de un envío. Si falló, se reintenta hasta 3 veces (5 y 10 min).
create or replace function public.finish_notification_delivery(p_id bigint, p_estado text, p_error text default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update public.notification_deliveries d
     set estado = case
                    when p_estado = 'error' and d.intentos < 3 then 'pendiente'
                    else p_estado
                  end,
         enviar_despues = case when p_estado = 'error' then now() + make_interval(mins => 5 * d.intentos) else d.enviar_despues end,
         error = left(p_error, 500),
         enviado_at = case when p_estado = 'enviado' then now() else d.enviado_at end,
         updated_at = now()
   where d.id = p_id;
end;
$$;

-- Configuración del envío automático (URL de la app + secreto). Solo se
-- guarda acá, fuera de la API pública.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create table if not exists private.app_config (key text primary key, value text not null);

create or replace function public.configure_notifications(p_url text, p_secret text)
returns text
language plpgsql security definer set search_path = public
as $$
begin
  insert into private.app_config (key, value) values ('notif_url', p_url)
    on conflict (key) do update set value = excluded.value;
  insert into private.app_config (key, value) values ('notif_secret', p_secret)
    on conflict (key) do update set value = excluded.value;
  return 'Listo: la base va a llamar a ' || p_url || ' cada minuto si hay avisos para enviar.';
end;
$$;

-- Si hay envíos pendientes, le avisa a la app (pg_net) para que los mande.
create or replace function public.dispatch_notifications()
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_url text := (select value from private.app_config where key = 'notif_url');
  v_secret text := (select value from private.app_config where key = 'notif_secret');
begin
  if v_url is null or v_secret is null then
    return;
  end if;
  if not exists (
    select 1 from public.notification_deliveries
     where (estado = 'pendiente' and enviar_despues <= now())
        or (estado = 'enviando' and updated_at < now() - interval '10 minutes')
  ) then
    return;
  end if;
  execute 'select net.http_post(url := $1, body := ''{}''::jsonb, headers := jsonb_build_object(''Authorization'', ''Bearer '' || $2, ''Content-Type'', ''application/json''))'
    using v_url, v_secret;
end;
$$;

revoke all on function public.notify(uuid, text, uuid, text, text) from public, anon, authenticated;
revoke all on function public.station_managers(uuid) from public, anon, authenticated;
revoke all on function public.fmt_deadline(timestamptz, uuid) from public, anon, authenticated;
revoke all on function public.person_name(uuid) from public, anon, authenticated;
revoke all on function public.notify_task_changes() from public, anon, authenticated;
revoke all on function public.notify_submission() from public, anon, authenticated;
revoke all on function public.notify_review() from public, anon, authenticated;
revoke all on function public.check_due_tasks() from public, anon, authenticated;
revoke all on function public.claim_notification_deliveries(text, int) from public, anon, authenticated;
revoke all on function public.finish_notification_delivery(bigint, text, text) from public, anon, authenticated;
revoke all on function public.configure_notifications(text, text) from public, anon, authenticated;
revoke all on function public.dispatch_notifications() from public, anon, authenticated;
grant execute on function public.check_due_tasks() to service_role;
grant execute on function public.claim_notification_deliveries(text, int) to service_role;
grant execute on function public.finish_notification_delivery(bigint, text, text) to service_role;

-- ---------------------------------------------------------------------
-- 6. RLS: cada uno ve y marca como leídos solo sus avisos; la cola de
--    envíos no es accesible desde la app (solo service_role).
-- ---------------------------------------------------------------------
drop policy if exists notifications_select on public.notifications;
drop policy if exists notifications_update on public.notifications;
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke insert, update, delete on public.notifications from authenticated, anon;
grant update (leida_at) on public.notifications to authenticated;

drop policy if exists notification_preferences_select on public.notification_preferences;
drop policy if exists notification_preferences_insert on public.notification_preferences;
drop policy if exists notification_preferences_update on public.notification_preferences;
create policy notification_preferences_select on public.notification_preferences for select to authenticated
  using (user_id = (select auth.uid()));
create policy notification_preferences_insert on public.notification_preferences for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy notification_preferences_update on public.notification_preferences for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

revoke all on public.notification_deliveries from authenticated, anon;

-- ---------------------------------------------------------------------
-- 7. Realtime: la campanita se actualiza al instante
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notifications') then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Jobs programados
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('avisos-vencimientos', '*/15 * * * *', 'select public.check_due_tasks()');
    if exists (select 1 from pg_available_extensions where name = 'pg_net') then
      create extension if not exists pg_net;
      perform cron.schedule('enviar-notificaciones', '* * * * *', 'select public.dispatch_notifications()');
    else
      raise notice 'pg_net no está disponible: activalo en Database → Extensions para el envío automático de emails.';
    end if;
  else
    raise notice 'pg_cron no está disponible: activalo en Database → Extensions y volvé a correr esta sección.';
  end if;
end;
$$;

notify pgrst, 'reload schema';
