begin;

create table if not exists public.cupo_google_books (
    dia date primary key,
    minuto timestamptz not null,
    consultas_dia integer not null,
    consultas_minuto integer not null
);
alter table public.cupo_google_books enable row level security;
revoke all on table public.cupo_google_books from public, anon, authenticated;
grant select, insert, update on table public.cupo_google_books to service_role;

create or replace function public.reservar_consulta_google_books()
returns boolean
language sql
set search_path = ''
as $$
    with reserva as (
        insert into public.cupo_google_books as cupo (dia, minuto, consultas_dia, consultas_minuto)
        values (
            (now() at time zone 'America/Los_Angeles')::date,
            date_trunc('minute', now()), 1, 1
        )
        on conflict (dia) do update
        set minuto = greatest(cupo.minuto, excluded.minuto),
            consultas_dia = cupo.consultas_dia + 1,
            consultas_minuto = case when cupo.minuto >= excluded.minuto
                then cupo.consultas_minuto + 1 else 1 end
        where cupo.consultas_dia < 800
          and (cupo.minuto < excluded.minuto or cupo.consultas_minuto < 40)
        returning 1
    )
    select exists (select 1 from reserva);
$$;

revoke execute on function public.reservar_consulta_google_books()
    from public, anon, authenticated;
grant execute on function public.reservar_consulta_google_books() to service_role;

commit;
