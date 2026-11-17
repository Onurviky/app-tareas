-- =====================================================================
-- App Tareas — Límite de intentos también para "Olvidé mi contraseña"
-- Ejecutar DESPUÉS de 0001-0006 (SQL Editor → pegar y correr).
-- =====================================================================
alter table public.registro_intentos drop constraint if exists registro_intentos_tipo_check;
alter table public.registro_intentos
  add constraint registro_intentos_tipo_check check (tipo in ('crear_empresa', 'unirse', 'recuperar'));
