-- =====================================================================
-- App Tareas — Registro de empresas y código de ingreso para empleados
-- Ejecutar DESPUÉS de 0001-0005 (SQL Editor → pegar y correr).
--
-- - Cada empresa tiene un código de 8 caracteres (p. ej. K7PM3QXD) con el
--   que sus empleados se suman solos. Solo el jefe lo ve, lo puede regenerar
--   (el anterior deja de servir) y lo puede desactivar.
-- - Las altas (crear empresa / unirse) las hace el servidor de la app con
--   service_role, validando y limitando intentos por IP; el registro público
--   de Supabase Auth sigue apagado.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Generador de códigos: 8 caracteres de un alfabeto sin ambiguos
--    (sin 0/O, 1/I/L), 32 símbolos → 40 bits de azar criptográfico.
-- ---------------------------------------------------------------------
create or replace function public.gen_codigo_union()
returns text
language plpgsql volatile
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
    exit when not exists (select 1 from public.organizations where codigo_union = out);
  end loop;
  return out;
end;
$$;

alter table public.organizations add column codigo_union text;
alter table public.organizations add column union_activa boolean not null default true;
update public.organizations set codigo_union = public.gen_codigo_union() where codigo_union is null;
alter table public.organizations alter column codigo_union set not null;
alter table public.organizations alter column codigo_union set default public.gen_codigo_union();
alter table public.organizations add constraint organizations_codigo_union_key unique (codigo_union);
alter table public.organizations add constraint organizations_codigo_union_format
  check (codigo_union ~ '^[A-HJKMNP-Z2-9]{8}$');

-- ---------------------------------------------------------------------
-- 2. El código solo lo ve el jefe: los usuarios no leen esas columnas.
-- ---------------------------------------------------------------------
revoke select on public.organizations from authenticated, anon;
grant select (id, nombre, slug, activo, created_at) on public.organizations to authenticated;

create or replace function public.get_codigo_union()
returns table (codigo text, activo boolean)
language sql stable security definer set search_path = public
as $$
  select o.codigo_union, o.union_activa
  from public.organizations o
  where o.id = public.current_org_id() and public.is_jefe()
$$;

create or replace function public.regenerar_codigo_union()
returns text
language plpgsql volatile security definer set search_path = public
as $$
declare
  v_code text;
begin
  if not public.is_jefe() then
    raise exception 'Solo el jefe puede cambiar el código' using errcode = 'insufficient_privilege';
  end if;
  v_code := public.gen_codigo_union();
  update public.organizations set codigo_union = v_code where id = public.current_org_id();
  return v_code;
end;
$$;

create or replace function public.set_union_activa(p_activa boolean)
returns boolean
language plpgsql volatile security definer set search_path = public
as $$
begin
  if not public.is_jefe() then
    raise exception 'Solo el jefe puede cambiar esta opción' using errcode = 'insufficient_privilege';
  end if;
  update public.organizations set union_activa = p_activa where id = public.current_org_id();
  return p_activa;
end;
$$;

revoke all on function public.gen_codigo_union() from public, anon, authenticated;
revoke all on function public.get_codigo_union() from public, anon;
revoke all on function public.regenerar_codigo_union() from public, anon;
revoke all on function public.set_union_activa(boolean) from public, anon;
grant execute on function public.get_codigo_union() to authenticated;
grant execute on function public.regenerar_codigo_union() to authenticated;
grant execute on function public.set_union_activa(boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Límite de intentos de registro (lo usa el servidor con service_role).
--    Sin políticas RLS: ningún usuario puede leerla ni escribirla.
-- ---------------------------------------------------------------------
create table public.registro_intentos (
  id          bigint generated always as identity primary key,
  ip          text not null,
  tipo        text not null check (tipo in ('crear_empresa', 'unirse')),
  exito       boolean not null default false,
  created_at  timestamptz not null default now()
);
create index registro_intentos_ip_idx on public.registro_intentos (ip, tipo, created_at desc);
alter table public.registro_intentos enable row level security;
revoke all on public.registro_intentos from anon, authenticated;
