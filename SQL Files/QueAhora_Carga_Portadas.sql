begin;

drop policy if exists tapas_libros_insertar_administrador on storage.objects;
create policy tapas_libros_insertar_administrador on storage.objects
for insert to authenticated
with check (
    bucket_id = 'tapas-libros'
    and exists (select 1 from public.administradores where usuario_id = (select auth.uid()))
    and split_part(name, '/', 1) = 'administracion'
    and split_part(name, '/', 2) = (select auth.uid())::text
    and name ~ '^administracion/[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{32}\.(jpg|png|webp)$'
);

create or replace function public.asignar_portada_edicion(p_edicion uuid, p_ruta text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_usuario uuid := auth.uid();
    v_portada text;
begin
    if not exists (select 1 from public.administradores where usuario_id = v_usuario) then
        raise exception 'La cuenta no tiene acceso a Administración.' using errcode = '42501';
    end if;

    if p_ruta is null or p_edicion is null or not (
        p_ruta ~ ('^administracion/' || v_usuario || '/' || p_edicion || '/[0-9a-f]{32}\.(jpg|png|webp)$')
    ) then
        raise exception 'La ruta de la portada no corresponde a la edición.';
    end if;

    select e.tapa_ruta into strict v_portada
    from public.ediciones e
    where e.id = p_edicion and e.estado_verificacion is distinct from 'rechazada'
    for update;

    if v_portada = p_ruta then
        return;
    end if;
    if v_portada is not null then
        raise exception 'La edición ya tiene portada.';
    end if;
    if not exists (
        select 1 from storage.objects
        where bucket_id = 'tapas-libros' and name = p_ruta
    ) then
        raise exception 'No se encontró el archivo de la portada.';
    end if;

    update public.ediciones set tapa_ruta = p_ruta where id = p_edicion;
end;
$$;

revoke execute on function public.asignar_portada_edicion(uuid, text) from public, anon;
grant execute on function public.asignar_portada_edicion(uuid, text) to authenticated;

commit;
