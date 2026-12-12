begin;

create or replace function public.obtener_mi_actividad_lectora()
returns table (libros_leidos bigint, resenas bigint)
language sql
stable
security definer
set search_path = ''
as $$
    select
        count(*) filter (where exists (
            select 1 from public.lecturas l
            where l.biblioteca_id = b.id and l.estado = 'terminado'
        )),
        count(*) filter (where exists (
            select 1 from public.resenas r where r.biblioteca_id = b.id
        ))
    from public.biblioteca_usuario b
    where b.usuario_id = (select auth.uid());
$$;

revoke all on function public.obtener_mi_actividad_lectora() from public, anon;
grant execute on function public.obtener_mi_actividad_lectora() to authenticated;

commit;
