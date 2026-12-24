-- Las tablas de carritos y pedidos de 001 nunca se usaron: se rehacen con la forma de los avisos de Shopify.
drop table carritos;
drop table pedidos;

alter table personas add column version timestamptz not null default 'epoch';
create index on personas (correo);
create index on personas (telefono);

create table carritos (
  externo text primary key,
  checkout text,
  persona_id uuid references personas on delete cascade,
  en_checkout boolean not null,
  comprado boolean not null,
  productos jsonb not null default '[]',
  total bigint not null check (total >= 0),
  creado timestamptz not null,
  actualizado timestamptz not null
);
create index on carritos (persona_id);
create index on carritos (checkout);
create index on carritos (actualizado);
create table pedidos (
  externo text primary key,
  numero text not null,
  persona_id uuid references personas on delete cascade,
  carrito text,
  checkout text,
  pago text not null check (pago in ('pendiente', 'pagado', 'devuelto')),
  pagado timestamptz,
  cancelado timestamptz,
  parcial boolean not null,
  productos jsonb not null default '[]',
  total bigint not null check (total >= 0),
  creado timestamptz not null,
  actualizado timestamptz not null
);
create index on pedidos (persona_id);
create index on pedidos (carrito);
create index on pedidos (checkout);
create index on pedidos (creado);
-- Un despacho puede llegar antes que su pedido, por eso no exige que exista.
create table despachos (
  externo text primary key,
  pedido text,
  anulado boolean not null,
  seguimiento text,
  url text,
  empresa text,
  creado timestamptz not null,
  actualizado timestamptz not null,
  movimientos jsonb not null default '[]'
);
create index on despachos (pedido);
create table alertas_vistas (
  pedido text not null references pedidos on delete cascade,
  tipo text not null,
  quien text not null,
  cuando timestamptz not null default now(),
  primary key (pedido, tipo)
);

alter table casos add column referencia text not null default '';
alter table casos add column cerrado text;
create unique index on casos (flujo, referencia) where referencia <> '';
-- Al borrar a una persona se borra también lo anotado sobre ella.
alter table registro add column persona_id uuid references personas on delete cascade;
alter table eventos add column ocurrido timestamptz not null default now();
alter table eventos add column intentos integer not null default 0;
alter table eventos add column error text;
create index on eventos (recibido) where procesado is null;
-- Fecha de partida de la tienda simulada. Vacía cuando no se usa.
alter table ajustes add column simulacion timestamptz;

do $$
declare t text; r text;
begin
  foreach t in array array['carritos', 'pedidos', 'despachos', 'alertas_vistas'] loop
    execute format('alter table %I enable row level security', t);
    foreach r in array array['anon', 'authenticated'] loop
      if exists (select 1 from pg_roles where rolname = r) then
        execute format('revoke all on %I from %I', t, r);
      end if;
    end loop;
  end loop;
end $$;
