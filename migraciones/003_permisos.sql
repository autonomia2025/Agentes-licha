-- Cada permiso recuerda cuándo se dio o se quitó: así un aviso antiguo nunca revive un permiso retirado.
alter table personas add column correo_desde timestamptz not null default 'epoch';
alter table personas add column whatsapp_desde timestamptz not null default 'epoch';
