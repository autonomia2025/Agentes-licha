// Convierte los avisos de la tienda en personas, carritos, pedidos y seguimientos.
// Los avisos pueden llegar repetidos o en desorden: el resultado depende de los hechos, nunca del orden de llegada.
import { diasHabiles } from "./calendario.ts";
import type { Pendiente } from "./agente.ts";
import type { Canal } from "./conexiones.ts";
import { PLAZOS, PRODUCTOS, producto } from "./datos.ts";
import { flujo, SIEMPRE, type Caso, type FlujoId } from "./seguimientos.ts";

const HORA = 3_600_000;
const DIA = 24 * HORA;

export interface Linea { sku: string; nombre: string; cantidad: number; precio: number }
export interface Persona {
  id: string; externo?: string; nombre: string; correo?: string; telefono?: string;
  permisoCorreo: boolean; permisoWhatsapp: boolean; baja: boolean; reclamo: boolean; version: number;
  correoDesde: number; whatsappDesde: number; // cuándo se dio o quitó cada permiso
}
export interface Carrito { id: string; checkout?: string; personaId?: string; enCheckout: boolean; comprado: boolean; productos: Linea[]; total: number; creado: number; actualizado: number; buscaPrecio?: boolean; abandono?: string; enlace?: string }
export type Pago = "pendiente" | "pagado" | "devuelto";
export interface Pedido {
  id: string; numero: string; personaId?: string; carrito?: string; checkout?: string; pago: Pago; pagado?: number; cancelado?: number;
  parcial: boolean; productos: Linea[]; total: number; creado: number; actualizado: number;
}
export interface Movimiento { estado: string; mensaje?: string; ciudad?: string; pais?: string; cuando: number }
export interface Despacho { id: string; pedido?: string; anulado: boolean; seguimiento?: string; url?: string; empresa?: string; creado: number; actualizado: number; movimientos: Movimiento[] }
export interface Tienda { personas: Persona[]; carritos: Carrito[]; pedidos: Pedido[]; despachos: Despacho[]; casos: Caso[] }
export const tiendaVacia = (): Tienda => ({ personas: [], carritos: [], pedidos: [], despachos: [], casos: [] });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Datos = Record<string, any>;
/** Un aviso tal como lo manda Shopify: tema, contenido y un identificador de entrega. */
export interface Evento { id: string; tema: string; ocurrido: number; datos: Datos }

export const TEMAS = [
  "carts/create", "carts/update", "checkouts/create", "checkouts/update", "orders/create", "orders/updated", "orders/paid", "orders/cancelled",
  "fulfillments/create", "fulfillments/update", "fulfillment_events/create", "customers/update", "customers/delete", "customers/redact",
  "customers_email_marketing_consent/update", "customers_whats_app_marketing_consent/update",
] as const;

/** Lo que el agente cuenta desde una conversación. Nunca llegan desde afuera. */
export const TEMAS_CHAT = ["chat/contacto", "chat/baja", "chat/reclamo", "chat/resuelto", "chat/respuesta"] as const;

