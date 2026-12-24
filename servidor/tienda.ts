// Guarda los avisos de la tienda y mantiene al día personas, pedidos y seguimientos. La lógica está en lib/tienda.ts.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { avisos, TAMANO } from "../lib/tienda-simulada.ts";
import { aplicar, referencias, TEMAS, TEMAS_CHAT, verTienda, type Carrito, type Despacho, type Evento, type Pedido, type Persona, type Tienda, type Vista } from "../lib/tienda.ts";
import type { Caso } from "../lib/seguimientos.ts";
import type { Base, Consulta, Fila } from "./base.ts";
import { CANDADO } from "./candado.ts";

/** Comprueba que el aviso venga de Shopify y no haya sido alterado. */
export function firmaValida(cuerpo: Buffer | string, firma: string | null, secreto: string): boolean {
  const debe = createHmac("sha256", secreto).update(cuerpo).digest();
  const trae = Buffer.from(firma ?? "", "base64");
  return trae.length === debe.length && timingSafeEqual(trae, debe);
}

const n = (x: Date | null) => (x ? +x : undefined);
const f = (x?: number) => (x === undefined ? null : new Date(x));
const personaDe = (r: Fila): Persona => ({ id: r.id, externo: r.externo ?? undefined, nombre: r.nombre, correo: r.correo ?? undefined, telefono: r.telefono ?? undefined, permisoCorreo: r.permiso_correo, permisoWhatsapp: r.permiso_whatsapp, baja: r.baja, reclamo: r.reclamo, version: +r.version, correoDesde: +r.correo_desde, whatsappDesde: +r.whatsapp_desde });
const carritoDe = (r: Fila): Carrito => ({ id: r.externo, checkout: r.checkout ?? undefined, personaId: r.persona_id ?? undefined, enCheckout: r.en_checkout, comprado: r.comprado, productos: r.productos, total: Number(r.total), creado: +r.creado, actualizado: +r.actualizado, ...(r.busca_precio && { buscaPrecio: true }), ...(r.abandono && { abandono: r.abandono }), ...(r.enlace && { enlace: r.enlace }) });
export const pedidoDe = (r: Fila): Pedido => ({ id: r.externo, numero: r.numero, personaId: r.persona_id ?? undefined, carrito: r.carrito ?? undefined, checkout: r.checkout ?? undefined, pago: r.pago, pagado: n(r.pagado), cancelado: n(r.cancelado), parcial: r.parcial, productos: r.productos, total: Number(r.total), creado: +r.creado, actualizado: +r.actualizado });
export const despachoDe = (r: Fila): Despacho => ({ id: r.externo, pedido: r.pedido ?? undefined, anulado: r.anulado, seguimiento: r.seguimiento ?? undefined, url: r.url ?? undefined, empresa: r.empresa ?? undefined, creado: +r.creado, actualizado: +r.actualizado, movimientos: r.movimientos });

/** Carga solo lo relacionado con un aviso, no la tienda completa. */
async function cargar(q: Consulta, e: Evento): Promise<Tienda> {
  const r = referencias(e), nulo = (x?: string) => x ?? null;
  const delDespacho = r.despacho ? (await q("select pedido from despachos where externo = $1", [r.despacho]))[0]?.pedido : null;
  const pedido = nulo(r.pedido) ?? delDespacho ?? null;
  const ids = (await q(`select id from personas where externo = $1 or correo = $2 or id::text = $7 or ($1::text is null and $2::text is null and telefono = $3)
    union select persona_id from carritos where externo = $4 or checkout = $5 or abandono = $8
    union select persona_id from pedidos where externo = $6 or carrito = $4 or checkout = $5`,
    [nulo(r.cliente), nulo(r.correo), nulo(r.telefono), nulo(r.carrito), nulo(r.checkout), pedido, nulo(r.persona), nulo(r.abandono)])).map((x) => x.id).filter(Boolean);
  const personas = (await q("select * from personas where id = any($1)", [ids])).map(personaDe);
  const pedidos = (await q("select * from pedidos where persona_id = any($1) or externo = $2 or carrito = $3 or checkout = $4", [ids, pedido, nulo(r.carrito), nulo(r.checkout)])).map(pedidoDe);
  const carritos = (await q("select * from carritos where persona_id = any($1) or externo = $2 or checkout = $3 or abandono = $4", [ids, nulo(r.carrito), nulo(r.checkout), nulo(r.abandono)])).map(carritoDe);
  const despachos = (await q("select * from despachos where externo = $1 or pedido = any($2)", [nulo(r.despacho), [...pedidos.map((p) => p.id), pedido].filter(Boolean)])).map(despachoDe);
  const filas = await q("select c.*, array(select m.paso from mensajes m where m.caso_id = c.id) as pasos from casos c where c.persona_id = any($1)", [ids]);
  const casos = filas.map((c): Caso => ({
    id: c.id, persona: "", personaId: c.persona_id, flujo: c.flujo, productoId: c.producto, inicio: +c.inicio, permiso: false, referencia: c.referencia, cerrado: c.cerrado ?? undefined,
    ...(c.busca_precio && { buscaPrecio: true }), compro: c.compro, respondio: c.respondio, pausado: c.pausado, enviados: c.pasos.map((paso: number) => ({ paso, cuando: 0 })),
  }));
  return { personas, carritos, pedidos, despachos, casos };
}

