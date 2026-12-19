begin;

create or replace function public.listar_altas_manuales_pendientes()
returns table (edicion_id uuid, titulo text, autoria text, isbn text, formato text)
language plpgsql stable security definer
set search_path = ''
as $$
begin
    if not exists (select 1 from public.administradores a where a.usuario_id = auth.uid()) then
        raise exception 'Solo Administración puede revisar las altas.' using errcode = '42501';
    end if;

    return query
    select e.id, o.titulo::text,
           (select string_agg(a.nombre, ', ' order by oa.orden_autoria, a.nombre)
            from public.obras_autores oa join public.autores a on a.id = oa.autor_id
            where oa.obra_id = o.id),
           coalesce(e.isbn_13, e.isbn_10)::text, e.formato::text
    from public.ediciones e
    join public.obras o on o.id = e.obra_id
    where e.alta_manual and e.estado_verificacion = 'pendiente'
      and o.estado_verificacion in ('pendiente', 'verificada')
    order by o.titulo, e.id;
end;
$$;

create or replace function public.aprobar_alta_manual(p_edicion_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
    v_obra_id uuid;
    v_estado_edicion text;
    v_estado_obra text;
begin
    if not exists (select 1 from public.administradores a where a.usuario_id = auth.uid()) then
        raise exception 'Solo Administración puede aprobar las altas.' using errcode = '42501';
    end if;

    select o.id, e.estado_verificacion, o.estado_verificacion
    into v_obra_id, v_estado_edicion, v_estado_obra
    from public.ediciones e
    join public.obras o on o.id = e.obra_id
    where e.id = p_edicion_id and e.alta_manual
    for update of o, e;

    if not found or v_estado_obra is null or v_estado_obra not in ('pendiente', 'verificada') then
        raise exception 'El alta ya no está disponible.';
    end if;
    if v_estado_edicion = 'verificada' then
        return;
    end if;
    if v_estado_edicion is distinct from 'pendiente' then
        raise exception 'El alta ya no está pendiente.';
    end if;

    update public.obras set estado_verificacion = 'verificada'
    where id = v_obra_id and estado_verificacion = 'pendiente';

    update public.ediciones set estado_verificacion = 'verificada'
    where id = p_edicion_id;
end;
$$;

revoke all on function public.listar_altas_manuales_pendientes(), public.aprobar_alta_manual(uuid) from public, anon;
grant execute on function public.listar_altas_manuales_pendientes(), public.aprobar_alta_manual(uuid) to authenticated;

commit;
