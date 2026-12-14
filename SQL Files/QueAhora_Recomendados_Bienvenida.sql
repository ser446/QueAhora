begin;

create table if not exists public.recomendados_bienvenida (
    posicion integer primary key check (posicion between 1 and 3),
    obra_id uuid not null unique,
    titulo text not null,
    autor text not null,
    descripcion text not null check (char_length(descripcion) between 1 and 240)
);

alter table public.recomendados_bienvenida enable row level security;
revoke all on public.recomendados_bienvenida from public, anon, authenticated;
grant select on public.recomendados_bienvenida to anon, authenticated;
drop policy if exists recomendados_bienvenida_lectura on public.recomendados_bienvenida;
create policy recomendados_bienvenida_lectura on public.recomendados_bienvenida
for select to anon, authenticated using (true);

create or replace function public.guardar_recomendados_bienvenida(p_libros jsonb)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
    guardados integer;
begin
    if not exists (select 1 from public.administradores where usuario_id = auth.uid()) then
        raise exception 'Solo Administración puede publicar recomendaciones.' using errcode = '42501';
    end if;

    if jsonb_typeof(p_libros) is distinct from 'array' then
        raise exception 'Elegí tres libros.';
    end if;
    if jsonb_array_length(p_libros) <> 3 then
        raise exception 'Elegí tres libros.';
    end if;

    lock table public.recomendados_bienvenida in share row exclusive mode;
    delete from public.recomendados_bienvenida where posicion between 1 and 3;
    insert into public.recomendados_bienvenida (posicion, obra_id, titulo, autor, descripcion)
    select item.posicion, o.id, o.titulo,
           coalesce((
               select string_agg(a.nombre, ', ' order by oa.orden_autoria, a.nombre)
               from public.obras_autores oa join public.autores a on a.id = oa.autor_id
               where oa.obra_id = o.id
           ), ''), btrim(item.datos->>'description')
    from jsonb_array_elements(p_libros) with ordinality item(datos, posicion)
    join public.obras o on o.id = (item.datos->>'id')::uuid
    where o.estado_verificacion in ('pendiente', 'verificada')
      and (not o.alta_manual or o.estado_verificacion = 'verificada');

    get diagnostics guardados = row_count;
    if guardados <> 3 then
        raise exception 'Elegí tres libros disponibles en el catálogo público.';
    end if;
end;
$$;

revoke all on function public.guardar_recomendados_bienvenida(jsonb) from public, anon;
grant execute on function public.guardar_recomendados_bienvenida(jsonb) to authenticated;

commit;
