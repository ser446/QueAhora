begin;

create table if not exists public.trivias_diarias (
    id uuid primary key default gen_random_uuid(),
    fecha date not null unique,
    pregunta text not null check (length(btrim(pregunta)) > 0),
    opciones text[] not null check (array_ndims(opciones) = 1 and array_lower(opciones, 1) = 1 and cardinality(opciones) between 2 and 5),
    opcion_correcta integer not null check (opcion_correcta between 1 and cardinality(opciones))
);

create table if not exists public.trivias_respuestas (
    trivia_id uuid not null references public.trivias_diarias(id),
    usuario_id uuid not null references public.usuarios(id) on delete cascade,
    opcion integer not null check (opcion between 1 and 5),
    correcta boolean not null,
    primary key (trivia_id, usuario_id)
);

alter table public.trivias_diarias enable row level security;
alter table public.trivias_respuestas enable row level security;
revoke all on public.trivias_diarias, public.trivias_respuestas from public, anon, authenticated;

create or replace function public.obtener_trivia_diaria()
returns table (id uuid, pregunta text, opciones text[], opcion_elegida integer, correcta boolean)
language sql stable security definer
set search_path = ''
as $$
    select t.id, t.pregunta, t.opciones, r.opcion, r.correcta
    from public.trivias_diarias t
    left join public.trivias_respuestas r on r.trivia_id = t.id and r.usuario_id = (select auth.uid())
    where auth.uid() is not null
      and t.fecha = (now() at time zone 'America/Argentina/Buenos_Aires')::date;
$$;

create or replace function public.responder_trivia_diaria(p_trivia_id uuid, p_opcion integer)
returns table (opcion_elegida integer, correcta boolean)
language plpgsql security definer
set search_path = ''
as $$
declare
    lector uuid := auth.uid();
    trivia public.trivias_diarias%rowtype;
    acierto boolean;
begin
    if lector is null then
        raise exception 'Ingresá para responder la trivia.' using errcode = '42501';
    end if;

    select t.* into trivia from public.trivias_diarias t
    where t.id = p_trivia_id
      and t.fecha = (now() at time zone 'America/Argentina/Buenos_Aires')::date
    for share;

    if not found then
        raise exception 'Esta pregunta ya no está disponible. Volvé a Inicio.';
    end if;
    if p_opcion is null or p_opcion not between 1 and cardinality(trivia.opciones) then
        raise exception 'Elegí una opción válida.';
    end if;
    acierto := p_opcion = trivia.opcion_correcta;

    insert into public.trivias_respuestas (trivia_id, usuario_id, opcion, correcta)
    values (trivia.id, lector, p_opcion, acierto)
    on conflict (trivia_id, usuario_id) do nothing;

    if found and acierto then
        insert into public.movimientos_puntos (
            usuario_id, tipo_movimiento, concepto, puntos, referencia_id,
            fecha_actividad, clave_operacion, cuenta_para_cupo_diario
        )
        values (
            lector, 'acreditacion', 'trivia', 1, trivia.id, trivia.fecha,
            'trivia:' || lector::text || ':' || trivia.fecha::text, false
        )
        on conflict (clave_operacion) where clave_operacion is not null do nothing;
    end if;

    return query
    select r.opcion, r.correcta from public.trivias_respuestas r
    where r.trivia_id = trivia.id and r.usuario_id = lector;
end;
$$;

revoke all on function public.obtener_trivia_diaria(), public.responder_trivia_diaria(uuid, integer) from public, anon;
grant execute on function public.obtener_trivia_diaria(), public.responder_trivia_diaria(uuid, integer) to authenticated;

commit;
