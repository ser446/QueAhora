begin;

alter table public.importacion_detalles add column if not exists autor_corregido text;
alter table public.importacion_detalles add column if not exists autoria_corregida jsonb;
alter table public.importacion_detalles add column if not exists fecha_fin_corregida date;
alter table public.obras_autores
    add column if not exists rol text not null default 'autor'
    check (rol in ('autor', 'compilador', 'coordinador'));

create or replace function public.procesar_importacion_interna(
    p_origen text, p_lote_id uuid, p_numero_fila integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    lote public.importaciones%rowtype;
    fila record;
    lector uuid := auth.uid();
    titulo text;
    creditos jsonb;
    credito record;
    autores_ids uuid[];
    clave_titulo text;
    isbn10 text;
    isbn13 text;
    isbn text;
    obra uuid;
    edicion uuid;
    autor_id uuid;
    entrada uuid;
    coincidencias uuid[];
    ediciones uuid[];
    estado_lectura text;
    fecha_texto text;
    fecha_fin date;
    partes text[];
    razon text;
    incorporados integer;
    duplicados integer;
    pendientes integer;
    total_errores integer;
begin
    if lector is null then
        raise exception 'Iniciá sesión para procesar tu importación.' using errcode = '42501';
    end if;

    -- Serializa las altas entre importaciones, también para las obras sin ISBN.
    perform pg_catalog.pg_advisory_xact_lock(761528094::bigint);
    select i.* into lote
    from public.importaciones i
    where i.usuario_id = lector and i.origen = p_origen
      and (p_lote_id is null or i.id = p_lote_id)
    order by i.creado_en desc, i.id desc
    limit 1 for update;

    if not found then
        raise exception 'Todavía no tenés un archivo registrado de ese origen.';
    end if;

    for fila in
        select d.id, d.titulo_original, coalesce(d.autor_corregido, d.autor_original) as autor_original, d.autoria_corregida, d.fecha_fin_corregida, f.datos
        from public.importacion_detalles d
        join public.importacion_filas_originales f on f.detalle_id = d.id
        where d.importacion_id = lote.id and d.estado = 'pendiente'
          and (p_numero_fila is null or d.numero_fila = p_numero_fila)
        order by d.numero_fila
        for update of d
    loop
        begin
            razon := null;
            fecha_fin := null;
            obra := null;
            edicion := null;
            titulo := nullif(btrim(fila.titulo_original), '');
            creditos := coalesce(fila.autoria_corregida, case
                when nullif(btrim(fila.autor_original), '') is not null then
                    jsonb_build_array(jsonb_build_object('nombre', btrim(fila.autor_original), 'rol', 'autor'))
            end);
            clave_titulo := lower(regexp_replace(titulo, '[[:space:]]+', ' ', 'g'));
            isbn := upper(regexp_replace(coalesce(fila.datos->>'ISBN', ''), '[-[:space:]="]', '', 'g'));
            isbn10 := case when isbn ~ '^[0-9]{9}[0-9X]$' then isbn end;
            isbn13 := case when isbn ~ '^[0-9]{13}$' then isbn end;
            if lote.origen = 'goodreads' then
                isbn := regexp_replace(coalesce(fila.datos->>'ISBN13', ''), '[-[:space:]="]', '', 'g');
                isbn13 := coalesce(case when isbn ~ '^[0-9]{13}$' then isbn end, isbn13);
                estado_lectura := case fila.datos->>'Exclusive Shelf'
                    when 'read' then 'terminado' when 'currently-reading' then 'leyendo'
                    when 'to-read' then 'pendiente' end;
                fecha_texto := btrim(fila.datos->>'Date Read');
                partes := regexp_match(fecha_texto, '^([0-9]{4})[-/]([0-9]{1,2})[-/]([0-9]{1,2})$');
            else
                estado_lectura := case fila.datos->>'Estado'
                    when '¡Lo terminé de leer!' then 'terminado' when 'Leyendo ahora' then 'leyendo' end;
                fecha_texto := btrim(split_part(fila.datos->>'Registro de lectura n.º 1 - Período de lectura', '~', 2));
                partes := regexp_match(fecha_texto, '^([0-9]{1,2})/([0-9]{1,2})/([0-9]{4})$');
                if partes is not null then
                    partes := array[partes[3], partes[2], partes[1]];
                end if;
            end if;

            if estado_lectura = 'terminado' and fila.fecha_fin_corregida is not null then
                fecha_fin := fila.fecha_fin_corregida;
            elsif estado_lectura = 'terminado' and partes is not null then
                begin
                    fecha_fin := make_date(partes[1]::integer, partes[2]::integer, partes[3]::integer);
                exception when datetime_field_overflow then
                    fecha_fin := null;
                end;
            end if;

            if titulo is null or creditos is null then
                razon := 'Falta el título o el autor.';
            elsif estado_lectura is null then
                razon := 'Estado de lectura sin equivalencia.';
            elsif estado_lectura = 'terminado' and (
                fecha_fin is null or fecha_fin > (now() at time zone 'America/Argentina/Buenos_Aires')::date
            ) then
                razon := 'Falta una fecha de finalización válida.';
            end if;

            if razon is null then
                select array(
                    select o.id from public.obras o
                    where lower(regexp_replace(btrim(o.titulo), '[[:space:]]+', ' ', 'g')) = clave_titulo
                      and not exists (
                          select 1 from jsonb_to_recordset(creditos) as c(nombre text, rol text)
                          where not exists (
                              select 1 from public.obras_autores oa
                              join public.autores a on a.id = oa.autor_id
                              where oa.obra_id = o.id and oa.rol = c.rol
                                and lower(regexp_replace(btrim(a.nombre), '[[:space:]]+', ' ', 'g')) =
                                    lower(regexp_replace(c.nombre, '[[:space:]]+', ' ', 'g'))
                          )
                      )
                ) into coincidencias;
                select array(select e.id from public.ediciones e
                    where e.isbn_10 = isbn10 or e.isbn_13 = isbn13
                ) into ediciones;

                if cardinality(ediciones) > 1 or cardinality(coincidencias) > 1 then
                    razon := 'Hay más de una coincidencia posible.';
                elsif cardinality(ediciones) = 1 then
                    edicion := ediciones[1];
                    select e.obra_id into obra from public.ediciones e
                    where e.id = edicion and e.estado_verificacion is distinct from 'rechazada';
                    if obra is null or (cardinality(coincidencias) = 1 and coincidencias[1] <> obra)
                       or exists (
                           select 1 from jsonb_to_recordset(creditos) as c(nombre text, rol text)
                           where not exists (
                               select 1 from public.obras_autores oa
                               join public.autores a on a.id = oa.autor_id
                               where oa.obra_id = obra and oa.rol = c.rol
                                 and a.estado_verificacion is distinct from 'rechazada'
                                 and lower(regexp_replace(btrim(a.nombre), '[[:space:]]+', ' ', 'g')) =
                                     lower(regexp_replace(c.nombre, '[[:space:]]+', ' ', 'g'))
                           )
                       ) then
                        razon := 'El ISBN y la obra requieren revisión.';
                    end if;
                else
                    obra := coincidencias[1];
                    if obra is null and jsonb_array_length(creditos) > 1 and exists (
                        select 1 from public.obras o
                        where lower(regexp_replace(btrim(o.titulo), '[[:space:]]+', ' ', 'g')) = clave_titulo
                    ) then
                        razon := 'Ya existe una obra con ese título. Revisá la coincidencia.';
                    end if;
                end if;

                if exists(select 1 from public.obras o where o.id = obra and o.estado_verificacion = 'rechazada') then
                    razon := 'La obra del catálogo requiere revisión.';
                end if;
            end if;

            if razon is not null then
                update public.importacion_detalles set estado = 'requiere_revision', motivo = razon
                where id = fila.id;
                continue;
            end if;

            if obra is null then
                autores_ids := array[]::uuid[];
                for credito in
                    select item->>'nombre' as nombre,
                           lower(regexp_replace(item->>'nombre', '[[:space:]]+', ' ', 'g')) as clave
                    from jsonb_array_elements(creditos) with ordinality as c(item, posicion)
                    order by posicion
                loop
                    select array(select a.id from public.autores a
                        where lower(regexp_replace(btrim(a.nombre), '[[:space:]]+', ' ', 'g')) = credito.clave
                    ) into coincidencias;
                    if cardinality(coincidencias) > 1 or exists(
                        select 1 from public.autores a where a.id = coincidencias[1] and a.estado_verificacion = 'rechazada'
                    ) then
                        razon := 'La identidad de un autor o colaborador requiere revisión.';
                        exit;
                    end if;
                    autores_ids := array_append(autores_ids, coincidencias[1]);
                end loop;

                if razon is not null then
                    update public.importacion_detalles set estado = 'requiere_revision', motivo = razon
                    where id = fila.id;
                    continue;
                end if;

                insert into public.obras (titulo, titulo_normalizado, estado_verificacion)
                values (titulo, clave_titulo, 'pendiente') returning id into obra;
                for credito in
                    select item->>'nombre' as nombre, item->>'rol' as rol, posicion
                    from jsonb_array_elements(creditos) with ordinality as c(item, posicion)
                    order by posicion
                loop
                    autor_id := autores_ids[credito.posicion::integer];
                    if autor_id is null then
                        insert into public.autores (nombre, nombre_normalizado, estado_verificacion)
                        values (credito.nombre, lower(regexp_replace(credito.nombre, '[[:space:]]+', ' ', 'g')), 'pendiente')
                        returning id into autor_id;
                    end if;
                    insert into public.obras_autores (obra_id, autor_id, orden_autoria, rol)
                    values (obra, autor_id, credito.posicion::integer, credito.rol);
                end loop;
            end if;

            select b.id into entrada from public.biblioteca_usuario b
            where b.usuario_id = lector and b.obra_id = obra;
            if entrada is not null then
                update public.importacion_detalles
                set estado = 'duplicado', obra_id = obra, edicion_id = edicion
                where id = fila.id;
                continue;
            end if;

            if edicion is null and (isbn10 is not null or isbn13 is not null) then
                insert into public.ediciones (obra_id, isbn_10, isbn_13, formato, estado_verificacion)
                values (obra, isbn10, isbn13, 'otro', 'pendiente')
                returning id into edicion;
            end if;

            insert into public.biblioteca_usuario (usuario_id, obra_id, edicion_id, origen)
            values (lector, obra, edicion, lote.origen)
            on conflict (usuario_id, obra_id) do nothing returning id into entrada;

            if entrada is null then
                update public.importacion_detalles
                set estado = 'duplicado', obra_id = obra, edicion_id = edicion
                where id = fila.id;
                continue;
            end if;

            insert into public.lecturas (biblioteca_id, estado, fecha_fin, es_relectura)
            values (entrada, estado_lectura, fecha_fin, false);
            update public.importacion_detalles
            set estado = 'incorporado', obra_id = obra, edicion_id = edicion
            where id = fila.id;
        exception when integrity_constraint_violation or data_exception then
            update public.importacion_detalles
            set estado = 'error', motivo = 'Los datos no cumplen las restricciones del catálogo.'
            where id = fila.id;
        end;
    end loop;

    select count(*) filter (where d.estado = 'incorporado'),
           count(*) filter (where d.estado = 'duplicado'),
           count(*) filter (where d.estado in ('pendiente', 'requiere_revision')),
           count(*) filter (where d.estado = 'error')
    into incorporados, duplicados, pendientes, total_errores
    from public.importacion_detalles d where d.importacion_id = lote.id;

    update public.importaciones
    set estado = case when pendientes + total_errores > 0 then 'parcial' else 'completada' end,
        libros_incorporados = incorporados, duplicados_detectados = duplicados,
        pendientes_revision = pendientes, errores = total_errores,
        ultima_actividad_en = now(), finalizado_en = now()
    where id = lote.id;

    return jsonb_build_object('incorporados', incorporados, 'duplicados', duplicados,
                              'pendientes', pendientes, 'errores', total_errores);
end;
$$;

revoke execute on function public.procesar_importacion_interna(text, uuid, integer)
    from public, anon, authenticated;

create or replace function public.procesar_ultima_importacion(p_origen text)
returns jsonb
language sql
security definer
set search_path = ''
as $$
    select public.procesar_importacion_interna(p_origen, null, null);
$$;

create or replace function public.completar_autor_importacion(
    p_lote_id uuid, p_numero_fila integer, p_autor text
)
returns table (estado text, motivo text)
language plpgsql
security definer
set search_path = ''
as $$
begin
    if nullif(btrim(p_autor), '') is null then
        raise exception 'Completá el nombre del autor.';
    end if;

    perform pg_catalog.pg_advisory_xact_lock(761528094::bigint);
    update public.importacion_detalles d
    set autor_corregido = btrim(p_autor), estado = 'pendiente', motivo = null
    from public.importaciones i
    where i.id = p_lote_id and i.usuario_id = auth.uid() and i.origen = 'bookmory'
      and d.importacion_id = i.id and d.numero_fila = p_numero_fila
      and d.estado = 'requiere_revision'
      and d.motivo = 'Falta el título o el autor.'
      and nullif(btrim(d.titulo_original), '') is not null
      and nullif(btrim(d.autor_original), '') is null;

    if not found then
        raise exception 'Esa fila ya no está disponible para completar el autor.';
    end if;

    perform public.procesar_importacion_interna('bookmory', p_lote_id, p_numero_fila);

    return query
    select d.estado, d.motivo from public.importacion_detalles d
    where d.importacion_id = p_lote_id and d.numero_fila = p_numero_fila;
end;
$$;

create or replace function public.completar_autoria_importacion(
    p_lote_id uuid, p_numero_fila integer, p_creditos jsonb
)
returns table (estado text, motivo text)
language plpgsql
security definer
set search_path = ''
as $$
declare
    creditos jsonb;
begin
    if p_creditos is null or jsonb_typeof(p_creditos) <> 'array' then
        raise exception 'Ingresá al menos un autor.';
    end if;

    select jsonb_agg(jsonb_build_object('nombre', btrim(c->>'nombre'), 'rol', c->>'rol') order by posicion)
    into creditos
    from jsonb_array_elements(p_creditos) with ordinality as lista(c, posicion)
    where jsonb_typeof(c->'nombre') = 'string' and nullif(btrim(c->>'nombre'), '') is not null
      and c->>'rol' in ('autor', 'compilador', 'coordinador');

    if creditos is null or jsonb_array_length(creditos) <> jsonb_array_length(p_creditos)
       or not exists (select 1 from jsonb_array_elements(creditos) c where c->>'rol' = 'autor')
       or exists (
           select 1 from jsonb_array_elements(creditos) c
           group by lower(regexp_replace(c->>'nombre', '[[:space:]]+', ' ', 'g'))
           having count(*) > 1
       ) then
        raise exception 'Ingresá nombres distintos y al menos un autor.';
    end if;

    perform pg_catalog.pg_advisory_xact_lock(761528094::bigint);
    update public.importacion_detalles d
    set autoria_corregida = creditos, estado = 'pendiente', motivo = null
    from public.importaciones i
    where i.id = p_lote_id and i.usuario_id = auth.uid() and i.origen = 'bookmory'
      and d.importacion_id = i.id and d.numero_fila = p_numero_fila
      and d.estado = 'requiere_revision'
      and d.motivo in ('Falta el título o el autor.', 'La identidad de un autor o colaborador requiere revisión.',
                       'La identidad del autor requiere revisión.', 'Ya existe una obra con ese título. Revisá la coincidencia.',
                       'Hay más de una coincidencia posible.', 'El ISBN y la obra requieren revisión.',
                       'La obra del catálogo requiere revisión.')
      and nullif(btrim(d.titulo_original), '') is not null
      and nullif(btrim(d.autor_original), '') is null;

    if not found then
        raise exception 'Esa fila ya no está disponible para completar la autoría.';
    end if;

    perform public.procesar_importacion_interna('bookmory', p_lote_id, p_numero_fila);
    return query
    select d.estado, d.motivo from public.importacion_detalles d
    where d.importacion_id = p_lote_id and d.numero_fila = p_numero_fila;
end;
$$;

revoke execute on function public.completar_autoria_importacion(uuid, integer, jsonb) from public, anon;
grant execute on function public.completar_autoria_importacion(uuid, integer, jsonb) to authenticated;

revoke execute on function public.procesar_ultima_importacion(text) from public, anon;
grant execute on function public.procesar_ultima_importacion(text) to authenticated;
revoke execute on function public.completar_autor_importacion(uuid, integer, text) from public, anon;
grant execute on function public.completar_autor_importacion(uuid, integer, text) to authenticated;

create or replace function public.completar_fecha_importacion(
    p_lote_id uuid, p_numero_fila integer, p_fecha_fin date
)
returns table (estado text, motivo text)
language plpgsql
security definer
set search_path = ''
as $$
begin
    if p_fecha_fin is null or not isfinite(p_fecha_fin) or p_fecha_fin < date '0001-01-01'
       or p_fecha_fin > (now() at time zone 'America/Argentina/Buenos_Aires')::date then
        raise exception 'Ingresá una fecha de finalización válida y que no sea futura.';
    end if;

    perform pg_catalog.pg_advisory_xact_lock(761528094::bigint);
    update public.importacion_detalles d
    set fecha_fin_corregida = p_fecha_fin, estado = 'pendiente', motivo = null
    from public.importaciones i
    where i.id = p_lote_id and i.usuario_id = auth.uid() and i.origen = 'goodreads'
      and d.importacion_id = i.id and d.numero_fila = p_numero_fila
      and d.estado = 'requiere_revision' and d.motivo = 'Falta una fecha de finalización válida.';

    if not found then
        raise exception 'Esa fila ya no está disponible para corregir la fecha.';
    end if;

    perform public.procesar_importacion_interna('goodreads', p_lote_id, p_numero_fila);
    return query
    select d.estado, d.motivo from public.importacion_detalles d
    where d.importacion_id = p_lote_id and d.numero_fila = p_numero_fila;
end;
$$;

revoke execute on function public.completar_fecha_importacion(uuid, integer, date) from public, anon;
grant execute on function public.completar_fecha_importacion(uuid, integer, date) to authenticated;

commit;
