begin;

create or replace function public.obtener_mi_saldo_puntos()
returns bigint
language sql
stable
security invoker
set search_path = ''
as $$
    select coalesce(sum(
        case when m.tipo_movimiento = 'descuento' then -abs(m.puntos::bigint)
             else m.puntos::bigint
        end
    ), 0)::bigint
    from public.movimientos_puntos m
    where m.usuario_id = (select auth.uid());
$$;

revoke all on function public.obtener_mi_saldo_puntos() from public, anon;
grant execute on function public.obtener_mi_saldo_puntos() to authenticated;

commit;
