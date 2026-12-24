create table usuarios (
  id uuid primary key default gen_random_uuid(),
  correo text not null unique check (correo = lower(correo)),
  nombre text not null check (length(nombre) between 1 and 80),
  rol text not null check (rol in ('dueno', 'equipo')),
  clave text not null,
  activo boolean not null default true,
  creado timestamptz not null default now()
);
create table sesiones (
  huella text primary key,
  usuario_id uuid not null references usuarios on delete cascade,
  vence timestamptz not null,
  creada timestamptz not null default now()
);
create index on sesiones (usuario_id);
create table invitaciones (
  huella text primary key,
  correo text not null check (correo = lower(correo)),
  nombre text not null,
  rol text not null check (rol in ('dueno', 'equipo')),
  vence timestamptz not null,
  usada timestamptz
);
create table intentos (
  id bigint generated always as identity primary key,
  correo text not null,
  origen text not null,
  cuando timestamptz not null default now()
);
create index on intentos (cuando);

create table ajustes (
  id boolean primary key default true check (id),
  config jsonb not null,
  apagados text[] not null default '{}'
);

create table personas (
  id uuid primary key default gen_random_uuid(),
  externo text unique,
  nombre text not null,
  correo text,
  telefono text,
  permiso_correo boolean not null default false,
  permiso_whatsapp boolean not null default false,
  baja boolean not null default false,
  reclamo boolean not null default false,
  creada timestamptz not null default now()
);
create table carritos (
  id uuid primary key default gen_random_uuid(),
  externo text not null unique,
  persona_id uuid references personas on delete cascade,
  etapa text not null check (etapa in ('carrito', 'checkout', 'pago_fallido', 'comprado')),
  productos jsonb not null default '[]',
  total integer not null default 0 check (total >= 0),
  actualizado timestamptz not null default now()
);
create table pedidos (
  id uuid primary key default gen_random_uuid(),
  externo text not null unique,
  numero text not null,
  persona_id uuid references personas on delete cascade,
  etapa text not null check (etapa in ('preparando', 'viaje', 'aduana', 'reparto', 'entregado', 'cancelado')),
  productos jsonb not null default '[]',
  total integer not null default 0 check (total >= 0),
  despachado timestamptz,
  entregado timestamptz,
  creado timestamptz not null default now()
);
-- Avisos recibidos de afuera. La clave única evita procesar dos veces el mismo.
create table eventos (
  externo text primary key,
  tipo text not null,
  datos jsonb not null,
  recibido timestamptz not null default now(),
  procesado timestamptz
);

create table casos (
  id uuid primary key default gen_random_uuid(),
  persona_id uuid not null references personas on delete cascade,
  flujo text not null,
  producto text not null,
  inicio timestamptz not null,
  busca_precio boolean not null default false,
  compro boolean not null default false,
  respondio boolean not null default false,
  pausado boolean not null default false
);
create index on casos (persona_id);
create table mensajes (
  clave text primary key,
  caso_id uuid not null references casos on delete cascade,
  paso integer not null check (paso >= 0),
  canal text not null check (canal in ('correo', 'whatsapp')),
  texto text not null,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'enviando', 'enviado', 'fallido', 'vencido')),
  cuando timestamptz not null,
  unique (caso_id, paso)
);
create index on mensajes (estado) where estado <> 'enviado';
create table registro (
  id bigint generated always as identity primary key,
  cuando timestamptz not null default now(),
  quien text not null,
  accion text not null,
  detalle text not null default ''
);

-- Solo el servidor lee estas tablas. Si la base ofrece una API pública, queda cerrada.
do $$
declare t text; r text;
begin
  for t in select tablename from pg_tables where schemaname = current_schema() loop
    execute format('alter table %I enable row level security', t);
    foreach r in array array['anon', 'authenticated'] loop
      if exists (select 1 from pg_roles where rolname = r) then
        execute format('revoke all on %I from %I', t, r);
      end if;
    end loop;
  end loop;
end $$;
