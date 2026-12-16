begin;

create or replace function public.editar_datos_edicion(
    p_edicion_id uuid, p_editorial text, p_anio integer, p_paginas integer
)
returns void
language plpgsql security definer
set search_path = ''
as $$
begin
    if not exists (select 1 from public.administradores a where a.usuario_id = auth.uid()) then
        raise exception 'Solo Administración puede editar las ediciones.' using errcode = '42501';
    end if;

    if char_length(btrim(p_editorial)) > 200
       or (p_anio is not null and p_anio not between 1 and 9999)
       or (p_paginas is not null and p_paginas not between 1 and 32767) then
        raise exception 'Revisá la editorial, el año y las páginas.';
    end if;

    update public.ediciones e
    set editorial = nullif(btrim(p_editorial), ''),
        anio_publicacion = p_anio,
        paginas = p_paginas
    where e.id = p_edicion_id
      and e.estado_verificacion in ('pendiente', 'verificada')
      and exists (
          select 1 from public.obras o where o.id = e.obra_id
          and o.estado_verificacion in ('pendiente', 'verificada')
      )
      and not exists (
          select 1 from public.altas_manuales_rechazadas r where r.edicion_id = e.id
      );

    if not found then
        raise exception 'La edición ya no está disponible para editar.';
    end if;
end;
$$;

revoke all on function public.editar_datos_edicion(uuid, text, integer, integer) from public, anon;
grant execute on function public.editar_datos_edicion(uuid, text, integer, integer) to authenticated;

commit;
