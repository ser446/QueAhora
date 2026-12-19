begin;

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
      and e.tapa_ruta is null
      and e.estado_verificacion is distinct from 'rechazada'
      and o.estado_verificacion is distinct from 'rechazada'
    order by s.created_at desc, s.name;
end;
$$;

revoke all on function public.listar_portadas_pendientes() from public, anon;
grant execute on function public.listar_portadas_pendientes() to authenticated;

commit;