// ---------- Lectura de los avisos ----------
const texto = (x: unknown) => (x === null || x === undefined || x === "" ? undefined : String(x).slice(0, 300));
const fecha = (x: unknown) => { const t = typeof x === "string" ? Date.parse(x) : NaN; return Number.isNaN(t) ? undefined : t; };
const monto = (x: unknown) => Math.max(0, Math.round(Number(x) || 0));
const correoDe = (x: unknown) => texto(x)?.trim().toLowerCase();
const telefonoDe = (x: unknown) => {
  const n = texto(x)?.replace(/\D/g, "");
  return n ? (n.length === 9 && n.startsWith("9") ? `+56${n}` : `+${n}`) : undefined;
};
/** Muchos productos no tienen SKU: se reconocen por su número en Shopify. */
const suProducto = (l: Datos) => { const id = texto(l.product_id); return id && PRODUCTOS.find((p) => p.shopify === id)?.id; };
const segura = (x: unknown) => (typeof x === "string" && x.length < 2000 && /^https:\/\//.test(x) ? x : undefined);
const lineas = (x: unknown): Linea[] => (Array.isArray(x) ? x : []).slice(0, 100).map((l: Datos) => ({
  sku: suProducto(l) ?? texto(l.sku) ?? "", nombre: texto(l.title) ?? "Producto", cantidad: Math.max(1, Math.round(Number(l.quantity) || 1)), precio: monto(l.price),
}));
const sumar = (l: Linea[]) => l.reduce((s, x) => s + x.precio * x.cantidad, 0);
const principal = (l: Linea[]) => {
  const m = [...l].sort((a, b) => b.precio - a.precio)[0];
  return !m ? "tu pedido" : PRODUCTOS.some((p) => p.id === m.sku) ? m.sku : m.nombre;
};

/** Con qué registros se relaciona un aviso. El servidor carga solo esos. */
export function referencias(e: Evento) {
  const d = e.datos, familia = e.tema.split("/")[0];
  const cliente = familia.startsWith("customers") ? (d.customer ?? { ...d, id: d.customer_id ?? d.id }) : d.customer;
  return {
    cliente: texto(cliente?.id), correo: correoDe(d.email ?? d.email_address ?? cliente?.email), telefono: telefonoDe(d.phone ?? d.phone_number ?? cliente?.phone),
    carrito: familia === "carts" ? texto(d.token ?? d.id) : familia === "checkouts" ? texto(d.cart_token) ?? (texto(d.token) ? `checkout:${d.token}` : texto(d.id) && `checkout-n:${d.id}`) : texto(d.cart_token),
    abandono: familia === "checkouts" ? texto(d.id) : undefined,
    checkout: familia === "checkouts" ? texto(d.token) : texto(d.checkout_token),
    pedido: familia === "orders" ? texto(d.id) : texto(d.order_id),
    persona: familia === "chat" ? texto(d.persona) : undefined,
    despacho: familia === "fulfillments" ? texto(d.id) : texto(d.fulfillment_id),
  };
}

export interface Extras { nuevoId: () => string }

/** Aplica un aviso y deja los seguimientos al día. Modifica la tienda recibida y devuelve las personas que ya no existen. */
export function aplicar(t: Tienda, e: Evento, x: Extras): string[] {
  const d = e.datos, r = referencias(e), borradas: string[] = [];
  const v = fecha(d.updated_at) ?? e.ocurrido;

  switch (e.tema) {
    case "chat/contacto":
    case "chat/baja":
    case "chat/reclamo":
    case "chat/resuelto":
    case "chat/respuesta":
      desdeChat(t, e, v, x);
      break;
    case "carts/create":
    case "carts/update": {
      if (!r.carrito) break;
      const c = t.carritos.find((y) => y.id === r.carrito);
      const productos = lineas(d.line_items);
      if (!c) t.carritos.push({ id: r.carrito, enCheckout: false, comprado: false, productos, total: sumar(productos), creado: fecha(d.created_at) ?? v, actualizado: v });
      else {
        c.creado = Math.min(c.creado, fecha(d.created_at) ?? v);
        // El checkout trae mejores datos: el carrito no lo pisa si es de la misma hora.
        if (v > c.actualizado || (v === c.actualizado && !c.enCheckout)) Object.assign(c, { productos, total: sumar(productos), actualizado: v });
      }
      break;
    }
    case "checkouts/create":
    case "checkouts/update": {
      if (!r.carrito) break;
      let c = t.carritos.find((y) => y.id === r.carrito || (y.checkout && y.checkout === r.checkout) || (y.abandono && y.abandono === r.abandono));
      const productos = lineas(d.line_items);
      const nuevo = !c;
      if (!c) t.carritos.push(c = { id: r.carrito, enCheckout: true, comprado: false, productos, total: 0, creado: fecha(d.created_at) ?? v, actualizado: v });
      if (nuevo || v >= c.actualizado) Object.assign(c, { productos, total: monto(d.total_price) || sumar(productos), actualizado: v });
      c.creado = Math.min(c.creado, fecha(d.created_at) ?? v);
      c.enCheckout = true;
      c.checkout ??= r.checkout;
      c.abandono ??= r.abandono;
      c.enlace = segura(d.abandoned_checkout_url) ?? c.enlace;
      if (d.completed_at) c.comprado = true;
      c.personaId = persona(t, e, v, x, borradas) ?? c.personaId;
      break;
    }
    case "orders/create":
    case "orders/updated":
    case "orders/paid":
    case "orders/cancelled": {
      if (!r.pedido) break;
      const estado = String(d.financial_status ?? "pending");
      const pago: Pago = ["paid", "partially_refunded", "authorized"].includes(estado) ? "pagado" : ["refunded", "voided"].includes(estado) ? "devuelto" : "pendiente";
      const cancelado = fecha(d.cancelled_at);
      const datos = { numero: texto(d.name)?.replace("#", "") ?? r.pedido, pago, cancelado, parcial: d.fulfillment_status === "partial", productos: lineas(d.line_items), total: monto(d.total_price), actualizado: v };
      let p = t.pedidos.find((y) => y.id === r.pedido);
      if (!p) t.pedidos.push(p = { id: r.pedido, creado: fecha(d.created_at) ?? v, ...datos });
      // Con la misma hora gana el estado más avanzado: Shopify solo informa segundos.
      else if (v > p.actualizado || (v === p.actualizado && avance(datos) >= avance(p))) Object.assign(p, datos);
      if (pago === "pagado") p.pagado = Math.min(p.pagado ?? Infinity, fecha(d.processed_at) && e.tema === "orders/create" ? fecha(d.processed_at)! : v);
      p.carrito ??= r.carrito;
      p.checkout ??= r.checkout;
      p.personaId = persona(t, e, v, x, borradas) ?? p.personaId;
      for (const f of Array.isArray(d.fulfillments) ? d.fulfillments : []) despachar(t, { ...f, order_id: r.pedido }, v);
      break;
    }
    case "fulfillments/create":
    case "fulfillments/update":
      despachar(t, d, v);
      break;
    case "fulfillment_events/create": {
      if (!r.despacho) break;
      let f = t.despachos.find((y) => y.id === r.despacho);
      const cuando = fecha(d.happened_at) ?? e.ocurrido;
      if (!f) t.despachos.push(f = { id: r.despacho, anulado: false, creado: cuando, actualizado: 0, movimientos: [] });
      f.pedido ??= r.pedido;
      mover(f, { estado: String(d.status ?? "in_transit"), mensaje: texto(d.message), ciudad: texto(d.city), pais: texto(d.country), cuando });
      break;
    }
    case "customers/update":
      persona(t, e, v, x, borradas, true);
      break;
    case "customers_email_marketing_consent/update":
    case "customers_whats_app_marketing_consent/update":
      persona(t, e, e.ocurrido, x, borradas); // puede llegar antes que el checkout: se guarda igual
      break;
    case "customers/delete":
    case "customers/redact": {
      const p = t.personas.find((y) => (r.cliente && y.externo === r.cliente) || (r.correo && y.correo === r.correo));
      if (!p) break;
      const suyos = new Set(t.pedidos.filter((y) => y.personaId === p.id).map((y) => y.id));
      t.personas = t.personas.filter((y) => y !== p);
      t.carritos = t.carritos.filter((y) => y.personaId !== p.id);
      t.pedidos = t.pedidos.filter((y) => y.personaId !== p.id);
      t.despachos = t.despachos.filter((y) => !y.pedido || !suyos.has(y.pedido));
      t.casos = t.casos.filter((y) => y.personaId !== p.id);
      borradas.push(p.id);
    }
  }
  sincronizar(t, x);
  return borradas;
}

/** Lo que se supo conversando. Un correo escrito en un chat no prueba identidad: no revive permisos ni bajas anteriores. */
function desdeChat(t: Tienda, e: Evento, v: number, x: Extras) {
  const d = e.datos, r = referencias(e);
  let p = r.persona ? t.personas.find((y) => y.id === r.persona)
    : t.personas.find((y) => (r.correo ? y.correo === r.correo : !!r.telefono && y.telefono === r.telefono));
  if (!p && r.persona) return;
  if (!p) {
    if ((!r.correo && !r.telefono) || !["chat/contacto", "chat/baja"].includes(e.tema)) return;
    t.personas.push(p = { id: x.nuevoId(), nombre: texto(d.nombre) ?? SIN_NOMBRE, correo: r.correo, telefono: r.telefono, permisoCorreo: false, permisoWhatsapp: false, baja: false, reclamo: false, version: -1, correoDesde: 0, whatsappDesde: 0 });
  }
  if (e.tema === "chat/baja") p.baja = true;
  else if (e.tema === "chat/reclamo") p.reclamo = true;
  else if (e.tema === "chat/resuelto") p.reclamo = false;
  else if (e.tema === "chat/respuesta") { for (const c of t.casos) if (c.personaId === p.id && flujo(c.flujo).tipo === "venta" && c.enviados.length) c.respondio = true; }
  else {
    if (p.nombre === SIN_NOMBRE && texto(d.nombre)) p.nombre = texto(d.nombre)!;
    p.correo ??= r.correo;
    p.telefono ??= r.telefono;
    const permisos: unknown[] = Array.isArray(d.permisos) ? d.permisos : [];
    // Solo quien nunca respondió antes puede quedar con permiso desde un chat sin identidad comprobada.
    const puede = (desde: number) => !p!.baja && (desde === 0 || (!!r.persona && v > desde));
    if (permisos.includes("correo") && p.correo && (!r.correo || p.correo === r.correo) && puede(p.correoDesde)) Object.assign(p, { permisoCorreo: true, correoDesde: v });
    if (permisos.includes("whatsapp") && p.telefono && (!r.telefono || p.telefono === r.telefono) && puede(p.whatsappDesde)) Object.assign(p, { permisoWhatsapp: true, whatsappDesde: v });
    const c = r.carrito ? t.carritos.find((y) => y.id === r.carrito) : undefined;
    if (c) { c.personaId ??= p.id; c.buscaPrecio ||= d.busca_precio === true; }
  }
}

const avance = (p: Pick<Pedido, "pago" | "cancelado">) => (p.cancelado ? 4 : 0) + { pendiente: 0, pagado: 1, devuelto: 2 }[p.pago];

function despachar(t: Tienda, d: Datos, v: number) {
  const id = texto(d.id);
  if (!id) return;
  const cuando = fecha(d.updated_at) ?? v;
  let f = t.despachos.find((y) => y.id === id);
  if (!f) t.despachos.push(f = { id, anulado: false, creado: cuando, actualizado: 0, movimientos: [] });
  f.pedido ??= texto(d.order_id);
  f.creado = fecha(d.created_at) ?? f.creado;
  if (cuando >= f.actualizado) {
    f.anulado = ["cancelled", "error", "failure"].includes(d.status) || (cuando === f.actualizado && f.anulado);
    f.seguimiento = texto(d.tracking_number) ?? f.seguimiento;
    f.url = /^https:\/\//.test(d.tracking_url ?? "") ? texto(d.tracking_url) : f.url;
    f.empresa = texto(d.tracking_company) ?? f.empresa;
    f.actualizado = cuando;
  }
  if (d.shipment_status) mover(f, { estado: String(d.shipment_status), cuando });
}

function mover(f: Despacho, m: Movimiento) {
  const igual = f.movimientos.find((y) => y.estado === m.estado && Math.abs(y.cuando - m.cuando) < 60_000);
  if (igual) { igual.mensaje ??= m.mensaje; igual.ciudad ??= m.ciudad; igual.pais ??= m.pais; return; }
  f.movimientos = [...f.movimientos, m].sort((a, b) => a.cuando - b.cuando || a.estado.localeCompare(b.estado)).slice(-80);
}

/** Encuentra o crea a la persona. Primero por su cuenta de cliente, después por correo; el teléfono solo si no hay nada más. */
function persona(t: Tienda, e: Evento, v: number, x: Extras, borradas: string[], soloExistente = false): string | undefined {
  const r = referencias(e), d = e.datos;
  if (!r.cliente && !r.correo && !r.telefono) return undefined;
  const c: Datos = (e.tema.startsWith("customers/") ? d : d.customer) ?? {};
  const porCuenta = r.cliente ? t.personas.find((p) => p.externo === r.cliente) : undefined;
  const porCorreo = r.correo ? t.personas.find((p) => p.correo === r.correo && (!r.cliente || !p.externo || p.externo === r.cliente)) : undefined;
  const porTelefono = !r.cliente && !r.correo ? t.personas.find((p) => p.telefono === r.telefono) : undefined;
  let p = porCuenta ?? porCorreo ?? porTelefono;
  if (!p && soloExistente) return undefined;
  if (!p) t.personas.push(p = { id: x.nuevoId(), nombre: SIN_NOMBRE, permisoCorreo: false, permisoWhatsapp: false, baja: false, reclamo: false, version: -1, correoDesde: 0, whatsappDesde: 0 });

  if (porCuenta && porCorreo && porCuenta !== porCorreo) { // era la misma persona: se juntan
    const otra = porCorreo;
    for (const y of [...t.carritos, ...t.pedidos, ...t.casos]) if (y.personaId === otra.id) y.personaId = p.id;
    p.baja ||= otra.baja;
    if (otra.correoDesde > p.correoDesde) Object.assign(p, { permisoCorreo: otra.permisoCorreo, correoDesde: otra.correoDesde });
    if (otra.whatsappDesde > p.whatsappDesde) Object.assign(p, { permisoWhatsapp: otra.permisoWhatsapp, whatsappDesde: otra.whatsappDesde });
    p.reclamo ||= otra.reclamo;
    p.telefono ??= otra.telefono;
    t.personas = t.personas.filter((y) => y !== otra);
    borradas.push(otra.id);
  }
  p.externo ??= r.cliente;
  const cv = fecha(c.updated_at) ?? v;
  const fresco = cv >= p.version;
  const partes = [texto(c.first_name ?? d.shipping_address?.first_name), texto(c.last_name ?? d.shipping_address?.last_name)];
  if (partes[0] && (fresco || p.nombre === SIN_NOMBRE)) p.nombre = [partes[0].trim(), partes[1] && `${partes[1].trim()[0]}.`].filter(Boolean).join(" ");
  if (r.correo && (fresco || !p.correo)) p.correo = r.correo;
  if (r.telefono && (fresco || !p.telefono)) p.telefono = r.telefono;
  if (fresco && !e.tema.startsWith("customers_")) p.version = cv;

  // Permisos. Una respuesta explícita manda; la casilla del checkout solo suma, y vale desde que se marcó.
  // "No suscrita" sin fecha es que nadie le preguntó, no que haya dicho que no.
  const explicito = (y: Datos | undefined) => y && !(y.state === "not_subscribed" && !y.consent_updated_at) && { si: y.state === "subscribed", desde: fecha(y.consent_updated_at ?? y.updated_at) ?? v };
  const correo = explicito(d.email_marketing_consent ?? c.email_marketing_consent), wa = explicito(d.whats_app_marketing_consent ?? c.whats_app_marketing_consent);
  if (correo && correo.desde >= p.correoDesde) Object.assign(p, { permisoCorreo: correo.si, correoDesde: correo.desde });
  const casilla = fecha(d.created_at) ?? v;
  if (d.buyer_accepts_marketing === true && casilla > p.correoDesde) Object.assign(p, { permisoCorreo: true, correoDesde: casilla });
  // El permiso de SMS no sirve para WhatsApp: son permisos distintos.
  if (wa && wa.desde >= p.whatsappDesde) Object.assign(p, { permisoWhatsapp: wa.si, whatsappDesde: wa.desde });
  return p.id;
}
export const SIN_NOMBRE = "Sin nombre";

// ---------- Etapas ----------
export type Etapa = "carrito" | "checkout" | "por_pagar" | "preparando" | "viaje" | "aduana" | "reparto" | "entregado" | "cancelado";
export const ETAPAS: { id: Etapa; nombre: string; antes: boolean; nota: string }[] = [
  { id: "carrito", nombre: "Dejaron el carrito", antes: true, nota: "Últimos 7 días" },
  { id: "checkout", nombre: "Llegaron al checkout", antes: true, nota: "Sin pagar" },
  { id: "por_pagar", nombre: "Pago sin completar", antes: true, nota: "Ya hicieron el pedido" },
  { id: "preparando", nombre: "Preparando", antes: false, nota: "En manos del proveedor" },
  { id: "viaje", nombre: "Viaje internacional", antes: false, nota: "Desde el proveedor" },
  { id: "aduana", nombre: "Aduana", antes: false, nota: "Ya en Chile" },
  { id: "reparto", nombre: "Reparto en Chile", antes: false, nota: "Entrega final" },
  { id: "entregado", nombre: "Entregado", antes: false, nota: "Últimos 30 días" },
];

const TRAMOS = ["viaje", "aduana", "reparto", "entregado"] as const;
const enAduana = (m: Movimiento) => /aduana|customs/i.test(m.mensaje ?? "");
const enChileYa = (m: Movimiento) => /^(cl|chile)$/i.test(m.pais ?? "");

/** En qué tramo va un paquete, según todos sus movimientos. */
export function verDespacho(f: Despacho) {
  let tramo = 0;
  const desde = [f.creado, 0, 0, 0];
  for (const m of f.movimientos) {
    const n = m.estado === "delivered" ? 3
      : ["out_for_delivery", "attempted_delivery", "ready_for_pickup"].includes(m.estado) ? 2
      : m.estado === "in_transit" ? (enAduana(m) ? 1 : enChileYa(m) ? 2 : 0) : 0;
    if (n > tramo) { tramo = n; desde[n] = m.cuando; }
  }
  const ultimo = f.movimientos.at(-1);
  return { tramo: TRAMOS[tramo], desde: desde[tramo], ultimo: Math.max(f.creado, ultimo?.cuando ?? 0), estado: tramo === 3 ? "delivered" : ultimo?.estado };
}

export function etapaPedido(p: Pedido, despachos: Despacho[]): { etapa: Etapa; desde: number } {
  if (p.cancelado) return { etapa: "cancelado", desde: p.cancelado };
  const vivos = despachos.filter((f) => f.pedido === p.id && !f.anulado).map(verDespacho);
  if (p.pago === "devuelto") return { etapa: "cancelado", desde: p.actualizado };
  if (p.pago === "pendiente" && !vivos.length) return { etapa: "por_pagar", desde: p.creado };
  if (!vivos.length || p.parcial) return { etapa: "preparando", desde: p.pagado ?? p.creado };
  // Si viaja en varios paquetes, manda el que va más atrás.
  const v = vivos.reduce((a, b) => (TRAMOS.indexOf(b.tramo) < TRAMOS.indexOf(a.tramo) || (b.tramo === a.tramo && b.desde > a.desde) ? b : a));
  return { etapa: v.tramo, desde: v.desde };
}

/** Un carrito deja de estar abandonado si terminó en pedido o si la persona compró después por otro lado. */
const yaCompro = (c: Carrito, pedidos: Pedido[]) => c.comprado || pedidos.some((p) =>
  (p.carrito && p.carrito === c.id) || (p.checkout && p.checkout === c.checkout) || (p.personaId && p.personaId === c.personaId && p.creado >= c.creado));

// ---------- Atrasos ----------
/** Días hábiles. Provisorios hasta que el dueño confirme los suyos. */
export { PLAZOS };
export type TipoAlerta = "vencido" | "entrega" | "problema" | "proveedor" | "sin_numero" | "quieto" | "aduana" | "reparto" | "por_vencer";
export interface Alerta { tipo: TipoAlerta; texto: string; consejo: string }

export function alertaPedido(p: Pedido, despachos: Despacho[], ahora: number): Alerta | null {
  const { etapa, desde } = etapaPedido(p, despachos);
  if (["cancelado", "por_pagar", "entregado"].includes(etapa)) return null;
  const total = diasHabiles(p.pagado ?? p.creado, ahora), aqui = diasHabiles(desde, ahora);
  const suyos = despachos.filter((f) => f.pedido === p.id && !f.anulado).map((f) => ({ f, ...verDespacho(f) })).filter((x) => x.tramo !== "entregado");
  const d = (n: number) => (n === 1 ? "1 día hábil" : `${n} días hábiles`);
  if (suyos.some((x) => x.estado === "attempted_delivery")) return { tipo: "entrega", texto: "Pasaron a entregar y no pudieron.", consejo: "Coordinar el segundo intento antes de que lo devuelvan." };
  if (suyos.some((x) => x.estado === "failure")) return { tipo: "problema", texto: "El transportista marcó un problema con el paquete.", consejo: "Preguntar al proveedor si hay que reenviarlo." };
  if (total > PLAZOS.total) return { tipo: "vencido", texto: `Lleva ${d(total)} y el plazo es ${PLAZOS.total}.`, consejo: "Hablar con el proveedor y ofrecer una solución a la clienta." };
  if (etapa === "preparando" && aqui > PLAZOS.preparar) return { tipo: "proveedor", texto: `El proveedor no ha despachado en ${d(aqui)}.`, consejo: "Escribirle al proveedor hoy." };
  const q = Math.max(0, ...suyos.map((x) => diasHabiles(x.ultimo, ahora)));
  if (suyos.some((x) => !x.f.seguimiento && diasHabiles(x.f.creado, ahora) > 1)) return { tipo: "sin_numero", texto: "Figura despachado, pero sin número de seguimiento.", consejo: "Pedirle el número al proveedor." };
  if (q > PLAZOS.quieto) return { tipo: "quieto", texto: `Sin movimientos hace ${d(q)}.`, consejo: "Pedir al proveedor que revise el paquete." };
  if (etapa === "aduana" && aqui > PLAZOS.aduana) return { tipo: "aduana", texto: `Lleva ${d(aqui)} en aduana.`, consejo: "Revisar si falta un documento o un pago." };
  if (etapa === "reparto" && aqui > PLAZOS.reparto) return { tipo: "reparto", texto: `Lleva ${d(aqui)} en reparto dentro de Chile.`, consejo: "Consultar al correo local." };
  if (total >= PLAZOS.aviso) return { tipo: "por_vencer", texto: `Lleva ${d(total)}: el plazo de ${PLAZOS.total} está por vencer.`, consejo: "Avisarle a la clienta antes de que pregunte." };
  return null;
}

// ---------- Seguimientos ----------
/**
 * Elige por dónde escribir. WhatsApp siempre exige permiso: es regla de Meta. Por correo, vender también lo exige, salvo a quien
 * dejó su carrito o checkout botado: a esa persona se le escribe siempre por esa compra, a menos que antes haya pedido que no.
 */
export function contacto(p: Pick<Persona, "correo" | "telefono" | "permisoCorreo" | "permisoWhatsapp"> & { correoDesde?: number }, id: FlujoId, referencia = ""): { canal: Canal; permiso: boolean; sinContacto: boolean; dejoSuCompra?: true } {
  const f = flujo(id), venta = f.tipo === "venta";
  const sirve = (c: Canal) => (c === "correo" ? !!p.correo && (!venta || p.permisoCorreo) : !!p.telefono && p.permisoWhatsapp);
  const otro: Canal = f.canal === "correo" ? "whatsapp" : "correo";
  const canal = sirve(f.canal) ? f.canal : sirve(otro) ? otro : undefined;
  // Con los carritos armados en el chat ya se le preguntó: si no aceptó, no se insiste.
  if (!canal && SIEMPRE.includes(id) && p.correo && !p.correoDesde && !referencia.startsWith("chat-")) return { canal: "correo", permiso: false, sinContacto: false, dejoSuCompra: true };
  return { canal: canal ?? f.canal, permiso: !!canal, sinContacto: !canal && (!venta || (SIEMPRE.includes(id) && !p.correo)) };
}

/** Crea los seguimientos que corresponden a los hechos y cierra los que ya no. */
export function sincronizar(t: Tienda, x: Extras) {
  const debe = new Map<string, { personaId: string; flujo: FlujoId; referencia: string; productoId: string; inicio: number; buscaPrecio?: boolean }>();
  const cierre = new Map<string, string>(), comprado = new Set<string>();
  const clave = (f: FlujoId, ref: string) => `${f}|${ref}`;
  const pedir = (personaId: string | undefined, f: FlujoId, referencia: string, l: Linea[], inicio: number, buscaPrecio?: boolean) => {
    if (personaId) debe.set(clave(f, referencia), { personaId, flujo: f, referencia, productoId: principal(l), inicio, ...(buscaPrecio && { buscaPrecio }) });
  };

  for (const c of t.carritos) {
    if (yaCompro(c, t.pedidos)) { comprado.add(clave("carrito", c.id)).add(clave("checkout", c.id)); continue; }
    if (c.enCheckout) cierre.set(clave("carrito", c.id), "Siguió al checkout.");
    if (c.productos.length) pedir(c.personaId, c.enCheckout ? "checkout" : "carrito", c.id, c.productos, c.actualizado, c.buscaPrecio);
    else for (const f of ["carrito", "checkout"] as const) cierre.set(clave(f, c.id), "Vació el carrito.");
  }
  for (const p of t.pedidos) {
    const { etapa } = etapaPedido(p, t.despachos);
    const suyos = t.despachos.filter((f) => f.pedido === p.id);
    const vigente = etapa !== "cancelado";
    // Quien vuelve a comprar ya no necesita que le recuerden la compra anterior.
    const volvio = t.pedidos.some((o) => o !== p && o.personaId && o.personaId === p.personaId && o.creado > p.creado && !o.cancelado);

    if (etapa === "por_pagar") pedir(p.personaId, "pago", p.id, p.productos, p.creado);
    else if (vigente) comprado.add(clave("pago", p.id));
    if (etapa === "preparando" && !suyos.some((f) => !f.anulado)) pedir(p.personaId, "confirmacion", p.id, p.productos, p.pagado ?? p.creado);
    else cierre.set(clave("confirmacion", p.id), vigente ? "Ya se despachó." : "Se canceló el pedido.");
    for (const f of suyos) {
      const v = verDespacho(f);
      const fin = !vigente ? "Se canceló el pedido." : f.anulado ? "El proveedor anuló este despacho." : v.tramo === "entregado" ? "Ya llegó." : null;
      const intento = f.movimientos.at(-1)?.estado === "attempted_delivery";
      if (fin) cierre.set(clave("viaje", f.id), fin); else pedir(p.personaId, "viaje", f.id, p.productos, f.creado);
      if (!fin && intento) pedir(p.personaId, "entrega", f.id, p.productos, f.movimientos.at(-1)!.cuando);
      else cierre.set(clave("entrega", f.id), fin ?? "Ya se coordinó.");
    }
    const llego = etapa === "entregado" ? etapaPedido(p, t.despachos).desde : 0;
    const dura = producto(principal(p.productos)).dura;
    for (const [f, espera] of [["uso", 0], ["resena", 0], ["recompra", dura ? (dura - 5) * DIA : -1], ["dormido", 90 * DIA]] as const) {
      if (!vigente) cierre.set(clave(f, p.id), p.cancelado ? "Se canceló el pedido." : "Se devolvió el dinero.");
      else if (volvio && (f === "recompra" || f === "dormido")) comprado.add(clave(f, p.id));
      else if (llego && espera >= 0) pedir(p.personaId, f, p.id, p.productos, llego + espera);
    }
    if (!vigente) cierre.set(clave("pago", p.id), "Se canceló el pedido.");
  }

  for (const c of t.casos) {
    if (!c.referencia) continue;
    const k = clave(c.flujo, c.referencia), d = debe.get(k);
    c.cerrado = cierre.get(k);
    if (comprado.has(k)) c.compro = true;
    if (d) {
      Object.assign(c, { personaId: d.personaId, productoId: d.productoId, ...(d.buscaPrecio && { buscaPrecio: true }) });
      if (!c.enviados.length) c.inicio = d.inicio; // si sigue comprando, la espera parte de nuevo
      debe.delete(k);
    }
  }
  for (const d of debe.values()) if (!cierre.has(clave(d.flujo, d.referencia))) t.casos.push({ id: x.nuevoId(), persona: "", enviados: [], permiso: false, ...d });
  for (const c of t.casos) {
    const p = t.personas.find((y) => y.id === c.personaId);
    if (p) Object.assign(c, { persona: p.nombre, baja: p.baja, reclamo: p.reclamo, dejoSuCompra: undefined, ...contacto(p, c.flujo, c.referencia) });
  }
}

// ---------- Lo que muestra el panel ----------
export interface Paso { texto: string; cuando: number }
export interface Recorrido {
  id: string; personaId?: string; nombre: string; etapa: Etapa; productoId: string; mas: number; total: number; numero?: string; cuando: number;
  pasos: Paso[]; alerta?: Alerta & { vista?: string }; plazo?: { van: number; de: number }; seguimiento?: string; url?: string;
}
export interface Vista { recorridos: Recorrido[]; anonimos: { carrito: number; checkout: number } }

const MOVIMIENTO: Record<string, string> = {
  label_printed: "El proveedor imprimió la etiqueta", label_purchased: "El proveedor compró el envío", confirmed: "El transportista recibió el aviso", carrier_picked_up: "El transportista retiró el paquete", in_transit: "En viaje",
  out_for_delivery: "Salió a reparto", attempted_delivery: "Intentaron entregar y no pudieron", ready_for_pickup: "Listo para retirar", delivered: "Entregado", failure: "Problema con el paquete", delayed: "El transportista avisó un atraso",
};
const decir = (m: Movimiento) => {
  const donde = m.ciudad ? ` · ${m.ciudad}` : "";
  return m.estado === "in_transit" ? (enAduana(m) ? `En aduana${donde}` : enChileYa(m) ? `En camino dentro de Chile${donde}` : `En viaje${donde}`) : `${MOVIMIENTO[m.estado] ?? "Hubo un movimiento"}${donde}`;
};

/** Lo que se le puede contar a la persona sobre su pedido, sin prometer nada que no se sepa. */
export function fichaPedido(p: Pedido, despachos: Despacho[], nombre: string, ahora: number) {
  const { etapa } = etapaPedido(p, despachos), suyos = despachos.filter((f) => f.pedido === p.id && !f.anulado);
  const van = diasHabiles(p.pagado ?? p.creado, ahora), productos = p.productos.map((l) => l.nombre + (l.cantidad > 1 ? ` × ${l.cantidad}` : "")).join(", ") || "tu pedido";
  const estado: Record<Etapa, string> = {
    carrito: "", checkout: "", por_pagar: "Está guardado, pero falta completar el pago.", preparando: "Está pagado y el proveedor lo está preparando.", viaje: "Va en viaje internacional.",
    aduana: "Ya está en Chile, pasando por aduana.", reparto: "Ya está en Chile, en reparto.", entregado: "Figura entregado.", cancelado: p.cancelado ? "Está cancelado." : "El dinero ya fue devuelto.",
  };
  const activo = ["preparando", "viaje", "aduana", "reparto"].includes(etapa), num = suyos.find((f) => f.seguimiento)?.seguimiento;
  return {
    id: p.id, numero: p.numero, personaId: p.personaId ?? "", nombre, etapa, productos, total: p.total, pagado: p.pago === "pagado", despachado: suyos.length > 0,
    alerta: alertaPedido(p, despachos, ahora)?.tipo,
    resumen: [`Pedido ${p.numero}: ${productos}.`, estado[etapa], activo && `Lleva ${van} ${van === 1 ? "día hábil" : "días hábiles"} de un máximo de ${PLAZOS.total} días hábiles.`, activo && num && `Número de seguimiento: ${num}.`].filter(Boolean).join(" "),
  };
}

/** Lo último que esta persona dejó sin pagar en la semana, listo para retomarlo en la conversación. */
export function pendienteDe(suyos: Caso[], carrito: (ref: string) => Pick<Carrito, "productos" | "total" | "enlace"> | undefined, ahora: number): Pendiente | null {
  const c = suyos.filter((x) => ["checkout", "carrito"].includes(x.flujo) && !x.compro && !x.cerrado && x.referencia && ahora - x.inicio < 7 * DIA).sort((a, b) => b.inicio - a.inicio)[0];
  const k = c && carrito(c.referencia!);
  return k?.productos.length ? { productos: k.productos.map((l) => producto(l.sku).precio ? producto(l.sku).nombre + (l.cantidad > 1 ? ` × ${l.cantidad}` : "") : l.nombre).join(", "), lineas: k.productos.filter((l) => PRODUCTOS.some((p) => p.id === l.sku)).map((l) => ({ id: l.sku, n: l.cantidad })), total: k.total, ...(k.enlace && { enlace: k.enlace }) } : null;
}

/** `vistas` guarda quién tomó cada atraso, con la clave "pedido:tipo". */
export function verTienda(t: Tienda, ahora: number, vistas: Record<string, string> = {}): Vista {
  const recorridos: Recorrido[] = [], anonimos = { carrito: 0, checkout: 0 };
  const nombre = (id?: string) => t.personas.find((p) => p.id === id)?.nombre ?? SIN_NOMBRE;
  for (const c of t.carritos) {
    if (ahora - c.actualizado > 7 * DIA || !c.productos.length || yaCompro(c, t.pedidos)) continue;
    const etapa = c.enCheckout ? "checkout" : "carrito";
    if (!c.personaId) { anonimos[etapa]++; continue; }
    recorridos.push({
      id: c.id, personaId: c.personaId, nombre: nombre(c.personaId), etapa, productoId: principal(c.productos), mas: c.productos.length - 1, total: c.total, cuando: c.actualizado,
      pasos: [{ texto: "Armó su carrito", cuando: c.creado }, ...(c.enCheckout ? [{ texto: "Dejó sus datos y se fue sin pagar", cuando: c.actualizado }] : [])],
    });
  }
  for (const p of t.pedidos) {
    const { etapa, desde } = etapaPedido(p, t.despachos);
    if ((etapa === "entregado" || etapa === "cancelado") && ahora - desde > 30 * DIA) continue;
    const suyos = t.despachos.filter((f) => f.pedido === p.id && !f.anulado);
    const pasos: Paso[] = [{ texto: `Hizo el pedido ${p.numero}`, cuando: p.creado }];
    if (p.pagado) pasos.push({ texto: "Pagó", cuando: p.pagado });
    suyos.forEach((f, i) => {
      const cual = suyos.length > 1 ? ` · paquete ${i + 1}` : "";
      pasos.push({ texto: `El proveedor despachó${cual}`, cuando: f.creado }, ...f.movimientos.map((m) => ({ texto: decir(m) + cual, cuando: m.cuando })));
    });
    if (etapa === "cancelado") pasos.push({ texto: p.cancelado ? "Se canceló" : "Se devolvió el dinero", cuando: desde });
    const alerta = alertaPedido(p, t.despachos, ahora);
    const activo = !["cancelado", "entregado", "por_pagar"].includes(etapa);
    recorridos.push({
      id: p.id, personaId: p.personaId, nombre: nombre(p.personaId), etapa, productoId: principal(p.productos), mas: p.productos.length - 1, total: p.total, numero: p.numero, cuando: desde,
      pasos: pasos.sort((a, b) => a.cuando - b.cuando), seguimiento: suyos[0]?.seguimiento, url: suyos[0]?.url,
      ...(alerta && { alerta: { ...alerta, vista: vistas[`${p.id}:${alerta.tipo}`] } }), ...(activo && { plazo: { van: diasHabiles(p.pagado ?? p.creado, ahora), de: PLAZOS.total } }),
    });
  }
  return { recorridos: recorridos.sort((a, b) => b.cuando - a.cuando), anonimos };
}
