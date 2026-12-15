begin;

create or replace function public.acreditar_puntos_importacion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.movimientos_puntos (
        usuario_id, tipo_movimiento, concepto, puntos, referencia_id,
        fecha_actividad, clave_operacion, cuenta_para_cupo_diario
    )
    values (
        new.usuario_id, 'acreditacion', 'importacion', 10, new.id,
        (now() at time zone 'America/Argentina/Buenos_Aires')::date,
        'importacion:' || new.id::text, false
    )
    on conflict (clave_operacion) where clave_operacion is not null do nothing;

    return new;
end;
$$;

revoke execute on function public.acreditar_puntos_importacion() from public, anon, authenticated;

drop trigger if exists acreditar_puntos_importacion on public.importaciones;
create trigger acreditar_puntos_importacion
after update of libros_incorporados on public.importaciones
for each row
when (
    current_user not in ('anon', 'authenticated')
    and new.origen in ('goodreads', 'bookmory')
    and new.estado in ('parcial', 'completada')
    and coalesce(old.libros_incorporados, 0) < 3
    and new.libros_incorporados >= 3
)
execute function public.acreditar_puntos_importacion();

commit;
