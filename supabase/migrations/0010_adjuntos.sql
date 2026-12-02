-- =====================================================================
-- App Tareas — Archivos adjuntos y biblioteca (Fase 4)
-- Ejecutar DESPUÉS de 0001-0009 (SQL Editor → pegar y correr).
-- Se puede volver a correr entera sin problemas: completa lo que falte.
--
-- - Bucket privado "adjuntos" (máx. 20 MB; PDF, imágenes, Office, texto).
--   Ruta de cada archivo: <station_id>/<uuid>.<ext>. Solo signed URLs.
-- - files: cada archivo subido. Los de la biblioteca de la estación tienen
--   en_biblioteca = true; los subidos directo en una tarea, false.
-- - file_folders: carpetas (anidables) de la biblioteca.
-- - task_attachments / template_attachments: qué archivos lleva cada tarea
--   o serie (los de la serie se copian a cada repetición).
-- - Dueño y encargados de la estación gestionan; el empleado solo ve y
--   descarga los adjuntos de sus tareas.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Bucket
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'adjuntos', 'adjuntos', false, 20971520, -- 20 MB
  array[
    'application/pdf',
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.oasis.opendocument.text',
    'application/vnd.oasis.opendocument.spreadsheet',
    'text/plain', 'text/csv'
  ]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------
-- 2. Tablas
-- ---------------------------------------------------------------------
create table if not exists public.file_folders (
  id          uuid primary key default gen_random_uuid(),
  station_id  uuid not null references public.stations (id) on delete restrict,
  parent_id   uuid references public.file_folders (id) on delete restrict, -- solo se borran carpetas vacías
  nombre      text not null check (char_length(trim(nombre)) between 1 and 80 and nombre !~ '[/\\]'),
  creado_por  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);
create unique index if not exists file_folders_nombre_key
  on public.file_folders (station_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(trim(nombre)));
create index if not exists file_folders_parent_idx on public.file_folders (parent_id);

