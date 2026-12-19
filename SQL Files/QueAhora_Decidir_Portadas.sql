begin;

create table if not exists public.decisiones_portadas (
    ruta text primary key,
    aprobada boolean not null,
    fundamento text not null check (char_length(fundamento) between 1 and 500),
    revisada_por uuid not null,
    revisada_en timestamptz not null default now()
);

alter table public.decisiones_portadas enable row level security;
revoke all on public.decisiones_portadas from public, anon, authenticated;

create or replace function public.decidir_portada_sugerida(
    p_ruta text, p_aprobada boolean, p_fundamento text, p_archivo_publico text
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
    edicion uuid;
    fundamento text := nullif(btrim(p_fundamento), '');
begin
    if not exists (select 1 from public.administradores where usuario_id = auth.uid()) then
        raise exception 'Solo Administración puede revisar portadas.' using errcode = '42501';
    end if;
    if p_aprobada is null or fundamento is null or char_length(fundamento) > 500 then
        raise exception 'Indicá el fundamento de la decisión.';
    end if;

    select e.id into edicion
    from storage.objects s
    join public.ediciones e on e.id = case
        when s.name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then split_part(s.name, '/', 2)::uuid end
    join public.obras o on o.id = e.obra_id
    where s.bucket_id = 'portadas-sugeridas' and s.name = p_ruta
      and e.estado_verificacion is distinct from 'rechazada'
      and o.estado_verificacion is distinct from 'rechazada'
    for update of e;

    if not found then
        raise exception 'La sugerencia ya no está disponible.';
    end if;

    insert into public.decisiones_portadas (ruta, aprobada, fundamento, revisada_por)
    values (p_ruta, p_aprobada, fundamento, auth.uid())
    on conflict (ruta) do nothing;

    if not found then
        raise exception 'La sugerencia ya fue revisada.';
    end if;

    if p_aprobada then
        perform public.asignar_portada_edicion(edicion, p_archivo_publico);
    end if;
end;
$$;

revoke all on function public.decidir_portada_sugerida(text, boolean, text, text) from public, anon;
grant execute on function public.decidir_portada_sugerida(text, boolean, text, text) to authenticated;

create or replace function public.listar_portadas_pendientes()
returns table (
    ruta text, titulo text, autor text, editorial text, formato text,
    isbn text, fuente text, enviada_en timestamptz
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
    if not exists (select 1 from public.administradores where usuario_id = auth.uid()) then
        raise exception 'Solo Administración puede revisar portadas.' using errcode = '42501';
    end if;

    return query
    select s.name, o.titulo::text,
           coalesce((
               select string_agg(a.nombre, ', ' order by oa.orden_autoria, a.nombre)
               from public.obras_autores oa
               join public.autores a on a.id = oa.autor_id
               where oa.obra_id = o.id
           ), ''),
           e.editorial::text, e.formato::text, coalesce(e.isbn_13, e.isbn_10)::text,
           s.user_metadata->>'fuente', s.created_at
    from storage.objects s
    join public.ediciones e on e.id = case
        when s.name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        then split_part(s.name, '/', 2)::uuid end
    join public.obras o on o.id = e.obra_id
    where s.bucket_id = 'portadas-sugeridas'
      and not exists (select 1 from public.decisiones_portadas d where d.ruta = s.name)
      and e.tapa_ruta is null
      and e.estado_verificacion is distinct from 'rechazada'
      and o.estado_verificacion is distinct from 'rechazada'
    order by s.created_at desc, s.name;
end;
$$;

revoke all on function public.listar_portadas_pendientes() from public, anon;
grant execute on function public.listar_portadas_pendientes() to authenticated;

commit;