async function guardar(q: Consulta, antes: Tienda, t: Tienda, borradas: string[]) {
  // Solo escribe lo que cambió.
  const cambio = <T extends { id: string }>(a: T[], b: T[]) => { const m = new Map(a.map((x) => [x.id, JSON.stringify(x)])); return b.filter((x) => m.get(x.id) !== JSON.stringify(x)); };
  for (const p of cambio(antes.personas, t.personas)) await q(`insert into personas (id, externo, nombre, correo, telefono, permiso_correo, permiso_whatsapp, baja, reclamo, version, correo_desde, whatsapp_desde) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    on conflict (id) do update set externo = excluded.externo, nombre = excluded.nombre, correo = excluded.correo, telefono = excluded.telefono, permiso_correo = excluded.permiso_correo, permiso_whatsapp = excluded.permiso_whatsapp, baja = excluded.baja, reclamo = excluded.reclamo, version = excluded.version, correo_desde = excluded.correo_desde, whatsapp_desde = excluded.whatsapp_desde`,
    [p.id, p.externo ?? null, p.nombre, p.correo ?? null, p.telefono ?? null, p.permisoCorreo, p.permisoWhatsapp, p.baja, p.reclamo, f(p.version), f(p.correoDesde), f(p.whatsappDesde)]);
  for (const c of cambio(antes.carritos, t.carritos)) await q(`insert into carritos (externo, checkout, persona_id, en_checkout, comprado, productos, total, creado, actualizado, busca_precio, abandono, enlace) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
    on conflict (externo) do update set busca_precio = excluded.busca_precio, abandono = excluded.abandono, enlace = excluded.enlace, checkout = excluded.checkout, persona_id = excluded.persona_id, en_checkout = excluded.en_checkout, comprado = excluded.comprado, productos = excluded.productos, total = excluded.total, creado = excluded.creado, actualizado = excluded.actualizado`,
    [c.id, c.checkout ?? null, c.personaId ?? null, c.enCheckout, c.comprado, JSON.stringify(c.productos), c.total, f(c.creado), f(c.actualizado), !!c.buscaPrecio, c.abandono ?? null, c.enlace ?? null]);
  for (const p of cambio(antes.pedidos, t.pedidos)) await q(`insert into pedidos (externo, numero, persona_id, carrito, checkout, pago, pagado, cancelado, parcial, productos, total, creado, actualizado) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
    on conflict (externo) do update set numero = excluded.numero, persona_id = excluded.persona_id, carrito = excluded.carrito, checkout = excluded.checkout, pago = excluded.pago, pagado = excluded.pagado, cancelado = excluded.cancelado, parcial = excluded.parcial, productos = excluded.productos, total = excluded.total, actualizado = excluded.actualizado`,
    [p.id, p.numero, p.personaId ?? null, p.carrito ?? null, p.checkout ?? null, p.pago, f(p.pagado), f(p.cancelado), p.parcial, JSON.stringify(p.productos), p.total, f(p.creado), f(p.actualizado)]);
  for (const d of cambio(antes.despachos, t.despachos)) await q(`insert into despachos (externo, pedido, anulado, seguimiento, url, empresa, creado, actualizado, movimientos) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
    on conflict (externo) do update set pedido = excluded.pedido, anulado = excluded.anulado, seguimiento = excluded.seguimiento, url = excluded.url, empresa = excluded.empresa, creado = excluded.creado, actualizado = excluded.actualizado, movimientos = excluded.movimientos`,
    [d.id, d.pedido ?? null, d.anulado, d.seguimiento ?? null, d.url ?? null, d.empresa ?? null, f(d.creado), f(d.actualizado), JSON.stringify(d.movimientos)]);
  for (const c of cambio(antes.casos, t.casos)) await q(`insert into casos (id, persona_id, flujo, producto, inicio, compro, referencia, cerrado, respondio, busca_precio) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
    on conflict (id) do update set persona_id = excluded.persona_id, producto = excluded.producto, inicio = excluded.inicio, compro = excluded.compro, cerrado = excluded.cerrado, respondio = excluded.respondio, busca_precio = excluded.busca_precio`,
    [c.id, c.personaId, c.flujo, c.productoId, f(c.inicio), !!c.compro, c.referencia ?? "", c.cerrado ?? null, !!c.respondio, !!c.buscaPrecio]);
  const quedan = new Set(t.despachos.map((d) => d.id));
  await q("delete from despachos where externo = any($1)", [antes.despachos.filter((d) => !quedan.has(d.id)).map((d) => d.id)]);
  if (borradas.length) {
    if (t.personas.length) for (const [tabla, campo] of [["registro", "persona_id"], ["conversaciones", "persona_id"], ["conversaciones", "verificado"]]) await q(`update ${tabla} set ${campo} = $1 where ${campo} = any($2)`, [t.personas[0].id, borradas]); // fichas que se juntaron
    await q("delete from personas where id = any($1)", [borradas]);
  }
}