create table if not exists public.files (
  id             uuid primary key default gen_random_uuid(),
  station_id     uuid not null references public.stations (id) on delete restrict,
  folder_id      uuid references public.file_folders (id) on delete restrict,
  nombre         text not null check (char_length(trim(nombre)) between 1 and 200),
  storage_path   text not null unique,
  tipo           text not null,
  tamano         bigint not null check (tamano > 0 and tamano <= 20971520),
  subido_por     uuid references public.profiles (id) on delete set null,
  en_biblioteca  boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists files_station_folder_idx on public.files (station_id, folder_id) where en_biblioteca;

create table if not exists public.task_attachments (
  task_id       uuid not null references public.tasks (id) on delete cascade,
  file_id       uuid not null references public.files (id) on delete cascade,
  agregado_por  uuid references public.profiles (id) on delete set null,
  created_at    timestamptz not null default now(),
  primary key (task_id, file_id)
);
create index if not exists task_attachments_file_idx on public.task_attachments (file_id);

create table if not exists public.template_attachments (
  template_id  uuid not null references public.task_templates (id) on delete cascade,
  file_id      uuid not null references public.files (id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (template_id, file_id)
);
create index if not exists template_attachments_file_idx on public.template_attachments (file_id);

alter table public.file_folders         enable row level security;
alter table public.files                enable row level security;
alter table public.task_attachments     enable row level security;
alter table public.template_attachments enable row level security;

-- ---------------------------------------------------------------------
-- 3. Funciones auxiliares
-- ---------------------------------------------------------------------
-- ¿El usuario gestiona la estación? (dueño, o encargado de esa estación)
create or replace function public.can_manage_station(p_station uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select (public.is_jefe() or public.is_encargado())
     and coalesce(p_station in (select public.accessible_station_ids()), false)
$$;

-- ¿Puede editar la tarea? (mismas reglas que tasks_update)
create or replace function public.can_edit_task(p_task uuid)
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

-- Estación a la que pertenece un objeto del bucket (primer tramo de la ruta).
create or replace function public.storage_station(p_name text)
returns uuid
language sql immutable
as $$
  select case when split_part(p_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then split_part(p_name, '/', 1)::uuid end
$$;

-- ¿Puede leer este archivo del bucket? Gestores de la estación, o quien
-- pueda ver alguna tarea que lo tenga adjunto.
create or replace function public.can_read_attachment(p_name text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.can_manage_station(public.storage_station(p_name))
      or exists (
        select 1 from public.files f
        join public.task_attachments ta on ta.file_id = f.id
        where f.storage_path = p_name and public.can_view_task(ta.task_id)
      )
$$;

-- ¿El archivo y la tarea/serie son de la misma estación?
create or replace function public.file_in_station(p_file uuid, p_station uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.files f where f.id = p_file and f.station_id = p_station)
$$;

create or replace function public.task_station(p_task uuid)
returns uuid
language sql stable security definer set search_path = public
as $$ select station_id from public.tasks where id = p_task $$;

create or replace function public.template_station(p_template uuid)
returns uuid
language sql stable security definer set search_path = public
as $$ select station_id from public.task_templates where id = p_template $$;

revoke execute on function public.can_manage_station(uuid)    from public, anon;
revoke execute on function public.can_edit_task(uuid)         from public, anon;
revoke execute on function public.can_read_attachment(text)   from public, anon;
revoke execute on function public.file_in_station(uuid, uuid) from public, anon;
revoke execute on function public.task_station(uuid)          from public, anon;
revoke execute on function public.template_station(uuid)      from public, anon;
grant execute on function public.can_manage_station(uuid)     to authenticated;
grant execute on function public.can_edit_task(uuid)          to authenticated;
grant execute on function public.can_read_attachment(text)    to authenticated;
grant execute on function public.file_in_station(uuid, uuid)  to authenticated;
grant execute on function public.task_station(uuid)           to authenticated;
grant execute on function public.template_station(uuid)       to authenticated;
grant execute on function public.storage_station(text)        to authenticated;

-- ---------------------------------------------------------------------
-- 4. Triggers de integridad
-- ---------------------------------------------------------------------
-- Carpetas: la carpeta padre es de la misma estación y no hay ciclos.
create or replace function public.validate_folder()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  new.nombre := trim(new.nombre);
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.creado_por := auth.uid();
      new.created_at := now();
    end if;
  elsif new.station_id is distinct from old.station_id then
    raise exception 'Una carpeta no se puede pasar a otra estación' using errcode = 'insufficient_privilege';
  end if;

  if new.parent_id is not null then
    if not exists (select 1 from public.file_folders where id = new.parent_id and station_id = new.station_id) then
      raise exception 'La carpeta contenedora no existe o es de otra estación' using errcode = 'check_violation';
    end if;
    if tg_op = 'UPDATE' and exists (
      with recursive up as (
        select id, parent_id from public.file_folders where id = new.parent_id
        union all
        select f.id, f.parent_id from public.file_folders f join up on f.id = up.parent_id
      )
      select 1 from up where id = new.id
    ) then
      raise exception 'No podés mover una carpeta adentro de sí misma' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists file_folders_validate on public.file_folders;
create trigger file_folders_validate
  before insert or update on public.file_folders
  for each row execute function public.validate_folder();

-- Archivos: tipo y tamaño salen del objeto realmente subido (no del cliente);
-- la ruta tiene que estar en la carpeta de la estación.
create or replace function public.validate_file()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  v_size bigint;
  v_mime text;
begin
  new.nombre := trim(new.nombre);
  if tg_op = 'INSERT' then
    if left(new.storage_path, 37) <> new.station_id::text || '/' then
      raise exception 'Ruta de archivo inválida' using errcode = 'check_violation';
    end if;
    select (o.metadata ->> 'size')::bigint, o.metadata ->> 'mimetype'
      into v_size, v_mime
      from storage.objects o
     where o.bucket_id = 'adjuntos' and o.name = new.storage_path;
    if not found then
      raise exception 'El archivo no terminó de subirse. Probá de nuevo.' using errcode = 'check_violation';
    end if;
    new.tamano := coalesce(v_size, new.tamano);
    new.tipo := coalesce(nullif(v_mime, ''), new.tipo, 'application/octet-stream');
    if auth.uid() is not null then
      new.subido_por := auth.uid();
      new.created_at := now();
    end if;
  elsif auth.uid() is not null and (
       new.station_id is distinct from old.station_id
    or new.storage_path is distinct from old.storage_path
    or new.tipo is distinct from old.tipo
    or new.tamano is distinct from old.tamano
    or new.subido_por is distinct from old.subido_por
  ) then
    raise exception 'Solo se puede cambiar el nombre y la carpeta de un archivo' using errcode = 'insufficient_privilege';
  end if;

  if new.folder_id is not null and not exists (
    select 1 from public.file_folders where id = new.folder_id and station_id = new.station_id
  ) then
    raise exception 'La carpeta no existe o es de otra estación' using errcode = 'check_violation';
  end if;
  if not new.en_biblioteca then
    new.folder_id := null;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists files_validate on public.files;
create trigger files_validate
  before insert or update on public.files
  for each row execute function public.validate_file();

create or replace function public.stamp_attachment()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if auth.uid() is not null then
    new.agregado_por := auth.uid();
    new.created_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists task_attachments_stamp on public.task_attachments;
create trigger task_attachments_stamp
  before insert on public.task_attachments
  for each row execute function public.stamp_attachment();

-- ---------------------------------------------------------------------
-- 5. Borrar un archivo
--    Si está adjunto a alguna tarea o serie, solo sale de la biblioteca (las
--    tareas lo siguen mostrando). Si nadie lo usa, se borra el registro y
--    se devuelve la ruta para que la app borre el objeto del bucket.
-- ---------------------------------------------------------------------
create or replace function public.delete_file(p_file uuid)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  f public.files;
begin
  select * into f from public.files where id = p_file for update;
  if not found or not public.can_manage_station(f.station_id) then
    raise exception 'No encontramos el archivo o no podés borrarlo' using errcode = 'insufficient_privilege';
  end if;
  if exists (select 1 from public.task_attachments where file_id = f.id)
     or exists (select 1 from public.template_attachments where file_id = f.id) then
    update public.files set en_biblioteca = false, folder_id = null where id = f.id;
    return null;
  end if;
  delete from public.files where id = f.id;
  return f.storage_path;
end;
$$;

revoke all on function public.delete_file(uuid) from public, anon;
grant execute on function public.delete_file(uuid) to authenticated;
revoke all on function public.validate_folder()   from public, anon, authenticated;
revoke all on function public.validate_file()     from public, anon, authenticated;
revoke all on function public.stamp_attachment()  from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 6. RLS
-- ---------------------------------------------------------------------
drop policy if exists file_folders_select on public.file_folders;
drop policy if exists file_folders_insert on public.file_folders;
drop policy if exists file_folders_update on public.file_folders;
drop policy if exists file_folders_delete on public.file_folders;
create policy file_folders_select on public.file_folders for select to authenticated
  using (public.can_manage_station(station_id));
create policy file_folders_insert on public.file_folders for insert to authenticated
  with check (public.can_manage_station(station_id));
create policy file_folders_update on public.file_folders for update to authenticated
  using (public.can_manage_station(station_id)) with check (public.can_manage_station(station_id));
create policy file_folders_delete on public.file_folders for delete to authenticated
  using (public.can_manage_station(station_id));

drop policy if exists files_select on public.files;
drop policy if exists files_insert on public.files;
drop policy if exists files_update on public.files;
create policy files_select on public.files for select to authenticated
  using (
    public.can_manage_station(station_id)
    or exists (select 1 from public.task_attachments ta where ta.file_id = files.id and public.can_view_task(ta.task_id))
  );
create policy files_insert on public.files for insert to authenticated
  with check (public.can_manage_station(station_id));
create policy files_update on public.files for update to authenticated
  using (public.can_manage_station(station_id)) with check (public.can_manage_station(station_id));
-- Sin DELETE directo: se borra con delete_file().
revoke delete on public.files from authenticated, anon;

drop policy if exists task_attachments_select on public.task_attachments;
drop policy if exists task_attachments_insert on public.task_attachments;
drop policy if exists task_attachments_delete on public.task_attachments;
create policy task_attachments_select on public.task_attachments for select to authenticated
  using (public.can_view_task(task_id));
create policy task_attachments_insert on public.task_attachments for insert to authenticated
  with check (public.can_edit_task(task_id) and public.file_in_station(file_id, public.task_station(task_id)));
create policy task_attachments_delete on public.task_attachments for delete to authenticated
  using (public.can_edit_task(task_id));

drop policy if exists template_attachments_select on public.template_attachments;
drop policy if exists template_attachments_insert on public.template_attachments;
drop policy if exists template_attachments_delete on public.template_attachments;
create policy template_attachments_select on public.template_attachments for select to authenticated
  using (public.can_manage_template(template_id));
create policy template_attachments_insert on public.template_attachments for insert to authenticated
  with check (public.can_manage_template(template_id) and public.file_in_station(file_id, public.template_station(template_id)));
create policy template_attachments_delete on public.template_attachments for delete to authenticated
  using (public.can_manage_template(template_id));

-- Storage: subir y borrar solo gestores de la estación; leer también quien
-- pueda ver una tarea que lo tenga adjunto. Sin UPDATE: no se reemplazan.
drop policy if exists adjuntos_insert on storage.objects;
drop policy if exists adjuntos_select on storage.objects;
drop policy if exists adjuntos_delete on storage.objects;
create policy adjuntos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'adjuntos' and public.can_manage_station(public.storage_station(name)));
create policy adjuntos_select on storage.objects for select to authenticated
  using (bucket_id = 'adjuntos' and public.can_read_attachment(name));
create policy adjuntos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'adjuntos' and public.can_manage_station(public.storage_station(name)));

-- ---------------------------------------------------------------------
-- 7. Las repeticiones de una serie llevan los adjuntos de la serie
--    (misma función de la 0009, con la copia de adjuntos).
-- ---------------------------------------------------------------------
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
  v_task uuid;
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
        v_task := null;
        insert into public.tasks (titulo, descripcion, prioridad, ubicacion, fecha_limite, creado_por, asignado_a,
                                  org_id, station_id, template_id, fecha_ocurrencia)
        values (t.titulo, t.descripcion, t.prioridad, t.ubicacion, (d + t.hora_limite) at time zone v_tz,
                t.creado_por, t.asignado_a, t.org_id, t.station_id, t.id, d)
        on conflict (template_id, fecha_ocurrencia) where template_id is not null do nothing
        returning id into v_task;
        if v_task is not null then
          n := n + 1;
          insert into public.task_attachments (task_id, file_id, agregado_por)
          select v_task, ta.file_id, t.creado_por from public.template_attachments ta where ta.template_id = t.id
          on conflict do nothing;
        end if;
      end if;
    end loop;
  end if;

  update public.task_templates set ultima_generada = v_to where id = t.id;
  perform set_config('app.recurrence', 'off', true);
  return n;
end;
$$;
revoke all on function public._generate_template(uuid) from public, anon, authenticated;

-- Que la API (PostgREST) vea ya las tablas nuevas.
notify pgrst, 'reload schema';
