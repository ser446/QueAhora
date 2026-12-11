begin;

alter table public.usuarios add column if not exists nombre text;
alter table public.usuarios add column if not exists apellido text;

-- Los desplegables se usan antes de iniciar sesión.
grant select (id, nombre, activo) on public.paises to anon, authenticated;
grant select (id, nombre, pais_id, activo) on public.provincias to anon, authenticated;
grant select (id, nombre, provincia_id, activo) on public.localidades to anon, authenticated;

drop policy if exists queahora_paises_activos on public.paises;
create policy queahora_paises_activos on public.paises
for select to anon, authenticated using (activo);

drop policy if exists queahora_provincias_activas on public.provincias;
create policy queahora_provincias_activas on public.provincias
for select to anon, authenticated using (activo);

drop policy if exists queahora_localidades_activas on public.localidades;
create policy queahora_localidades_activas on public.localidades
for select to anon, authenticated using (activo);

create or replace function public.alias_available(a text)
returns boolean
language sql stable security definer
set search_path = ''
as $$
    select coalesce(btrim(a) ~ '^[A-Za-z0-9._-]{3,20}$', false)
       and not exists (
           select 1 from public.usuarios u
           where lower(u.alias) = lower(btrim(a))
             and u.id is distinct from auth.uid()
       );
$$;

revoke all on function public.alias_available(text) from public;
grant execute on function public.alias_available(text) to anon, authenticated;

create or replace function public.crear_usuario_al_registrarse()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
    datos jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
    alias_elegido text := nullif(btrim(datos->>'alias'), '');
    nombre_elegido text := nullif(btrim(datos->>'nombre'), '');
    apellido_elegido text := nullif(btrim(datos->>'apellido'), '');
    pais integer;
    provincia integer;
    localidad integer;
begin
    if datos ?| array['pais_id', 'provincia_id', 'localidad_id'] then
        -- La comparación con texto evita convertir directamente metadata del cliente.
        select p.id, v.id, l.id into pais, provincia, localidad
        from public.paises p
        join public.provincias v on v.pais_id = p.id
        join public.localidades l on l.provincia_id = v.id
        where p.id::text = datos->>'pais_id'
          and v.id::text = datos->>'provincia_id'
          and l.id::text = datos->>'localidad_id'
          and p.activo and v.activo and l.activo;
        if not found then
            raise exception 'Elegí un país, una provincia y una localidad válidos.' using errcode = '22023';
        end if;
    end if;

    if char_length(nombre_elegido) > 100 or char_length(apellido_elegido) > 100 then
        raise exception 'El nombre y el apellido admiten hasta 100 caracteres cada uno.' using errcode = '22023';
    end if;

    if alias_elegido is not null then
        if alias_elegido !~ '^[A-Za-z0-9._-]{3,20}$' then
            raise exception 'El alias no tiene un formato válido.' using errcode = '22023';
        end if;
        insert into public.usuarios (id, alias, nombre, apellido, pais_id, provincia_id, localidad_id)
        values (new.id, alias_elegido, nombre_elegido, apellido_elegido, pais, provincia, localidad)
        on conflict (id) do nothing;
        return new;
    end if;

    -- Para Google u otra alta sin alias, deja un perfil que el lector puede completar.
    loop
        insert into public.usuarios (id, alias, nombre, apellido, pais_id, provincia_id, localidad_id)
        values (new.id, 'lector_' || left(replace(gen_random_uuid()::text, '-', ''), 13),
                nombre_elegido, apellido_elegido, pais, provincia, localidad)
        on conflict do nothing;
        exit when found or exists (select 1 from public.usuarios u where u.id = new.id);
    end loop;
    return new;
end;
$$;

revoke all on function public.crear_usuario_al_registrarse() from public, anon, authenticated;
drop trigger if exists queahora_crear_usuario on auth.users;
create trigger queahora_crear_usuario
after insert on auth.users
for each row execute function public.crear_usuario_al_registrarse();

commit;
