begin;

create or replace function public.cargar_novedad_editorial(
    p_titulo text, p_autor text, p_isbn text, p_editorial text, p_anio integer, p_paginas integer
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
    v_titulo text := regexp_replace(btrim(p_titulo), '[[:space:]]+', ' ', 'g');
    autor text := regexp_replace(btrim(p_autor), '[[:space:]]+', ' ', 'g');
    editorial text := btrim(p_editorial);
    isbn text := regexp_replace(p_isbn, '[-[:space:]]', '', 'g');
    isbn10 text;
    control integer;
    v_autor_id uuid;
    v_obra_id uuid;
    edicion_id uuid;
    autores uuid[];
    obras uuid[];
begin
    if not exists (select 1 from public.administradores where usuario_id = auth.uid()) then
        raise exception 'Solo Administración puede cargar novedades.' using errcode = '42501';
    end if;
    if coalesce(char_length(v_titulo), 0) not between 1 and 300
       or coalesce(char_length(autor), 0) not between 1 and 200
       or coalesce(char_length(editorial), 0) not between 1 and 200 then
        raise exception 'Completá el título, el autor y la editorial.';
    end if;
    if isbn is null or isbn !~ '^97[89][0-9]{10}$' then
        raise exception 'Ingresá un ISBN-13 válido.';
    end if;
    select sum(substr(isbn, i, 1)::integer * case when i % 2 = 0 then 3 else 1 end)
    into control from generate_series(1, 13) as i;
    if control % 10 <> 0 then
        raise exception 'Revisá el dígito de control del ISBN.';
    end if;
    if left(isbn, 3) = '978' then
        isbn10 := substr(isbn, 4, 9);
        select (11 - sum(substr(isbn10, i, 1)::integer * (11 - i)) % 11) % 11
        into control from generate_series(1, 9) as i;
        isbn10 := isbn10 || case when control = 10 then 'X' else control::text end;
    end if;
    if (p_anio is not null and p_anio not between 1 and 9999)
       or (p_paginas is not null and p_paginas not between 1 and 32767) then
        raise exception 'Revisá el año de publicación y las páginas.';
    end if;

    perform pg_catalog.pg_advisory_xact_lock(761528094::bigint);

    if exists (select 1 from public.ediciones e where e.isbn_13 = isbn or e.isbn_10 = isbn10) then
        raise exception 'Ese ISBN ya está registrado en el catálogo.';
    end if;

    select array_agg(a.id) into autores from public.autores a
    where a.nombre_normalizado = lower(autor);
    if cardinality(autores) > 1 or exists (
        select 1 from public.autores a where a.id = autores[1] and a.estado_verificacion = 'rechazada'
    ) then
        raise exception 'El nombre del autor requiere revisión.';
    end if;
    v_autor_id := autores[1];
    if v_autor_id is null then
        insert into public.autores (nombre, nombre_normalizado, estado_verificacion)
        values (autor, lower(autor), 'pendiente') returning id into v_autor_id;
    end if;

    select array_agg(o.id) into obras
    from public.obras o
    where o.titulo_normalizado = lower(v_titulo)
      and exists (
          select 1 from public.obras_autores oa
          where oa.obra_id = o.id and oa.autor_id = v_autor_id and oa.rol = 'autor'
      );
    if cardinality(obras) > 1 or exists (
        select 1 from public.obras o where o.id = obras[1]
          and (o.estado_verificacion = 'rechazada'
               or (o.alta_manual and o.estado_verificacion is distinct from 'verificada'))
    ) then
        raise exception 'La obra existente requiere revisión antes de agregar otra edición.';
    end if;
    v_obra_id := obras[1];
    if v_obra_id is null then
        insert into public.obras (titulo, titulo_normalizado, estado_verificacion)
        values (v_titulo, lower(v_titulo), 'verificada') returning id into v_obra_id;
        insert into public.obras_autores (obra_id, autor_id, orden_autoria, rol)
        values (v_obra_id, v_autor_id, 1, 'autor');
    end if;

    insert into public.ediciones (obra_id, isbn_13, editorial, anio_publicacion, paginas, formato, estado_verificacion)
    values (v_obra_id, isbn, editorial, p_anio, p_paginas, 'otro', 'verificada')
    returning id into edicion_id;
    return edicion_id;
end;
$$;

revoke all on function public.cargar_novedad_editorial(text, text, text, text, integer, integer) from public, anon;
grant execute on function public.cargar_novedad_editorial(text, text, text, text, integer, integer) to authenticated;

commit;
