begin;

create or replace function public.listar_trivias_programadas()
returns table (fecha date, pregunta text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
    if not exists (select 1 from public.administradores a where a.usuario_id = auth.uid()) then
        raise exception 'Solo Administración puede consultar la programación.' using errcode = '42501';
    end if;

    return query
    select t.fecha, t.pregunta
    from public.trivias_diarias t
    where t.fecha >= (now() at time zone 'America/Argentina/Buenos_Aires')::date
    order by t.fecha;
end;
$$;

create or replace function public.programar_trivia_diaria(
    p_fecha date, p_pregunta text, p_opciones text[], p_correcta integer
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
    opciones_limpias text[];
begin
    if not exists (select 1 from public.administradores a where a.usuario_id = auth.uid()) then
        raise exception 'Solo Administración puede programar preguntas.' using errcode = '42501';
    end if;

    if p_fecha is null or p_fecha < (now() at time zone 'America/Argentina/Buenos_Aires')::date then
        raise exception 'Elegí la fecha de hoy o una fecha futura.';
    end if;
    if coalesce(length(btrim(p_pregunta)), 0) not between 1 and 240 then
        raise exception 'Ingresá una pregunta de hasta 240 caracteres.';
    end if;
    if array_ndims(p_opciones) is distinct from 1 or cardinality(p_opciones) is distinct from 3
       or p_correcta is null or p_correcta not between 1 and 3 then
        raise exception 'Completá tres opciones y marcá la correcta.';
    end if;

    select array_agg(btrim(o.texto) order by o.posicion)
    into opciones_limpias
    from unnest(p_opciones) with ordinality as o(texto, posicion);

    if exists (
        select 1 from unnest(opciones_limpias) as o(texto)
        where coalesce(length(o.texto), 0) not between 1 and 120
    ) or (
        select count(distinct lower(o.texto)) from unnest(opciones_limpias) as o(texto)
    ) <> 3 then
        raise exception 'Ingresá tres opciones distintas de hasta 120 caracteres.';
    end if;

    insert into public.trivias_diarias (fecha, pregunta, opciones, opcion_correcta)
    values (p_fecha, btrim(p_pregunta), opciones_limpias, p_correcta)
    on conflict (fecha) do nothing;

    if not found then
        raise exception 'Ya hay una trivia agendada para esa fecha.';
    end if;
end;
$$;

revoke all on function public.listar_trivias_programadas(), public.programar_trivia_diaria(date, text, text[], integer) from public, anon;
grant execute on function public.listar_trivias_programadas(), public.programar_trivia_diaria(date, text, text[], integer) to authenticated;

commit;
