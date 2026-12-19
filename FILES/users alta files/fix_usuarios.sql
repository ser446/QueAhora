-- =====================================================================
-- QuéAhora? · Registro: grabar los datos del usuario en public.usuarios
-- Ejecutar en Supabase > SQL Editor. Se puede correr más de una vez.
-- REEMPLAZA a fix_profiles.sql (si ya lo habías ejecutado, esto lo sobrescribe).
-- =====================================================================

-- 0) DIAGNÓSTICO (opcional, correr por separado antes de seguir)
-- a) Triggers que ya existan sobre auth.users (si hay otro que inserta en usuarios, avisame):
--    select tgname, pg_get_functiondef(tgfoid) from pg_trigger
--    where tgrelid = 'auth.users'::regclass and not tgisinternal;
-- b) Columnas de las tablas de ubicación:
--    select table_name, column_name, data_type from information_schema.columns
--    where table_schema = 'public' and table_name in ('paises','provincias','localidades')
--    order by table_name, ordinal_position;

-- 1) Nombre y apellido no existían en usuarios: se agregan (opcionales)
alter table public.usuarios add column if not exists nombre text;
alter table public.usuarios add column if not exists apellido text;

-- 2) Alias disponible (sin distinguir mayúsculas). Se puede llamar sin sesión.
create or replace function public.alias_disponible(p_alias text)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select not exists (
    select 1 from public.usuarios where lower(alias) = lower(trim(p_alias))
  );
$$;
grant execute on function public.alias_disponible(text) to anon, authenticated;

-- 3) Crear la fila en usuarios cuando se crea un usuario en auth.users.
--    Si no llega alias (por ejemplo, ingreso con Google) se genera uno provisorio
--    y el perfil queda sin ubicación: la app le pide completarlo.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_alias text := nullif(trim(m->>'alias'), '');
begin
  if v_alias is null then
    v_alias := 'lector_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;

  insert into public.usuarios (id, alias, nombre, apellido, pais_id, provincia_id, localidad_id)
  values (
    new.id,
    v_alias,
    nullif(trim(m->>'nombre'), ''),
    nullif(trim(m->>'apellido'), ''),
    nullif(m->>'pais_id', '')::integer,
    nullif(m->>'provincia_id', '')::integer,
    nullif(m->>'localidad_id', '')::integer
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 4) Usuarios que ya están en auth.users pero no tienen fila en usuarios
insert into public.usuarios (id, alias, nombre, apellido, pais_id, provincia_id, localidad_id)
select u.id,
       coalesce(nullif(trim(u.raw_user_meta_data->>'alias'), ''),
                'lector_' || substr(replace(u.id::text, '-', ''), 1, 8)),
       nullif(trim(u.raw_user_meta_data->>'nombre'), ''),
       nullif(trim(u.raw_user_meta_data->>'apellido'), ''),
       nullif(u.raw_user_meta_data->>'pais_id', '')::integer,
       nullif(u.raw_user_meta_data->>'provincia_id', '')::integer,
       nullif(u.raw_user_meta_data->>'localidad_id', '')::integer
from auth.users u
where not exists (select 1 from public.usuarios x where x.id = u.id);

-- 5) Lectura pública de las tablas de ubicación (necesaria para los desplegables
--    de la pantalla de registro, que se muestra sin sesión iniciada)
drop policy if exists "ubicaciones_lectura_paises" on public.paises;
create policy "ubicaciones_lectura_paises" on public.paises for select to anon, authenticated using (true);
drop policy if exists "ubicaciones_lectura_provincias" on public.provincias;
create policy "ubicaciones_lectura_provincias" on public.provincias for select to anon, authenticated using (true);
drop policy if exists "ubicaciones_lectura_localidades" on public.localidades;
create policy "ubicaciones_lectura_localidades" on public.localidades for select to anon, authenticated using (true);

-- 6) Tu usuario de prueba, si quedó con alias provisorio: completá sus datos así
-- update public.usuarios set
--   alias = 'tu_alias', nombre = 'Tu nombre', apellido = 'Tu apellido'
--   -- , pais_id = 1, provincia_id = 1, localidad_id = 1   (ids reales de tus tablas)
-- where id = (select id from auth.users where email = 'tu@correo.com');
