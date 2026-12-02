-- =====================================================================
-- App Tareas — Términos y condiciones + Reglamento interno (Fase 5)
-- Ejecutar DESPUÉS de 0001-0011 (SQL Editor → pegar y correr).
-- Se puede volver a correr entera sin problemas: completa lo que falte.
--
-- - Términos: cada persona guarda la versión aceptada y cuándo. La versión
--   vigente la define la app (src/lib/legal.ts); si cambia, se pide de nuevo.
-- - Reglamento: uno por empresa (texto con formato y/o PDF). Cada cambio
--   sube la versión y los empleados tienen que confirmar la lectura; queda
--   registrado quién confirmó cada versión y cuándo.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Términos y condiciones
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists terminos_version text;
alter table public.profiles add column if not exists terminos_aceptados_at timestamptz;

-- La aceptación solo se registra con accept_terms() (fecha del servidor).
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
  if (new.terminos_version is distinct from old.terminos_version
      or new.terminos_aceptados_at is distinct from old.terminos_aceptados_at)
     and coalesce(current_setting('app.terms', true), '') <> 'on' then
    raise exception 'Los términos se aceptan desde la app' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

create or replace function public.accept_terms(p_version text)
returns timestamptz
language plpgsql security definer set search_path = public
as $$
declare
  v_at timestamptz := now();
begin
  if auth.uid() is null or char_length(coalesce(p_version, '')) not between 1 and 40 then
    raise exception 'Versión inválida' using errcode = 'check_violation';
  end if;
  perform set_config('app.terms', 'on', true);
  update public.profiles set terminos_version = p_version, terminos_aceptados_at = v_at where id = auth.uid();
  perform set_config('app.terms', 'off', true);
  return v_at;
