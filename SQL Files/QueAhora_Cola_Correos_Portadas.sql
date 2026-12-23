begin;

create table if not exists public.cola_correos_portadas (
    ruta text primary key references public.decisiones_portadas(ruta) on delete cascade,
    usuario_id uuid not null references auth.users(id) on delete cascade,
    titulo text not null,
    creado_en timestamptz not null default now(),
    enviado_en timestamptz
);

alter table public.cola_correos_portadas enable row level security;
revoke all on public.cola_correos_portadas from public, anon, authenticated;

create or replace function public.encolar_correo_decision_portada()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
    if new.ruta !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        return new;
    end if;

    insert into public.cola_correos_portadas (ruta, usuario_id, titulo)
    select new.ruta, u.id, o.titulo
    from auth.users u
    join public.ediciones e on e.id = split_part(new.ruta, '/', 2)::uuid
    join public.obras o on o.id = e.obra_id
    where u.id = split_part(new.ruta, '/', 1)::uuid
      and u.deleted_at is null
    on conflict (ruta) do nothing;

    return new;
end;
$$;

revoke all on function public.encolar_correo_decision_portada() from public, anon, authenticated;

drop trigger if exists encolar_correo_decision_portada on public.decisiones_portadas;
create trigger encolar_correo_decision_portada
after insert on public.decisiones_portadas
for each row execute function public.encolar_correo_decision_portada();

commit;
