-- =====================================================================
-- App Tareas — Entregas con fotos y revisión
-- Ejecutar DESPUÉS de 0001 y 0002 (SQL Editor → pegar y correr).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. STORAGE: bucket privado "evidencias"
--    Ruta de cada foto: <task_id>/<empleado_id>/<uuid>.<ext>
--    Las fotos se sirven solo con signed URLs.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'evidencias', 'evidencias', false, 10485760,  -- 10 MB
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Subir: solo el empleado asignado, en su propia carpeta, y solo mientras la
-- tarea admite entregas (pendiente, en progreso o rechazada).
drop policy if exists evidencias_insert on storage.objects;
create policy evidencias_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'evidencias'
    and (storage.foldername(name))[2] = auth.uid()::text
    and public.current_user_role() = 'empleado'
    and exists (
      select 1 from public.tasks t
      where t.id::text = (storage.foldername(name))[1]
        and t.asignado_a = auth.uid()
        and t.estado in ('pendiente', 'en_progreso', 'rechazada')
    )
  );

-- Ver: quien puede ver la tarea puede ver sus fotos.
drop policy if exists evidencias_select on storage.objects;
create policy evidencias_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'evidencias'
    and exists (
      select 1 from public.tasks t
      where t.id::text = (storage.foldername(name))[1]
        and public.can_view_task(t.id)
    )
  );
-- Sin políticas de UPDATE/DELETE: la evidencia no se puede reemplazar ni borrar.

-- ---------------------------------------------------------------------
-- 2. ENTREGA: submit_task
--    Crea la entrega + sus fotos (hora del servidor) y pasa la tarea a
--    "en revisión", todo en una transacción.
-- ---------------------------------------------------------------------
create or replace function public.submit_task(p_task uuid, p_comentario text, p_paths text[])
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_task public.tasks;
  v_submission uuid;
  v_n int := coalesce(array_length(p_paths, 1), 0);
  v_prefix text := p_task::text || '/' || auth.uid()::text || '/';
  v_found int;
  v_path text;
begin
  select * into v_task from public.tasks where id = p_task for update;
  if not found then
    raise exception 'La tarea no existe' using errcode = 'no_data_found';
  end if;
  if public.current_user_role() is distinct from 'empleado' or v_task.asignado_a is distinct from auth.uid() then
    raise exception 'Solo el empleado asignado puede entregar esta tarea' using errcode = 'insufficient_privilege';
  end if;
  if v_task.estado not in ('pendiente', 'en_progreso', 'rechazada') then
    raise exception 'Esta tarea no admite una entrega en su estado actual' using errcode = 'check_violation';
  end if;
  if char_length(trim(coalesce(p_comentario, ''))) < 10 then
    raise exception 'El comentario tiene que tener al menos 10 caracteres' using errcode = 'check_violation';
  end if;
  if v_n < 1 or v_n > 5 then
    raise exception 'Subí entre 1 y 5 fotos' using errcode = 'check_violation';
  end if;

  foreach v_path in array p_paths loop
    if left(v_path, char_length(v_prefix)) <> v_prefix then
      raise exception 'Foto inválida' using errcode = 'check_violation';
    end if;
  end loop;

  select count(distinct name) into v_found
  from storage.objects
  where bucket_id = 'evidencias' and name = any(p_paths);
  if v_found <> v_n then
    raise exception 'Alguna foto no terminó de subirse. Probá de nuevo.' using errcode = 'check_violation';
  end if;

  insert into public.task_submissions (task_id, empleado_id, comentario)
  values (p_task, auth.uid(), trim(p_comentario))
  returning id into v_submission;

  insert into public.submission_photos (submission_id, storage_path)
  select v_submission, unnest(p_paths);

  perform set_config('app.status_change', 'on', true);
  update public.tasks set estado = 'en_revision' where id = p_task;
  perform set_config('app.status_change', 'off', true);

  return v_submission;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. REVISIÓN: review_submission
--    Encargado del equipo (o jefe) aprueba o rechaza la última entrega.
--    Rechazar exige motivo.
-- ---------------------------------------------------------------------
create or replace function public.review_submission(
  p_submission uuid,
  p_resultado public.review_result,
  p_motivo text default null
)
returns public.tasks
language plpgsql security definer set search_path = public
as $$
declare
  v_sub public.task_submissions;
  v_task public.tasks;
begin
  select * into v_sub from public.task_submissions where id = p_submission;
  if not found then
    raise exception 'La entrega no existe' using errcode = 'no_data_found';
  end if;

  select * into v_task from public.tasks where id = v_sub.task_id for update;
  if not public.can_review_task(v_task.id) then
    raise exception 'No podés revisar esta tarea' using errcode = 'insufficient_privilege';
  end if;
  if v_task.estado <> 'en_revision' then
    raise exception 'La tarea no está esperando revisión' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from public.task_submissions s
    where s.task_id = v_task.id and s.created_at > v_sub.created_at
  ) then
    raise exception 'Hay una entrega más nueva para esta tarea' using errcode = 'check_violation';
  end if;
  if p_resultado = 'rechazada' and char_length(trim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Explicá el motivo del rechazo (mínimo 5 caracteres)' using errcode = 'check_violation';
  end if;

  insert into public.task_reviews (submission_id, revisor_id, resultado, motivo)
  values (p_submission, auth.uid(), p_resultado, nullif(trim(coalesce(p_motivo, '')), ''));

  perform set_config('app.status_change', 'on', true);
  update public.tasks
     set estado = case when p_resultado = 'aprobada' then 'aprobada'::public.task_status
                       else 'rechazada'::public.task_status end
   where id = v_task.id
  returning * into v_task;
  perform set_config('app.status_change', 'off', true);

  return v_task;
end;
$$;

revoke all on function public.submit_task(uuid, text, text[]) from public, anon;
revoke all on function public.review_submission(uuid, public.review_result, text) from public, anon;
grant execute on function public.submit_task(uuid, text, text[]) to authenticated;
grant execute on function public.review_submission(uuid, public.review_result, text) to authenticated;
