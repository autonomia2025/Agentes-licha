-- Qué puertas encendió el dueño y desde cuándo. Vacío: el sistema solo mira.
alter table ajustes add column encendido jsonb not null default '{}';
alter table ajustes add column comprobado jsonb not null default '{}';
-- Precio, stock y costo leídos de Shopify. Mandan sobre la ficha.
alter table ajustes add column catalogo jsonb not null default '{}';

-- Número del checkout en Shopify y enlace para retomarlo.
alter table carritos add column abandono text;
alter table carritos add column enlace text;
create index on carritos (abandono);

-- A quién se le responde en WhatsApp o correo, y el hilo del correo.
alter table conversaciones add column destino text;
alter table conversaciones add column hilo jsonb;
create index on conversaciones (canal, destino);
alter table dichos add column salida text check (salida in ('pendiente', 'enviando', 'enviado', 'fallido'));
create index on dichos (id) where salida = 'pendiente';

-- Lo aprobado que todavía hay que hacer en Shopify.
alter table solicitudes add column gestion text check (gestion in ('pendiente', 'haciendo', 'hecha', 'a_mano'));
alter table solicitudes add column nota text;
create index on solicitudes (gestion) where gestion is not null and gestion <> 'hecha';

-- Mensajes del chat público por visita, para poner límites. Se guarda una huella, no la dirección.
create table visitas (
  id bigint generated always as identity primary key,
  huella text not null,
  cuando timestamptz not null
);
create index on visitas (cuando);
alter table visitas enable row level security;
do $$
declare r text;
begin
  foreach r in array array['anon', 'authenticated'] loop
    if exists (select 1 from pg_roles where rolname = r) then
      execute format('revoke all on visitas from %I', r);
    end if;
  end loop;
end $$;