end;
$$;
revoke all on function public.accept_terms(text) from public, anon;
grant execute on function public.accept_terms(text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Reglamento interno
-- ---------------------------------------------------------------------
create table if not exists public.company_regulations (
  company_id      uuid primary key references public.companies (id) on delete cascade,
  contenido_html  text not null default '' check (char_length(contenido_html) <= 200000),
  pdf_path        text,
  pdf_nombre      text check (pdf_nombre is null or char_length(pdf_nombre) <= 200),
  version         int not null default 1,
  updated_by      uuid references public.profiles (id) on delete set null,
  updated_at      timestamptz not null default now(),
  constraint reglamento_con_contenido check (char_length(trim(contenido_html)) > 0 or pdf_path is not null)
);

create table if not exists public.regulation_acknowledgements (
  company_id     uuid not null references public.companies (id) on delete cascade,
  user_id        uuid not null references public.profiles (id) on delete cascade,
  version        int not null,
  confirmado_at  timestamptz not null default now(),
  primary key (company_id, user_id, version)
);
create index if not exists regulation_ack_user_idx on public.regulation_acknowledgements (user_id);

alter table public.company_regulations         enable row level security;
alter table public.regulation_acknowledgements enable row level security;

-- Empresas que ve el usuario: el dueño, todas las de su cuenta; el resto, la suya.
create or replace function public.my_company_ids()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select c.id from public.companies c
   where c.org_id = public.current_org_id()
     and (public.is_jefe() or c.id = public.current_company_id())
$$;
revoke execute on function public.my_company_ids() from public, anon;
grant execute on function public.my_company_ids() to authenticated;

-- Versión: sube con cada cambio de texto o PDF. Autor y fecha del servidor.
create or replace function public.version_regulation()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.version := 1;
  elsif new.contenido_html is distinct from old.contenido_html or new.pdf_path is distinct from old.pdf_path then
    new.version := old.version + 1;
  else
    new.version := old.version;
  end if;
  if tg_op = 'UPDATE' and new.company_id is distinct from old.company_id then
    raise exception 'El reglamento no se puede pasar a otra empresa' using errcode = 'insufficient_privilege';
  end if;
  if new.pdf_path is not null and split_part(new.pdf_path, '/', 1) <> new.company_id::text then
    raise exception 'Archivo de reglamento inválido' using errcode = 'check_violation';
  end if;
  if auth.uid() is not null then
    new.updated_by := auth.uid();
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.version_regulation() from public, anon, authenticated;

drop trigger if exists company_regulations_version on public.company_regulations;
create trigger company_regulations_version
  before insert or update on public.company_regulations
  for each row execute function public.version_regulation();

-- Confirmar la lectura de la versión vigente.
create or replace function public.confirm_regulation(p_company uuid)
returns int
language plpgsql security definer set search_path = public
as $$
declare
  v_version int;
begin
  if not coalesce(p_company in (select public.my_company_ids()), false) then
    raise exception 'No podés confirmar el reglamento de esta empresa' using errcode = 'insufficient_privilege';
  end if;
  select version into v_version from public.company_regulations where company_id = p_company;
  if v_version is null then
    raise exception 'Esta empresa todavía no tiene reglamento' using errcode = 'no_data_found';
  end if;
  insert into public.regulation_acknowledgements (company_id, user_id, version)
  values (p_company, auth.uid(), v_version)
  on conflict do nothing;
  return v_version;
end;
$$;

-- Para el empleado logueado: ¿tiene una versión del reglamento sin confirmar?
create or replace function public.pending_regulation()
returns table (company_id uuid, version int)
language sql stable security definer set search_path = public
as $$
  select r.company_id, r.version
    from public.company_regulations r
   where public.current_user_role() = 'empleado'
     and r.company_id = public.current_company_id()
     and not exists (
       select 1 from public.regulation_acknowledgements a
        where a.company_id = r.company_id and a.user_id = auth.uid() and a.version = r.version
     )
$$;

revoke all on function public.confirm_regulation(uuid) from public, anon;
revoke all on function public.pending_regulation() from public, anon;
grant execute on function public.confirm_regulation(uuid) to authenticated;
grant execute on function public.pending_regulation() to authenticated;

-- RLS
drop policy if exists company_regulations_select on public.company_regulations;
drop policy if exists company_regulations_insert on public.company_regulations;
drop policy if exists company_regulations_update on public.company_regulations;
drop policy if exists company_regulations_delete on public.company_regulations;
create policy company_regulations_select on public.company_regulations for select to authenticated
  using (company_id in (select public.my_company_ids()));
create policy company_regulations_insert on public.company_regulations for insert to authenticated
  with check (public.owns_company(company_id));
create policy company_regulations_update on public.company_regulations for update to authenticated
  using (public.owns_company(company_id)) with check (public.owns_company(company_id));
create policy company_regulations_delete on public.company_regulations for delete to authenticated
  using (public.owns_company(company_id));

drop policy if exists regulation_ack_select on public.regulation_acknowledgements;
create policy regulation_ack_select on public.regulation_acknowledgements for select to authenticated
  using (user_id = (select auth.uid()) or public.owns_company(company_id));
-- Se confirma solo con confirm_regulation().
revoke insert, update, delete on public.regulation_acknowledgements from authenticated, anon;

-- ---------------------------------------------------------------------
-- 3. PDF del reglamento: bucket privado "reglamentos" (<company_id>/<uuid>.pdf)
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('reglamentos', 'reglamentos', false, 20971520, array['application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists reglamentos_insert on storage.objects;
drop policy if exists reglamentos_select on storage.objects;
drop policy if exists reglamentos_delete on storage.objects;
create policy reglamentos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'reglamentos' and public.owns_company(public.storage_station(name)));
create policy reglamentos_select on storage.objects for select to authenticated
  using (bucket_id = 'reglamentos' and coalesce(public.storage_station(name) in (select public.my_company_ids()), false));
create policy reglamentos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'reglamentos' and public.owns_company(public.storage_station(name)));

notify pgrst, 'reload schema';
