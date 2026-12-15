begin;

drop policy if exists portadas_sugeridas_ver_propia on storage.objects;
create policy portadas_sugeridas_ver_propia on storage.objects
for select to authenticated
using (
    bucket_id = 'portadas-sugeridas'
    and split_part(name, '/', 1) = (select auth.uid())::text
);

create or replace function public.listar_mis_portadas_sugeridas()
returns table (biblioteca_id uuid, ruta text)
language sql stable security definer
set search_path = ''
as $$
    select b.id, s.name
    from public.biblioteca_usuario b
    join public.ediciones e on e.id = b.edicion_id
    join storage.objects s on s.bucket_id = 'portadas-sugeridas'
      and s.name = b.usuario_id::text || '/' || b.edicion_id::text
    where b.usuario_id = (select auth.uid())
      and e.tapa_ruta is null
      and e.estado_verificacion is distinct from 'rechazada';
$$;

revoke all on function public.listar_mis_portadas_sugeridas() from public, anon;
grant execute on function public.listar_mis_portadas_sugeridas() to authenticated;

commit;
