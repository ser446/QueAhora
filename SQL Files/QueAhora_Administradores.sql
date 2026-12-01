begin;

create table if not exists public.administradores (
    usuario_id uuid primary key references auth.users(id) on delete cascade
);

alter table public.administradores enable row level security;

revoke all on table public.administradores from public, anon, authenticated;
grant select on table public.administradores to authenticated;

drop policy if exists administradores_consultar_permiso_propio on public.administradores;
create policy administradores_consultar_permiso_propio
on public.administradores
for select
to authenticated
using (usuario_id = (select auth.uid()));

commit;
