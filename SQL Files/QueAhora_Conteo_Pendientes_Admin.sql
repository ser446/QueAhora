begin;

create or replace function public.contar_pendientes_alerta_admin()
returns table (altas_pendientes bigint, portadas_pendientes bigint)
language sql stable security definer
set search_path = ''
as $$
    select (
        select count(*)
        from public.ediciones e
        join public.obras o on o.id = e.obra_id
        where e.alta_manual and e.estado_verificacion = 'pendiente'
          and o.estado_verificacion in ('pendiente', 'verificada')
          and not exists (
              select 1 from public.altas_manuales_rechazadas r where r.edicion_id = e.id
          )
    ), (
        select count(*)
        from storage.objects s
        join public.ediciones e on e.id = case
            when s.name ~ '^[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then split_part(s.name, '/', 2)::uuid end
        join public.obras o on o.id = e.obra_id
        where s.bucket_id = 'portadas-sugeridas'
          and e.tapa_ruta is null
          and e.estado_verificacion is distinct from 'rechazada'
          and o.estado_verificacion is distinct from 'rechazada'
          and not exists (select 1 from public.decisiones_portadas d where d.ruta = s.name)
    );
$$;

revoke all on function public.contar_pendientes_alerta_admin() from public, anon, authenticated;
grant execute on function public.contar_pendientes_alerta_admin() to service_role;

commit;
