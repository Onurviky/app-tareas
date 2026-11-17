-- =====================================================================
-- App Tareas — Rendimiento
-- Ejecutar DESPUÉS de 0001-0003 (SQL Editor → pegar y correr).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Detalle de una tarea en UNA sola consulta (antes eran 4 en serie).
--    security invoker: corre con los permisos de quien llama, así que RLS
--    filtra cada tabla exactamente igual que antes. Devuelve null si la
--    tarea no existe o el usuario no puede verla.
-- ---------------------------------------------------------------------
create or replace function public.get_task_detail(p_task uuid)
returns jsonb
language sql stable security invoker set search_path = public
as $$
  select jsonb_build_object(
    'task', to_jsonb(t),
    'submissions', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', s.id,
          'empleado_id', s.empleado_id,
          'comentario', s.comentario,
          'created_at', s.created_at,
          'photos', coalesce((
            select jsonb_agg(jsonb_build_object('id', p.id, 'storage_path', p.storage_path, 'created_at', p.created_at)
                             order by p.created_at)
            from public.submission_photos p where p.submission_id = s.id
          ), '[]'::jsonb),
          'review', (select to_jsonb(r) from public.task_reviews r where r.submission_id = s.id)
        ) order by s.created_at desc)
      from public.task_submissions s where s.task_id = t.id
    ), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(to_jsonb(h) order by h.created_at desc)
      from public.task_history h where h.task_id = t.id
    ), '[]'::jsonb),
    -- Solo los nombres que la tarea necesita (RLS de profiles sigue aplicando)
    'names', coalesce((
      select jsonb_object_agg(pr.id, pr.nombre)
      from public.profiles pr
      where pr.id in (t.creado_por, t.asignado_a)
         or pr.id in (select s.empleado_id from public.task_submissions s where s.task_id = t.id)
         or pr.id in (select r.revisor_id from public.task_reviews r
                      join public.task_submissions s on s.id = r.submission_id where s.task_id = t.id)
         or pr.id in (select h.usuario_id from public.task_history h where h.task_id = t.id)
         or pr.id::text in (select h.detalle ->> 'a' from public.task_history h
                            where h.task_id = t.id and h.accion = 'reasignada')
    ), '{}'::jsonb)
  )
  from public.tasks t
  where t.id = p_task
$$;

revoke all on function public.get_task_detail(uuid) from public, anon;
grant execute on function public.get_task_detail(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Políticas RLS más rápidas.
--    Envolver las funciones que no dependen de la fila en (select ...)
--    hace que Postgres las evalúe UNA vez por consulta en vez de una vez
--    por fila (recomendación oficial de Supabase). Mismas reglas, sin
--    cambios de permisos.
-- ---------------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or (select public.is_jefe())
    or ((select public.current_user_role()) is not null and rol in ('jefe', 'encargado'))
    or ((select public.is_encargado()) and encargado_id = (select auth.uid()))
  );

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and (select public.current_user_role()) is not null)
  with check (id = (select auth.uid()));

drop policy if exists profiles_update_jefe on public.profiles;
create policy profiles_update_jefe on public.profiles
  for update to authenticated
  using ((select public.is_jefe()))
  with check ((select public.is_jefe()));

drop policy if exists tasks_select on public.tasks;
create policy tasks_select on public.tasks
  for select to authenticated
  using (
    (select public.is_jefe())
    or ((select public.is_encargado()) and public.is_in_my_team(asignado_a))
    or ((select public.current_user_role()) = 'empleado' and asignado_a = (select auth.uid()))
  );

drop policy if exists tasks_insert on public.tasks;
create policy tasks_insert on public.tasks
  for insert to authenticated
  with check (
    creado_por = (select auth.uid())
    and ((select public.is_jefe()) or ((select public.is_encargado()) and public.is_in_my_team(asignado_a)))
  );

drop policy if exists tasks_update on public.tasks;
create policy tasks_update on public.tasks
  for update to authenticated
  using ((select public.is_jefe()) or ((select public.is_encargado()) and public.is_in_my_team(asignado_a)))
  with check ((select public.is_jefe()) or ((select public.is_encargado()) and public.is_in_my_team(asignado_a)));

drop policy if exists tasks_delete on public.tasks;
create policy tasks_delete on public.tasks
  for delete to authenticated
  using ((select public.is_jefe()));

-- Índice para el orden por defecto de la lista de tareas de cada empleado
create index if not exists tasks_asignado_created_idx on public.tasks (asignado_a, created_at desc);
