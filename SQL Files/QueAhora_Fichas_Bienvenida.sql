begin;

create or replace function public.obtener_ficha_recomendada(p_obra_id uuid)
returns table (
    titulo text, autor text, recomendacion text, sinopsis text,
    editorial text, anio integer, paginas integer, isbn text, tapa_ruta text
)
language sql stable security definer
set search_path = ''
as $$
    select o.titulo::text, r.autor, r.descripcion, o.descripcion::text,
           e.editorial::text, e.anio_publicacion::integer, e.paginas::integer,
           coalesce(e.isbn_13, e.isbn_10)::text, e.tapa_ruta::text
    from public.recomendados_bienvenida r
    join public.obras o on o.id = r.obra_id
    left join lateral (
        select ed.editorial, ed.anio_publicacion, ed.paginas, ed.isbn_13, ed.isbn_10, ed.tapa_ruta
        from public.ediciones ed
        where ed.obra_id = o.id
          and ed.estado_verificacion in ('pendiente', 'verificada')
          and (not ed.alta_manual or ed.estado_verificacion = 'verificada')
          and not exists (
              select 1 from public.altas_manuales_rechazadas a where a.edicion_id = ed.id
          )
        order by (ed.estado_verificacion = 'verificada') desc,
                 (ed.tapa_ruta is not null) desc, ed.id
        limit 1
    ) e on true
    where r.obra_id = p_obra_id
      and o.estado_verificacion in ('pendiente', 'verificada')
      and (not o.alta_manual or o.estado_verificacion = 'verificada');
$$;

revoke all on function public.obtener_ficha_recomendada(uuid) from public, anon, authenticated;
grant execute on function public.obtener_ficha_recomendada(uuid) to anon, authenticated;
notify pgrst, 'reload schema';

commit;
