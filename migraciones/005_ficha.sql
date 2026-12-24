-- La identidad de la tienda (nombre, colores, productos, textos) y lo que el dueño completa desde el panel.
alter table ajustes add column ficha jsonb;
alter table ajustes add column informado jsonb not null default '{}';
alter table ajustes add column resueltas text[] not null default '{}';
