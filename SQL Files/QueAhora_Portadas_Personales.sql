begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portadas-personales', 'portadas-personales', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create table if not exists public.portadas_personales_biblioteca (
    biblioteca_id uuid primary key references public.biblioteca_usuario(id) on delete cascade,
    ruta text
);
alter table public.portadas_personales_biblioteca enable row level security;
revoke all on public.portadas_personales_biblioteca from public, anon, authenticated;

drop policy if exists portadas_personales_leer on storage.objects;
create policy portadas_personales_leer on storage.objects for select to authenticated
using (bucket_id = 'portadas-personales' and split_part(name, '/', 1) = (select auth.uid())::text);

drop policy if exists portadas_personales_subir on storage.objects;
create policy portadas_personales_subir on storage.objects for insert to authenticated
with check (
    bucket_id = 'portadas-personales'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}$'
    and exists (
        select 1 from public.biblioteca_usuario b
        where b.id::text = split_part(storage.objects.name, '/', 2)
          and b.usuario_id = (select auth.uid())
    )
);

create or replace function public.guardar_mi_portada_personal(p_biblioteca_id uuid, p_ruta text)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
    lector uuid := auth.uid();
begin
    if not exists (
        select 1 from public.biblioteca_usuario b where b.id = p_biblioteca_id and b.usuario_id = lector
    ) then
        raise exception 'El libro no está en tu biblioteca.' using errcode = '42501';
    end if;

    if p_ruta is not null and (
        split_part(p_ruta, '/', 1) <> lector::text
        or split_part(p_ruta, '/', 2) <> p_biblioteca_id::text
        or not exists (select 1 from storage.objects s where s.bucket_id = 'portadas-personales' and s.name = p_ruta)
    ) then
        raise exception 'No encontramos la portada personal que subiste.';
    end if;

    insert into public.portadas_personales_biblioteca (biblioteca_id, ruta)
    values (p_biblioteca_id, p_ruta)
    on conflict (biblioteca_id) do update set ruta = excluded.ruta;
end;
$$;

create or replace function public.listar_mis_portadas_personales()
returns table (biblioteca_id uuid, bucket text, ruta text)
language sql stable security definer
set search_path = ''
as $$
    select b.id,
           case when p.biblioteca_id is null then 'portadas-sugeridas' else 'portadas-personales' end,
           coalesce(p.ruta, s.name)
    from public.biblioteca_usuario b
    left join public.portadas_personales_biblioteca p on p.biblioteca_id = b.id
    left join storage.objects s on p.biblioteca_id is null and s.bucket_id = 'portadas-sugeridas'
      and s.name = b.usuario_id::text || '/' || b.edicion_id::text
    where b.usuario_id = (select auth.uid()) and coalesce(p.ruta, s.name) is not null;
$$;

revoke all on function public.guardar_mi_portada_personal(uuid,text), public.listar_mis_portadas_personales() from public, anon, authenticated;
grant execute on function public.guardar_mi_portada_personal(uuid,text), public.listar_mis_portadas_personales() to authenticated;
notify pgrst, 'reload schema';

commit;
