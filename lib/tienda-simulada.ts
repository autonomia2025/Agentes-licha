// Una tienda de mentira que habla como Shopify: mismos temas y mismos campos, con personas inventadas.
// Cada recorrido trae además sus hitos reales, para comprobar que el sistema llega a la misma conclusión por su cuenta.
import { sumarHabiles } from "./calendario.ts";
import { FICHA, producto } from "./datos.ts";
import type { Etapa, Evento } from "./tienda.ts";

export const RELOJ_INICIAL = Date.UTC(2027, 0, 12, 14); // martes, 11:00 en Chile
const MIN = 60_000, HORA = 60 * MIN, DIA = 24 * HORA;
const NOMBRES = "Marcela Francisca Antonia Pablo Rosa Gloria Isabel Silvia Daniela Camila Rodrigo Sofía Lucas Valentina Martín Ignacia Tomás Joaquín Verónica Lorena Carolina Patricia Andrés Beatriz Felipe Javiera Matías Constanza Diego Elena Fernanda Gonzalo".split(" ");
const APELLIDOS = "Tapia Araya Vera Soto Muñoz Pinto Rojas Núñez Bravo Lagos Castro Díaz Fuentes Herrera Jara Leiva".split(" ");

/** Azar repetible: la misma semilla da siempre la misma tienda. */
export function azar(s: number) {
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export interface Hitos { carrito: number; checkout?: number; pedido?: number; pagado?: number; cancelado?: number; despacho?: number; anulado?: [number, number]; aduana?: number; reparto?: number; entregado?: number }
export interface RecorridoSimulado { id: string; nombre: string; anonimo: boolean; hitos: Hitos; eventos: Evento[] }

/** La verdad de cada recorrido en un momento dado. No usa la lógica de lib/tienda.ts. */
export function etapaReal(h: Hitos, t: number): Etapa | null {
  const ya = (x?: number) => x !== undefined && x <= t;
  if (ya(h.cancelado)) return "cancelado";
  if (ya(h.entregado)) return "entregado";
  if (ya(h.reparto)) return "reparto";
  if (ya(h.aduana)) return "aduana";
  if (ya(h.despacho) || (h.anulado && ya(h.anulado[0]) && !ya(h.anulado[1]))) return "viaje";
  if (ya(h.pagado)) return "preparando";
  if (ya(h.pedido)) return "por_pagar";
  if (ya(h.checkout)) return "checkout";
  return ya(h.carrito) ? "carrito" : null;
}

/** Quienes se dan de baja del correo una hora después de comprar. */
export const seRetira = (i: number) => i % 9 === 2;
/** Quienes compran suelen aceptar WhatsApp; de los que abandonan, solo quienes ya eran clientes. */
export const daWhatsapp = (i: number) => (TIPOS[i % TIPOS.length] === "checkout" ? i % 3 === 0 : i % 4 !== 2);

type Tipo = "anonimo" | "checkout" | "compra" | "transferencia" | "quieto" | "aduana" | "intento" | "proveedor" | "cancelado" | "dos_paquetes" | "anulado" | "sin_numero";
const TIPOS: Tipo[] = ["checkout", "compra", "compra", "anonimo", "transferencia", "compra", "quieto", "compra", "intento", "compra", "checkout", "proveedor", "compra", "dos_paquetes", "aduana", "compra", "cancelado", "anulado", "compra", "sin_numero"];

export function simular(n: number, base = RELOJ_INICIAL): RecorridoSimulado[] {
  return Array.from({ length: n }, (_, i) => uno(i, base));
}

function uno(i: number, base: number): RecorridoSimulado {
  const r = azar(i * 7919 + 17), tipo = TIPOS[i % TIPOS.length];
  const [nom, ape] = [NOMBRES[i % NOMBRES.length], APELLIDOS[(i * 5 + Math.floor(i / 32)) % APELLIDOS.length]];
  const seg = (t: number) => Math.floor(t / 1000) * 1000;
  const iso = (t: number) => new Date(seg(t)).toISOString();
  // Los que no pagan son recientes; los pedidos se reparten en las últimas cinco semanas y algunos parten después de "hoy".
  const inicio = seg(tipo === "checkout" || tipo === "anonimo" ? base - (i < 20 ? 25 * MIN * (1 + (i % 5)) : r() * 5 * DIA - DIA)
    : tipo === "transferencia" ? base - (0.5 + r() * 40) * HORA
    : tipo === "proveedor" ? base - (6 + r() * 3) * DIA
    : tipo === "quieto" ? base - (17 + r() * 4) * DIA
    : tipo === "aduana" ? base - (23 + r() * 2) * DIA
    : tipo === "intento" ? base - 21 * DIA
    : base - (r() * 36 - 1) * DIA);
  const id = 5000 + i, cliente = 900000 + i, carro = `carro-${id}`, token = `chk-${id}`;
  const venta = FICHA.muestras.simulados, sku = venta[(i * 3) % venta.length], p = producto(sku);
  const cantidad = r() < 0.2 ? 2 : 1;
  const line_items = [{ sku, title: p.nombre, quantity: cantidad, price: `${p.precio}.00` }];
  const total_price = `${p.precio * cantidad}.00`;
  const email = `persona${i}@ejemplo.cl`, phone = `+5690000${String(1000 + i)}`;
  const acepta = i % 5 !== 3, whatsapp = daWhatsapp(i);
  const customer = (t: number) => ({
    id: cliente, first_name: nom, last_name: ape, email, phone, updated_at: t % 2 ? null : iso(t), // Shopify aquí no informa los permisos
  });

  const eventos: Evento[] = [];
  const emitir = (tema: string, t: number, datos: Evento["datos"], demora = 0) => eventos.push({ id: `sim-${id}-${eventos.length}`, tema, ocurrido: seg(t) + demora, datos });
  const h: Hitos = { carrito: inicio };
  const cart = (t: number) => ({ id: carro, token: carro, line_items, created_at: iso(inicio), updated_at: iso(t) });
  emitir("carts/create", inicio, cart(inicio));
  emitir("carts/update", inicio + MIN, cart(inicio + MIN));
  const fin = (): RecorridoSimulado => ({ id: carro, nombre: `${nom} ${ape[0]}.`, anonimo: tipo === "anonimo", hitos: h, eventos });
  if (tipo === "anonimo") return fin();

  // Primero deja solo el correo; Shopify agrega la cuenta de cliente después.
  const chk = h.checkout = inicio + 3 * MIN;
  const checkout = (t: number, extra = {}) => ({ id, token, cart_token: carro, email, phone: null, line_items, total_price, abandoned_checkout_url: `https://tienda.ejemplo/retomar/${id}`, buyer_accepts_marketing: acepta, buyer_accepts_sms_marketing: false, completed_at: null, created_at: iso(chk), updated_at: iso(t), customer: null, ...extra });
  emitir("checkouts/create", chk, checkout(chk));
  emitir("checkouts/update", chk + 2 * MIN, checkout(chk + 2 * MIN, { phone, customer: customer(chk + 2 * MIN) }));
  // Shopify guarda el permiso de WhatsApp del checkout solo si la persona termina la compra. Antes, solo lo tiene quien ya era clienta.
  const permisoWa = (t: number) => emitir("customers_whats_app_marketing_consent/update", t, { customer_id: cliente, phone_number: phone, whats_app_marketing_consent: { state: "subscribed", opt_in_level: "single_opt_in", updated_at: iso(t), collected_from: "other" } });
  if (tipo === "checkout") { if (daWhatsapp(i)) permisoWa(chk + MIN); return fin(); }

  const hecho = h.pedido = chk + 5 * MIN;
  const transfer = tipo === "transferencia";
  const pagado = h.pagado = transfer ? (i % 40 === 4 ? undefined : hecho + 30 * HORA) : hecho;
  const pedido = (t: number, extra = {}) => ({
    id: 70000 + i, name: `#${1100 + i}`, cart_token: carro, checkout_token: token, email, phone, line_items, total_price, buyer_accepts_marketing: acepta, financial_status: "pending", fulfillment_status: null,
    cancelled_at: null, created_at: iso(hecho), processed_at: iso(hecho), updated_at: iso(t), customer: customer(t), ...extra,
  });
  const order_id = 70000 + i;
  emitir("checkouts/update", hecho, checkout(hecho, { phone, customer: customer(hecho), completed_at: iso(hecho) }));
  emitir("orders/create", hecho, pedido(hecho, transfer ? {} : { financial_status: "paid" }));
  if (whatsapp) permisoWa(hecho + MIN);
  if (seRetira(i)) emitir("customers_email_marketing_consent/update", hecho + HORA, { customer_id: cliente, email_address: email, email_marketing_consent: { state: "unsubscribed", opt_in_level: "single_opt_in", consent_updated_at: iso(hecho + HORA) } });
  if (pagado === undefined) return { ...fin(), id: String(order_id) };
  emitir("orders/paid", pagado, pedido(pagado, { financial_status: "paid" }));
  if (tipo === "cancelado") {
    h.cancelado = pagado + 6 * HORA;
    emitir("orders/cancelled", h.cancelado, pedido(h.cancelado, { financial_status: "refunded", cancelled_at: iso(h.cancelado) }));
    return { ...fin(), id: String(order_id) };
  }
  if (tipo === "proveedor") return { ...fin(), id: String(order_id) };

  const paquete = (num: number, sale: number, opciones: { corta?: "viaje" | "aduana" | "intento"; mas?: number; numero?: boolean } = {}) => {
    const fid = (80000 + i) * 10 + num;
    const ful = (t: number, extra = {}) => ({ id: fid, order_id, status: "success", tracking_company: "Correo internacional", tracking_number: opciones.numero === false ? null : `SIM${fid}CL`, tracking_url: null, shipment_status: null, created_at: iso(sale), updated_at: iso(t), ...extra });
    let e = 0;
    const evento = (t: number, status: string, message: string, city: string, country: string) =>
      emitir("fulfillment_events/create", t, { id: fid * 100 + e++, fulfillment_id: fid, order_id, status, message, city, country, happened_at: iso(t) }, Math.floor(r() * 20) * MIN);
    emitir("fulfillments/create", sale, ful(sale));
    emitir("orders/updated", sale, pedido(sale, { financial_status: "paid" }));
    evento(sale + DIA, "in_transit", "Accepted by carrier", "Shenzhen", "China");
    if (opciones.corta === "viaje") return {};
    evento(sale + 4 * DIA, "in_transit", "Departed", "Shenzhen", "China");
    const m = (opciones.mas ?? 0) * DIA;
    const aduana = seg(sale + 9 * DIA + m + r() * 2 * DIA);
    evento(aduana, "in_transit", "Arrived at customs", "Santiago", "Chile");
    if (opciones.corta === "aduana") return { aduana };
    const reparto = aduana + 3 * DIA;
    evento(reparto, "in_transit", "Handed to local carrier", "Santiago", "Chile");
    if (opciones.corta === "intento") { evento(reparto + DIA, "out_for_delivery", "Out for delivery", "Santiago", "Chile"); evento(reparto + DIA + 5 * HORA, "attempted_delivery", "Nobody home", "Santiago", "Chile"); return { aduana, reparto }; }
    evento(reparto + 2 * DIA, "out_for_delivery", "Out for delivery", "Santiago", "Chile");
    const entregado = reparto + 2 * DIA + 6 * HORA;
    evento(entregado, "delivered", "Delivered", "Santiago", "Chile");
    emitir("fulfillments/update", entregado, ful(entregado, { shipment_status: "delivered" }));
    return { aduana, reparto, entregado };
  };

  const sale = seg(sumarHabiles(pagado, 1));
  if (tipo === "anulado") {
    const fid = (80000 + i) * 10 + 9, fuera = sale + 20 * HORA;
    const ful = (t: number, status: string) => ({ id: fid, order_id, status, tracking_number: null, created_at: iso(sale), updated_at: iso(t) });
    emitir("fulfillments/create", sale, ful(sale, "success"));
    emitir("fulfillments/update", fuera, ful(fuera, "cancelled"));
    h.anulado = [sale, fuera];
    h.despacho = fuera + DIA;
    Object.assign(h, paquete(0, h.despacho));
  } else {
    h.despacho = sale;
    if (tipo === "dos_paquetes") paquete(1, sale);
    Object.assign(h, paquete(0, sale, { corta: tipo === "quieto" ? "viaje" : tipo === "aduana" || tipo === "intento" ? tipo : undefined, mas: tipo === "dos_paquetes" ? 5 : 0, numero: tipo !== "sin_numero" }));
  }
  return { ...fin(), id: String(order_id) };
}

/** Todos los avisos de la tienda simulada, en el orden en que llegarían. */
export const avisos = (n: number, base = RELOJ_INICIAL): Evento[] => simular(n, base).flatMap((x) => x.eventos).sort((a, b) => a.ocurrido - b.ocurrido);
export const TAMANO = 60;
