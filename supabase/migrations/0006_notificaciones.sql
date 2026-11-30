-- =====================================================================
-- Notificaciones de consumo leídas del correo (Gmail → script → app)
-- y su conciliación con los gastos registrados.
-- Se puede ejecutar varias veces sin problema.
-- =====================================================================

-- Últimos 4 dígitos de cada tarjeta, para reconocerla en las notificaciones
alter table public.tarjetas add column if not exists ultimos4 text;

-- Clave secreta del hogar para que el script de Gmail pueda enviar notificaciones
alter table public.hogares add column if not exists token_notificaciones text;
update public.hogares set token_notificaciones = (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')) where token_notificaciones is null;
alter table public.hogares alter column token_notificaciones set default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));
create unique index if not exists hogares_token_notificaciones_idx on public.hogares (token_notificaciones);

create table if not exists public.notificaciones_consumo (
  id            uuid primary key default gen_random_uuid(),
  hogar_id      uuid not null references public.hogares(id) on delete cascade,
  mensaje_id    text not null,                  -- id del correo en Gmail (evita duplicados)
  remitente     text,
  asunto        text,
  recibido_en   timestamptz,
  banco         text,
  tarjeta_texto text,                           -- p. ej. "VISA ISI"
  ultimos4      text,
  tarjeta_id    uuid references public.tarjetas(id) on delete set null,
  fecha         date,
  monto         numeric(14,2),
  moneda        text check (moneda in ('DOP', 'USD')),
  comercio      text,
  estatus       text not null default 'aprobada' check (estatus in ('aprobada', 'rechazada', 'reverso', 'otro')),
  -- pendiente: por revisar · registrada: se creó el gasto · coincide: se enlazó con un gasto existente · ignorada
  estado        text not null default 'pendiente' check (estado in ('pendiente', 'registrada', 'coincide', 'ignorada')),
  gasto_id      uuid references public.gastos(id) on delete set null,
  leido_con     text,                           -- 'reglas' o 'claude'
  texto         text,                           -- extracto del correo
  created_at    timestamptz not null default now(),
  unique (hogar_id, mensaje_id)
);
create index if not exists notificaciones_consumo_fecha_idx on public.notificaciones_consumo (hogar_id, fecha);

alter table public.notificaciones_consumo enable row level security;
do $$
begin
  if not exists (select 1 from pg_policies where tablename = 'notificaciones_consumo' and policyname = 'notificaciones_consumo_hogar') then
    create policy notificaciones_consumo_hogar on public.notificaciones_consumo
      for all using (public.es_miembro(hogar_id)) with check (public.es_miembro(hogar_id));
  end if;
end $$;
grant select, insert, update, delete on public.notificaciones_consumo to authenticated;

-- ---------------------------------------------------------------------
-- Funciones para el script de Gmail (sin sesión de usuario: se valida el token)
-- ---------------------------------------------------------------------

-- Tarjetas del hogar y correos ya recibidos, para que el servidor lea y no duplique
create or replace function public.notif_contexto(p_token text, p_mensajes text[])
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare h uuid;
begin
  select id into h from hogares where token_notificaciones = p_token;
  if h is null or length(coalesce(p_token, '')) < 32 then raise exception 'token no válido'; end if;
  return jsonb_build_object(
    'tarjetas', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nombre', nombre, 'ultimos4', ultimos4, 'moneda', moneda))
                          from tarjetas where hogar_id = h and activa), '[]'::jsonb),
    'existentes', coalesce((select jsonb_agg(mensaje_id) from notificaciones_consumo
                            where hogar_id = h and mensaje_id = any(p_mensajes)), '[]'::jsonb)
  );
end $$;

-- Guarda las notificaciones ya leídas (las repetidas se ignoran)
create or replace function public.notif_guardar(p_token text, p_filas jsonb)
returns int
language plpgsql security definer set search_path = public
as $$
declare h uuid; n int;
begin
  select id into h from hogares where token_notificaciones = p_token;
  if h is null or length(coalesce(p_token, '')) < 32 then raise exception 'token no válido'; end if;
  insert into notificaciones_consumo (hogar_id, mensaje_id, remitente, asunto, recibido_en, banco, tarjeta_texto, ultimos4,
                                      tarjeta_id, fecha, monto, moneda, comercio, estatus, leido_con, texto)
  select h, f->>'mensaje_id', f->>'remitente', f->>'asunto', nullif(f->>'recibido_en', '')::timestamptz, f->>'banco', f->>'tarjeta_texto',
         f->>'ultimos4',
         (select t.id from tarjetas t where t.hogar_id = h and t.id::text = f->>'tarjeta_id'),
         nullif(f->>'fecha', '')::date, nullif(f->>'monto', '')::numeric, nullif(f->>'moneda', ''), f->>'comercio',
         coalesce(nullif(f->>'estatus', ''), 'aprobada'), f->>'leido_con', left(f->>'texto', 3000)
  from jsonb_array_elements(p_filas) f
  where coalesce(f->>'mensaje_id', '') <> ''
  on conflict (hogar_id, mensaje_id) do nothing;
  get diagnostics n = row_count;
  return n;
end $$;

-- Una nueva clave (invalida el script anterior)
create or replace function public.notif_regenerar_token()
returns text
language plpgsql security definer set search_path = public
as $$
declare h uuid; t text := (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));
begin
  select hogar_id into h from miembros where user_id = auth.uid();
  if h is null then raise exception 'Debes iniciar sesión'; end if;
  update hogares set token_notificaciones = t where id = h;
  return t;
end $$;

revoke all on function public.notif_contexto(text, text[]) from public;
revoke all on function public.notif_guardar(text, jsonb) from public;
revoke all on function public.notif_regenerar_token() from public, anon;
grant execute on function public.notif_contexto(text, text[]) to anon, authenticated;
grant execute on function public.notif_guardar(text, jsonb) to anon, authenticated;
grant execute on function public.notif_regenerar_token() to authenticated;
