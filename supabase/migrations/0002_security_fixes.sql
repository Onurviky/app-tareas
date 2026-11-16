-- =====================================================================
-- App Tareas — Correcciones de la auditoría de seguridad (run-1)
-- Ejecutar DESPUÉS de 0001_schema.sql (SQL Editor → pegar y correr).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. [former-encargado-retains-evidence-access]
--    Un encargado ve SOLO las tareas de su equipo actual. Se elimina la
--    rama "creado_por = auth.uid()", que le dejaba leer tareas (y sus
--    entregas, fotos, revisiones e historial) de empleados que ya pasaron
--    a otro equipo.
-- ---------------------------------------------------------------------
create or replace function public.can_view_task(p_task uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.tasks t
    where t.id = p_task
      and (
        public.is_jefe()
        or (public.is_encargado() and public.is_in_my_team(t.asignado_a))
        or (public.current_user_role() = 'empleado' and t.asignado_a = auth.uid())
      )
  )
$$;

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select to authenticated
  using (
    public.is_jefe()
    or (public.is_encargado() and public.is_in_my_team(asignado_a))
    or (public.current_user_role() = 'empleado' and asignado_a = auth.uid())
  );

-- ---------------------------------------------------------------------
-- 2. [tasks-creado-por-mutable-unaudited]
--    creado_por y created_at son inmutables para usuarios; las fechas de
--    alta las pone siempre el servidor.
-- ---------------------------------------------------------------------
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

  -- Autoría y fecha de alta: nunca las decide el cliente.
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
-- 3. [public-signup-outsider-reads-manager-directory] — defensa en profundidad
--    Todo usuario nuevo nace INACTIVO. Solo el flujo de administración
--    (seed / alta del jefe con service_role) lo activa. Así, aunque el
--    registro público quede habilitado por error, un desconocido no
--    obtiene ningún acceso.
--    (No se rechaza el insert por falta de app_metadata.rol: GoTrue guarda
--    app_metadata después del insert y eso rompería las altas legítimas.)
-- ---------------------------------------------------------------------
alter table public.profiles alter column activo set default false;

create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  insert into public.profiles (id, nombre, email, rol, encargado_id, activo)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'nombre'), ''), split_part(new.email, '@', 1)),
    new.email,
    'empleado',
    null,
    false
  );
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- 3b. Mantener profiles.email sincronizado con el email de login (higiene).
create or replace function public.sync_profile_email()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  update public.profiles set email = new.email where id = new.id and email is distinct from new.email;
  return new;
end;
$$;
revoke all on function public.sync_profile_email() from public, anon, authenticated;

drop trigger if exists on_auth_user_email_changed on auth.users;
create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (new.email is not null and new.email is distinct from old.email)
  execute function public.sync_profile_email();

-- ---------------------------------------------------------------------
-- 4. Endurecimiento: los anónimos no necesitan las funciones auxiliares.
-- ---------------------------------------------------------------------
revoke execute on function public.current_user_role() from public, anon;
revoke execute on function public.is_jefe()            from public, anon;
revoke execute on function public.is_encargado()       from public, anon;
revoke execute on function public.is_in_my_team(uuid)  from public, anon;
revoke execute on function public.can_view_task(uuid)  from public, anon;
revoke execute on function public.can_review_task(uuid) from public, anon;
grant execute on function public.current_user_role()   to authenticated;
grant execute on function public.is_jefe()             to authenticated;
grant execute on function public.is_encargado()        to authenticated;
grant execute on function public.is_in_my_team(uuid)   to authenticated;
grant execute on function public.can_view_task(uuid)   to authenticated;
grant execute on function public.can_review_task(uuid) to authenticated;
