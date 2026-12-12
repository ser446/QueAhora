begin;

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
    dia_texto text := nullif(btrim(datos->>'cumple_dia'), '');
    mes_texto text := nullif(btrim(datos->>'cumple_mes'), '');
    dia smallint;
    mes smallint;
    pais integer;
    provincia integer;
    localidad integer;
begin
    if dia_texto is not null or mes_texto is not null then
        if dia_texto is null or mes_texto is null
           or dia_texto !~ '^[0-9]{1,2}$' or mes_texto !~ '^[0-9]{1,2}$' then
            raise exception 'Indicá día y mes de cumpleaños válidos.' using errcode = '22023';
        end if;
        dia := dia_texto::smallint;
        mes := mes_texto::smallint;
        -- Las restricciones de usuarios validan el día para el mes elegido.
    end if;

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
        insert into public.usuarios (id, alias, nombre, apellido, pais_id, provincia_id, localidad_id, cumple_dia, cumple_mes)
        values (new.id, alias_elegido, nombre_elegido, apellido_elegido, pais, provincia, localidad, dia, mes)
        on conflict (id) do nothing;
        return new;
    end if;

    -- Para Google u otra alta sin alias, deja un perfil que el lector puede completar.
    loop
        insert into public.usuarios (id, alias, nombre, apellido, pais_id, provincia_id, localidad_id, cumple_dia, cumple_mes)
        values (new.id, 'lector_' || left(replace(gen_random_uuid()::text, '-', ''), 13),
                nombre_elegido, apellido_elegido, pais, provincia, localidad, dia, mes)
        on conflict do nothing;
        exit when found or exists (select 1 from public.usuarios u where u.id = new.id);
    end loop;
    return new;
end;
$$;

revoke all on function public.crear_usuario_al_registrarse() from public, anon, authenticated;

commit;
