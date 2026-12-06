begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('portadas-sugeridas', 'portadas-sugeridas', false, 5242880,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
    public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists portadas_sugeridas_enviar on storage.objects;
create policy portadas_sugeridas_enviar on storage.objects
for insert to authenticated
with check (
    bucket_id = 'portadas-sugeridas'
    and split_part(name, '/', 1) = (select auth.uid())::text
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}$'
    and exists (
        select 1 from public.ediciones e
        where e.id::text = split_part(storage.objects.name, '/', 2)
          and e.tapa_ruta is null
          and e.estado_verificacion is distinct from 'rechazada'
    )
);

drop policy if exists portadas_sugeridas_revisar on storage.objects;
create policy portadas_sugeridas_revisar on storage.objects
for select to authenticated
using (
    bucket_id = 'portadas-sugeridas'
    and exists (
        select 1 from public.administradores
        where usuario_id = (select auth.uid())
    )
);

commit;
