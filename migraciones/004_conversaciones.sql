create table conversaciones (
  id uuid primary key,
  canal text not null check (canal in ('web', 'whatsapp', 'correo')),
  persona_id uuid references personas on delete cascade,
  verificado uuid references personas on delete set null,
  nombre text not null,
  estado text not null check (estado in ('agente', 'persona', 'cerrada')),
  motivo text,
  -- Carrito, descuentos, contacto e intentos de esta conversación.
  datos jsonb not null default '{}',
  version integer not null default 0,
  creada timestamptz not null,
  actualizada timestamptz not null
);
create index on conversaciones (persona_id);
create index on conversaciones (actualizada);
create table dichos (
  id bigint generated always as identity primary key,
  conversacion_id uuid not null references conversaciones on delete cascade,
  -- Identificador del mensaje en su canal: evita leer dos veces el mismo.
  externo text unique,
  de text not null check (de in ('cliente', 'agente', 'persona')),
  quien text,
  texto text not null,
  extra jsonb not null default '{}',
  cuando timestamptz not null
);
create index on dichos (conversacion_id, id);
create table solicitudes (
  id uuid primary key,
  conversacion_id uuid not null references conversaciones on delete cascade,
  tipo text not null check (tipo in ('duda', 'descuento', 'carrito', 'devolucion', 'cancelacion', 'direccion')),
  estado text not null check (estado in ('espera', 'aprobada', 'rechazada')),
  detalle text not null,
  motivo text not null,
  pedido text,
  producto text,
  opcion text,
  monto bigint,
  creada timestamptz not null,
  resuelta timestamptz,
  quien text
);
create index on solicitudes (conversacion_id);
create index on solicitudes (creada) where estado = 'espera';
-- Respuestas del equipo que el agente puede repetir.
create table respuestas (
  id uuid primary key default gen_random_uuid(),
  pregunta text not null,
  respuesta text not null,
  quien text not null,
  creada timestamptz not null default now()
);
-- Intentos fallidos de ver un pedido, por correo. Se guarda una huella, no el correo.
create table verificaciones (
  id bigint generated always as identity primary key,
  huella text not null,
  cuando timestamptz not null
);
create index on verificaciones (huella, cuando);
alter table carritos add column busca_precio boolean not null default false;

do $$
declare t text; r text;
begin
  foreach t in array array['conversaciones', 'dichos', 'solicitudes', 'respuestas', 'verificaciones'] loop
    execute format('alter table %I enable row level security', t);
    foreach r in array array['anon', 'authenticated'] loop
      if exists (select 1 from pg_roles where rolname = r) then
        execute format('revoke all on %I from %I', t, r);
      end if;
    end loop;
  end loop;
end $$;
