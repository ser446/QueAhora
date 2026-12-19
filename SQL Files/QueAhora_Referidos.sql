begin;

create table public.codigos_referidos (
    usuario_id uuid primary key references public.usuarios(id) on delete cascade,
    codigo uuid not null unique default gen_random_uuid()
);

create table public.referidos (
    invitado_id uuid primary key references public.usuarios(id) on delete cascade,
    invitador_id uuid not null references public.usuarios(id) on delete cascade,
    acreditado_en timestamptz,
    check (invitado_id <> invitador_id)
);

alter table public.codigos_referidos enable row level security;
alter table public.referidos enable row level security;
revoke all on public.codigos_referidos, public.referidos from public, anon, authenticated;

create function public.obtener_mi_codigo_referido()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
    lector uuid := auth.uid();
    mi_codigo uuid;
begin
    if not exists (select 1 from public.usuarios where id = lector) then
        raise exception 'Primero completá tu perfil.';
    end if;

    insert into public.codigos_referidos (usuario_id)
    values (lector)
    on conflict (usuario_id) do nothing;

    select c.codigo into mi_codigo
    from public.codigos_referidos c
    where c.usuario_id = lector;

    return mi_codigo;
end;
$$;

create function public.registrar_referido_al_crear_cuenta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    codigo_recibido text := new.raw_user_meta_data->>'codigo_referido';
begin
    if coalesce(new.raw_app_meta_data->>'provider', '') <> 'email'
        or codigo_recibido is null
        or codigo_recibido !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        return new;
    end if;

    insert into public.referidos (invitado_id, invitador_id)
    select new.id, c.usuario_id
    from public.codigos_referidos c
    where c.codigo = codigo_recibido::uuid
      and c.usuario_id <> new.id
      and exists (select 1 from public.usuarios where id = new.id)
    on conflict (invitado_id) do nothing;

    return new;
end;
$$;

-- Se ejecuta después de queahora_crear_usuario.
create trigger zz_queahora_registrar_referido
after insert on auth.users
for each row execute function public.registrar_referido_al_crear_cuenta();

create function public.acreditar_bono_referido()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    invitador uuid;
begin
    update public.referidos
    set acreditado_en = now()
    where invitado_id = new.usuario_id and acreditado_en is null
    returning invitador_id into invitador;

    if not found then
        return new;
    end if;

    insert into public.movimientos_puntos (
        usuario_id, tipo_movimiento, concepto, puntos, referencia_id,
        fecha_actividad, clave_operacion, cuenta_para_cupo_diario
    )
    values
        (new.usuario_id, 'acreditacion', 'referido', 5, new.usuario_id,
         new.fecha_actividad, 'referido:invitado:' || new.usuario_id::text, false),
        (invitador, 'acreditacion', 'referido', 5, new.usuario_id,
         new.fecha_actividad, 'referido:invitador:' || new.usuario_id::text, false);

    return new;
end;
$$;

create trigger queahora_acreditar_bono_referido
after insert on public.movimientos_puntos
for each row
when (new.tipo_movimiento = 'acreditacion' and new.puntos > 0 and new.concepto is distinct from 'referido')
execute function public.acreditar_bono_referido();

revoke all on function public.obtener_mi_codigo_referido() from public, anon;
grant execute on function public.obtener_mi_codigo_referido() to authenticated;
revoke all on function public.registrar_referido_al_crear_cuenta(), public.acreditar_bono_referido()
from public, anon, authenticated;

commit;
