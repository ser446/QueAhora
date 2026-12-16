begin;

create or replace function public.obtener_resumen_admin()
returns table (
    usuarios_total bigint,
    usuarios_ultimos_30_dias bigint,
    altas_pendientes bigint,
    portadas_pendientes bigint
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
    if not exists (select 1 from public.administradores a where a.usuario_id = auth.uid()) then
        raise exception 'Solo Administración puede consultar el resumen.' using errcode = '42501';
    end if;

    return query
    with cuentas as (
        select count(*) as total,
               count(*) filter (where u.created_at >= now() - interval '30 days') as recientes
        from auth.users u
        where u.confirmed_at is not null
          and u.deleted_at is null
          and not coalesce(u.is_anonymous, false)
          and (u.banned_until is null or u.banned_until <= now())
    )
    select c.total, c.recientes, p.altas_pendientes, p.portadas_pendientes
    from cuentas c
    cross join public.contar_pendientes_alerta_admin() p;
end;
$$;

revoke all on function public.obtener_resumen_admin() from public, anon, authenticated;
grant execute on function public.obtener_resumen_admin() to authenticated;

notify pgrst, 'reload schema';

commit;