/** Anota un aviso. Devuelve false si ya se había recibido. */
export async function anotarAviso(b: Base, e: Evento): Promise<boolean> {
  return (await b.q("insert into eventos (externo, tipo, datos, ocurrido) values ($1, $2, $3, $4) on conflict do nothing returning 1", [e.id, e.tema, JSON.stringify(e.datos), new Date(e.ocurrido)])).length > 0;
}

/** Aplica los avisos pendientes. Si uno falla, queda anotado, se reintenta después y no frena a los demás. */
export async function procesarAvisos(b: Base, solo?: string): Promise<number> {
  let hechos = 0;
  const lista = await b.q(`select externo from eventos where procesado is null and intentos < 5 ${solo ? "and externo = $1" : ""} order by ocurrido limit 5000`, solo ? [solo] : []);
  for (const { externo } of lista) {
    try {
      await b.tx(async (q) => {
        await q(CANDADO);
        const [e] = await q("select * from eventos where externo = $1 and procesado is null", [externo]);
        if (!e) return;
        const aviso: Evento = { id: externo, tema: e.tipo, ocurrido: +e.ocurrido, datos: e.datos };
        const t = await cargar(q, aviso), antes = structuredClone(t);
        const borradas = aplicar(t, aviso, { nuevoId: randomUUID });
        await guardar(q, antes, t, borradas);
        // Ya aplicado, el contenido se borra: traía correos, teléfonos y direcciones.
        await q("update eventos set procesado = now(), datos = '{}', error = null where externo = $1", [externo]);
        hechos++;
      });
    } catch (x) {
      await b.q("update eventos set intentos = intentos + 1, error = $2 where externo = $1", [externo, (x instanceof Error ? x.message : "error").slice(0, 300)]);
    }
  }
  return hechos;
}

export async function recibir(b: Base, e: Evento): Promise<void> {
  if (!([...TEMAS, ...TEMAS_CHAT] as string[]).includes(e.tema)) return;
  if (await anotarAviso(b, e)) await procesarAvisos(b, e.id);
}

export async function limpiarAvisos(b: Base): Promise<void> {
  await b.q("delete from eventos where (procesado < now() - interval '30 days' and externo not like 'sim-%') or (procesado is null and intentos >= 5 and recibido < now() - interval '30 days')");
}

/** Hace avanzar la tienda simulada. No hace nada si ya hay una tienda real conectada. */
export async function alimentarSimulacion(b: Base, ahora: number): Promise<void> {
  if (process.env.SHOPIFY_TIENDA) return;
  const [a] = await b.q("select simulacion from ajustes");
  if (!a?.simulacion) return;
  const listos = new Set((await b.q("select externo from eventos where externo like 'sim-%'")).map((x) => x.externo));
  let hay = false;
  for (const e of avisos(TAMANO, +a.simulacion)) if (e.ocurrido <= ahora && !listos.has(e.id)) hay = (await anotarAviso(b, e)) || hay;
  if (hay) await procesarAvisos(b);
}

export async function leerTienda(q: Consulta, ahora: number): Promise<Vista> {
  const desde = [new Date(ahora - 120 * 86_400_000)];
  const [carritos, pedidos, despachos, vistas] = [
    await q("select * from carritos where actualizado > $1", [new Date(ahora - 7 * 86_400_000)]),
    await q("select * from pedidos where creado > $1", desde),
    await q("select d.* from despachos d join pedidos p on p.externo = d.pedido where p.creado > $1", desde),
    await q("select a.*, coalesce(u.nombre, a.quien) as nombre from alertas_vistas a left join usuarios u on u.correo = a.quien"),
  ];
  const personas = await q("select * from personas where id = any($1)", [[...new Set([...carritos, ...pedidos].map((x) => x.persona_id).filter(Boolean))]]);
  return verTienda({ personas: personas.map(personaDe), carritos: carritos.map(carritoDe), pedidos: pedidos.map(pedidoDe), despachos: despachos.map(despachoDe), casos: [] }, ahora,
    Object.fromEntries(vistas.map((v) => [`${v.pedido}:${v.tipo}`, v.nombre])));
}

export async function tomarAlerta(b: Base, quien: string, pedido: string, tipo: string): Promise<string | null> {
  return b.tx(async (q) => {
    const [p] = await q("select numero, persona_id from pedidos where externo = $1", [pedido]);
    if (!p) return "Ese pedido ya no existe.";
    await q("insert into alertas_vistas (pedido, tipo, quien) values ($1, $2, $3) on conflict (pedido, tipo) do update set quien = excluded.quien, cuando = now()", [pedido, tipo, quien]);
    await q("insert into registro (quien, accion, detalle, persona_id) values ($1, 'Tomó un pedido con problemas', $2, $3)", [quien, `Pedido ${p.numero}`, p.persona_id]);
    return null;
  });
}
