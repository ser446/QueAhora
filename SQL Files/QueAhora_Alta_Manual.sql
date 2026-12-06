begin;

create or replace function public.alta_manual_biblioteca(
    p_titulo text, p_autor text, p_isbn text, p_obra uuid, p_edicion uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    lector uuid := auth.uid();
    titulo text := regexp_replace(btrim(p_titulo), '[[:space:]]+', ' ', 'g');
    autor text := regexp_replace(btrim(p_autor), '[[:space:]]+', ' ', 'g');
    isbn text := nullif(upper(regexp_replace(p_isbn, '[-[:space:]]', '', 'g')), '');
    isbn_equivalente text;
    obra uuid := p_obra;
    edicion uuid := p_edicion;
    autor_id uuid;
    autores uuid[];
    isbn_base text;
    suma integer;
begin
    if lector is null then
        raise exception 'Ingresá a tu cuenta.' using errcode = '42501';
    end if;
    if titulo is null or autor is null or length(titulo) not between 1 and 300
       or length(autor) not between 1 and 200 then
        raise exception 'Revisá el título y el autor.';
    end if;
    if isbn is not null and isbn !~ '^([0-9]{13}|[0-9]{9}[0-9X])$' then
        raise exception 'Ingresá un ISBN de 10 o 13 caracteres.';
    end if;

    if length(isbn) = 10 then
        isbn_base := '978' || left(isbn, 9);
        select sum(substr(isbn_base, i, 1)::integer * case when i % 2 = 0 then 3 else 1 end)
        into suma from generate_series(1, 12) as i;
        isbn_equivalente := isbn_base || ((10 - suma % 10) % 10)::text;
    elsif left(isbn, 3) = '978' then
        isbn_base := substr(isbn, 4, 9);
        select sum(substr(isbn_base, i, 1)::integer * (11 - i))
        into suma from generate_series(1, 9) as i;
        suma := (11 - suma % 11) % 11;
        isbn_equivalente := isbn_base || case when suma = 10 then 'X' else suma::text end;
    end if;

    -- Usa el mismo bloqueo que las importaciones para serializar las altas.
    perform pg_catalog.pg_advisory_xact_lock(761528094::bigint);

    if obra is not null and not exists (
        select 1 from public.obras o where o.id = obra
          and o.estado_verificacion in ('pendiente', 'verificada')
          and (not o.alta_manual or o.estado_verificacion = 'verificada' or exists (
              select 1 from public.biblioteca_usuario b
              where b.usuario_id = lector and b.obra_id = o.id
          ))
    ) then
        raise exception 'La obra seleccionada no está disponible.';
    end if;

    if edicion is not null then
        if not exists (
            select 1 from public.ediciones e where e.id = edicion and e.obra_id = obra
              and e.estado_verificacion in ('pendiente', 'verificada')
              and (not e.alta_manual or e.estado_verificacion = 'verificada' or exists (
                  select 1 from public.biblioteca_usuario b
                  where b.usuario_id = lector and b.edicion_id = e.id
              ))
              and (isbn in (e.isbn_10, e.isbn_13) or isbn_equivalente in (e.isbn_10, e.isbn_13))
        ) then
            raise exception 'La edición seleccionada no coincide con el ISBN.';
        end if;
        perform public.agregar_libro_biblioteca(obra, edicion);
        return edicion;
    end if;

    if exists (
        select 1 from public.ediciones e
        where e.isbn_10 in (isbn, isbn_equivalente) or e.isbn_13 in (isbn, isbn_equivalente)
    ) then
        raise exception 'El ISBN ya está registrado. Revisá la coincidencia en Buscar.';
    end if;

    if obra is null then
        select array_agg(a.id) into autores from public.autores a
        where a.nombre_normalizado = lower(autor);
        if cardinality(autores) > 1 or exists (
            select 1 from public.autores a where a.id = autores[1] and a.estado_verificacion = 'rechazada'
        ) then
            raise exception 'El nombre del autor requiere revisión.';
        end if;
        autor_id := autores[1];
        if autor_id is null then
            insert into public.autores (nombre, nombre_normalizado, estado_verificacion)
            values (autor, lower(autor), 'pendiente') returning id into autor_id;
        end if;
        insert into public.obras (titulo, titulo_normalizado, estado_verificacion, alta_manual)
        values (titulo, lower(titulo), 'pendiente', true) returning id into obra;
        insert into public.obras_autores (obra_id, autor_id, orden_autoria, rol)
        values (obra, autor_id, 1, 'autor');
    end if;

    if exists (select 1 from public.biblioteca_usuario b where b.usuario_id = lector and b.obra_id = obra) then
        raise exception 'La obra ya está en tu biblioteca.';
    end if;
    insert into public.ediciones (obra_id, isbn_10, isbn_13, formato, estado_verificacion, alta_manual)
    values (obra, case when length(isbn) = 10 then isbn end,
        case when length(isbn) = 13 then isbn end, 'otro', 'pendiente', true)
    returning id into edicion;
    if not public.agregar_libro_biblioteca(obra, edicion) then
        raise exception 'La obra ya está en tu biblioteca.';
    end if;
    return edicion;
end;
$$;

revoke execute on function public.alta_manual_biblioteca(text, text, text, uuid, uuid) from public, anon;
grant execute on function public.alta_manual_biblioteca(text, text, text, uuid, uuid) to authenticated;

commit;
