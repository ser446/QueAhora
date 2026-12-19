begin;

create table if not exists public.altas_manuales_rechazadas (
    edicion_id uuid primary key references public.ediciones(id) on delete cascade,
    revisada_por uuid not null,
    revisada_en timestamptz not null default now()
);
alter table public.altas_manuales_rechazadas enable row level security;
revoke all on public.altas_manuales_rechazadas from public, anon, authenticated;

create or replace function public.rechazar_alta_manual(p_edicion_id uuid)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
    if not exists (select 1 from public.administradores a where a.usuario_id = auth.uid()) then
        raise exception 'Solo Administración puede rechazar las altas.' using errcode = '42501';
    end if;

    perform 1 from public.ediciones e
    join public.obras o on o.id = e.obra_id
    where e.id = p_edicion_id and e.alta_manual
      and e.estado_verificacion = 'pendiente'
      and o.estado_verificacion in ('pendiente', 'verificada')
    for update of o, e;

    if not found then
        raise exception 'El alta ya no está pendiente.';
    end if;

    -- Conserva el estado que permite al dueño acceder desde su biblioteca.
    insert into public.altas_manuales_rechazadas (edicion_id, revisada_por)
    values (p_edicion_id, auth.uid())
    on conflict (edicion_id) do nothing;
end;
$$;

create or replace function public.impedir_publicacion_alta_rechazada()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
    if exists (select 1 from public.altas_manuales_rechazadas r where r.edicion_id = old.id) then
        raise exception 'El alta fue rechazada y quedó en la biblioteca privada.';
    end if;
    return new;
end;
$$;

drop trigger if exists impedir_publicacion_alta_rechazada on public.ediciones;
create trigger impedir_publicacion_alta_rechazada
before update of estado_verificacion, tapa_ruta, alta_manual on public.ediciones
for each row
when (
    (new.estado_verificacion = 'verificada' and new.estado_verificacion is distinct from old.estado_verificacion)
    or (new.tapa_ruta is not null and new.tapa_ruta is distinct from old.tapa_ruta)
    or (old.alta_manual and not new.alta_manual)
)
execute function public.impedir_publicacion_alta_rechazada();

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
      and not exists (select 1 from public.altas_manuales_rechazadas r where r.edicion_id = e.id)
      and o.estado_verificacion in ('pendiente', 'verificada')
    order by o.titulo, e.id;
end;
$$;

revoke all on function public.rechazar_alta_manual(uuid), public.listar_altas_manuales_pendientes() from public, anon;
grant execute on function public.rechazar_alta_manual(uuid), public.listar_altas_manuales_pendientes() to authenticated;
revoke all on function public.impedir_publicacion_alta_rechazada() from public, anon, authenticated;

commit;
