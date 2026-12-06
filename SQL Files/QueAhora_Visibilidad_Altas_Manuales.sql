begin;

alter table public.obras add column if not exists alta_manual boolean not null default false;
alter table public.ediciones add column if not exists alta_manual boolean not null default false;

drop policy if exists obras_altas_manuales_visibilidad on public.obras;
create policy obras_altas_manuales_visibilidad on public.obras
as restrictive for select to authenticated
using (
    not alta_manual
    or estado_verificacion = 'verificada'
    or exists (
        select 1 from public.biblioteca_usuario b
        where b.obra_id = obras.id and b.usuario_id = (select auth.uid())
    )
    or exists (
        select 1 from public.administradores a
        where a.usuario_id = (select auth.uid())
    )
);

drop policy if exists ediciones_altas_manuales_visibilidad on public.ediciones;
create policy ediciones_altas_manuales_visibilidad on public.ediciones
as restrictive for select to authenticated
using (
    not alta_manual
    or estado_verificacion = 'verificada'
    or exists (
        select 1 from public.biblioteca_usuario b
        where b.edicion_id = ediciones.id and b.usuario_id = (select auth.uid())
    )
    or exists (
        select 1 from public.administradores a
        where a.usuario_id = (select auth.uid())
    )
);

commit;
