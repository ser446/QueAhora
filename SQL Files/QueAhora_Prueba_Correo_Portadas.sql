begin;

create or replace function public.obtener_aviso_portada_prueba(p_titulo text)
returns table (ruta text, titulo text, aprobada boolean, fundamento text)
language sql stable security definer
set search_path = ''
as $$
    select c.ruta, c.titulo, d.aprobada, d.fundamento
    from public.cola_correos_portadas c
    join public.decisiones_portadas d on d.ruta = c.ruta
    where c.titulo = p_titulo and c.enviado_en is null
    order by c.creado_en desc, c.ruta
    limit 1;
$$;

revoke all on function public.obtener_aviso_portada_prueba(text) from public, anon, authenticated;
grant execute on function public.obtener_aviso_portada_prueba(text) to service_role;
notify pgrst, 'reload schema';
commit;
