// Convierte lo que se lee de Shopify a la misma forma de sus avisos: así hay una sola lógica para ambos caminos.
// Todas las consultas se revisaron contra el esquema oficial 2026-10.
import type { Evento } from "./tienda.ts";
import type { Producto } from "./tipos.ts";

export const VERSION = "2026-10";
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Nodo = Record<string, any>;
export const numeroDe = (gid: unknown) => String(gid ?? "").split("/").at(-1)!.split("?")[0];
const lista = (x: Nodo | undefined): Nodo[] => x?.nodes ?? [];
const plata = (x: Nodo | undefined) => x?.shopMoney?.amount;

const CLIENTE = `customer { id firstName lastName updatedAt
  defaultEmailAddress { emailAddress marketingState marketingUpdatedAt }
  defaultPhoneNumber { phoneNumber whatsAppMarketingConsent { state updatedAt } } }`;
const PEDIDO = `id name createdAt updatedAt processedAt cancelledAt displayFinancialStatus displayFulfillmentStatus email phone cartToken checkoutToken
  totalPriceSet { shopMoney { amount } }
  ${CLIENTE}
  shippingAddress { firstName lastName phone }
  lineItems(first: 50) { nodes { title sku quantity product { id } originalUnitPriceSet { shopMoney { amount } } } }
  fulfillments(first: 10) { id status createdAt updatedAt displayStatus trackingInfo(first: 1) { number url company }
    events(first: 30) { nodes { id status message city country happenedAt } } }`;
const CHECKOUT = `id createdAt updatedAt completedAt abandonedCheckoutUrl totalPriceSet { shopMoney { amount } }
  ${CLIENTE}
  lineItems(first: 50) { nodes { title sku quantity product { id } originalUnitPriceSet { shopMoney { amount } } } }`;

export const CONSULTAS = {
  tienda: `query { shop { name currencyCode ianaTimezone primaryDomain { host } plan { publicDisplayName } } currentAppInstallation { accessScopes { handle } } }`,
  pedidos: `query ($cursor: String, $filtro: String) { orders(first: 10, after: $cursor, query: $filtro, sortKey: UPDATED_AT) { nodes { ${PEDIDO} } pageInfo { hasNextPage endCursor } } }`,
  checkouts: `query ($cursor: String, $filtro: String) { abandonedCheckouts(first: 10, after: $cursor, query: $filtro) { nodes { ${CHECKOUT} } pageInfo { hasNextPage endCursor } } }`,
  numerosPedidos: `query ($cursor: String, $filtro: String) { orders(first: 100, after: $cursor, query: $filtro) { nodes { id } pageInfo { hasNextPage endCursor } } }`,
  numerosCheckouts: `query ($cursor: String, $filtro: String) { abandonedCheckouts(first: 100, after: $cursor, query: $filtro) { nodes { id } pageInfo { hasNextPage endCursor } } }`,
  unPedido: `query ($id: ID!) { order(id: $id) { ${PEDIDO} } }`,
  unCheckout: `query ($filtro: String) { abandonedCheckouts(first: 1, query: $filtro) { nodes { ${CHECKOUT} } } }`,
  productos: `query ($cursor: String) { products(first: 20, after: $cursor, query: "status:active") { nodes { id handle title
    variants(first: 50) { nodes { id price availableForSale inventoryPolicy inventoryQuantity inventoryItem { tracked unitCost { amount } } } } } pageInfo { hasNextPage endCursor } } }`,
  avisos: `query { webhookSubscriptions(first: 100) { nodes { id topic uri } } }`,
  crearAviso: `mutation ($tema: WebhookSubscriptionTopic!, $uri: String!) { webhookSubscriptionCreate(topic: $tema, webhookSubscription: { uri: $uri, format: JSON }) { webhookSubscription { id } userErrors { message } } }`,
  antesDeCancelar: `query ($id: ID!) { order(id: $id) { id cancelledAt displayFulfillmentStatus fulfillments(first: 1) { id } totalPriceSet { shopMoney { amount } } } }`,
  cancelar: `mutation ($id: ID!, $nota: String) { orderCancel(orderId: $id, reason: CUSTOMER, refundMethod: { originalPaymentMethodsRefund: true }, restock: true, notifyCustomer: true, staffNote: $nota) { job { id done } orderCancelUserErrors { message code } } }`,
  descuento: `mutation ($d: DiscountCodeBasicInput!) { discountCodeBasicCreate(basicCodeDiscount: $d) { codeDiscountNode { id } userErrors { message code } } }`,
} as const;

/** El nombre del tema tal como lo pide Shopify. */
export const temaShopify = (t: string) => t.toUpperCase().replace("/", "_");

/** Solo cuentan las respuestas explícitas: quien nunca contestó no dio permiso ni lo negó. */
const CLARO = new Set(["SUBSCRIBED", "UNSUBSCRIBED"]);
const cliente = (c: Nodo | null | undefined) => {
  if (!c) return undefined;
  const e = c.defaultEmailAddress, f = c.defaultPhoneNumber, w = f?.whatsAppMarketingConsent;
  return {
    id: numeroDe(c.id), first_name: c.firstName, last_name: c.lastName, updated_at: c.updatedAt, email: e?.emailAddress, phone: f?.phoneNumber,
    ...(CLARO.has(e?.marketingState) && { email_marketing_consent: { state: e.marketingState.toLowerCase(), consent_updated_at: e.marketingUpdatedAt } }),
    ...(CLARO.has(w?.state) && { whats_app_marketing_consent: { state: w.state.toLowerCase(), consent_updated_at: w.updatedAt } }),
  };
};
const articulos = (x: Nodo) => lista(x.lineItems).map((l) => ({ sku: l.sku, title: l.title, quantity: l.quantity, price: plata(l.originalUnitPriceSet), product_id: l.product && numeroDe(l.product.id) }));

/** Un pedido leído de Shopify, como la serie de avisos que lo habría creado. */
export function pedidoAEventos(o: Nodo): Evento[] {
  const id = numeroDe(o.id), ocurrido = Date.parse(o.updatedAt), marca = `imp-${id}-${ocurrido}`;
  const pedido: Evento = { id: marca, tema: "orders/create", ocurrido, datos: {
    id, name: o.name, created_at: o.createdAt, updated_at: o.updatedAt, processed_at: o.processedAt, cancelled_at: o.cancelledAt, email: o.email, phone: o.phone, cart_token: o.cartToken, checkout_token: o.checkoutToken,
    financial_status: String(o.displayFinancialStatus ?? "PENDING").toLowerCase(), fulfillment_status: o.displayFulfillmentStatus === "PARTIALLY_FULFILLED" ? "partial" : undefined, total_price: plata(o.totalPriceSet),
    customer: cliente(o.customer), shipping_address: o.shippingAddress && { first_name: o.shippingAddress.firstName, last_name: o.shippingAddress.lastName }, line_items: articulos(o),
    fulfillments: (o.fulfillments ?? []).map((f: Nodo) => ({ id: numeroDe(f.id), status: String(f.status).toLowerCase(), created_at: f.createdAt, updated_at: f.updatedAt, tracking_number: f.trackingInfo?.[0]?.number, tracking_url: f.trackingInfo?.[0]?.url, tracking_company: f.trackingInfo?.[0]?.company })),
  } };
  return [pedido, ...(o.fulfillments ?? []).flatMap((f: Nodo) => lista(f.events).map((v): Evento => ({
    id: `imp-${numeroDe(v.id)}`, tema: "fulfillment_events/create", ocurrido: Date.parse(v.happenedAt),
    datos: { fulfillment_id: numeroDe(f.id), order_id: id, status: String(v.status).toLowerCase(), message: v.message, city: v.city, country: v.country, happened_at: v.happenedAt },
  })))];
}

export function checkoutAEvento(c: Nodo): Evento {
  const id = numeroDe(c.id), ocurrido = Date.parse(c.updatedAt);
  return { id: `imp-c-${id}-${ocurrido}`, tema: "checkouts/update", ocurrido, datos: {
    id, token: /\/checkouts\/(?:[a-z]{2}\/)?([\w-]{16,})/.exec(c.abandonedCheckoutUrl ?? "")?.[1], created_at: c.createdAt, updated_at: c.updatedAt, completed_at: c.completedAt, abandoned_checkout_url: c.abandonedCheckoutUrl,
    total_price: plata(c.totalPriceSet), customer: cliente(c.customer), line_items: articulos(c),
  } };
}

/** Lo que Shopify sabe de un producto y cambia seguido. */
export interface EnCatalogo { shopify: string; nombre: string; precio: number; stock: number | null; costo: number | null; variante?: string }
export function productoACatalogo(p: Nodo): [string, EnCatalogo] {
  const v = lista(p.variants), hay = v.filter((x) => x.availableForSale);
  const costos = v.map((x) => Number(x.inventoryItem?.unitCost?.amount)), manda = hay[0] ?? v[0];
  // Solo limita el stock si Shopify lo cuenta y no permite vender de más.
  const cuenta = v.length > 0 && v.every((x) => x.inventoryItem?.tracked && x.inventoryPolicy === "DENY");
  return [p.handle, {
    shopify: numeroDe(p.id), nombre: p.title, precio: Math.round(Number(manda?.price) || 0),
    stock: !hay.length ? 0 : cuenta ? v.reduce((s, x) => s + Math.max(0, x.inventoryQuantity ?? 0), 0) : null,
    // Con varias variantes se usa el costo más alto; si falta alguno, no se sabe.
    costo: costos.length && costos.every((c) => c > 0) ? Math.round(Math.max(...costos)) : null,
    ...(v.length === 1 && { variante: numeroDe(v[0].id) }),
  }];
}

/** El catálogo real manda en precio, stock y costo. La ficha aporta nombre corto, foto y cómo venderlo. */
export function conCatalogo(ficha: Producto[], cat: Record<string, EnCatalogo>): Producto[] {
  if (!Object.keys(cat).length) return ficha;
  const de = (p: Producto) => Object.entries(cat).find(([h, c]) => (p.shopify ? c.shopify === p.shopify : h === p.id));
  const usados = new Set<string>();
  const propios = ficha.map((p): Producto => {
    const x = de(p);
    if (!x) return { ...p, stock: 0 }; // ya no está publicado
    usados.add(x[0]);
    const c = x[1];
    return { ...p, precio: c.precio || p.precio, stock: c.stock, costo: c.costo ?? p.costo, shopify: c.shopify, variante: c.variante };
  });
  const nuevos = Object.entries(cat).filter(([h, c]) => !usados.has(h) && c.precio > 0).map(([h, c]): Producto => ({ id: h, nombre: c.nombre.slice(0, 90), detalle: "", precio: c.precio, stock: c.stock, costo: c.costo, shopify: c.shopify, variante: c.variante, dibujo: "bolsa", color: "#8fa6b2" }));
  return [...propios, ...nuevos];
}

/** Compara lo que muestra el panel con lo que dice Shopify, campo por campo y sin usar la conversión de arriba. */
export interface Guardado { numero?: string; total: number; pago?: string; cancelado?: boolean; correo?: string | null; productos: { nombre: string; cantidad: number; precio: number }[]; seguimientos?: string[] }
export function diferencias(real: Nodo, g: Guardado | undefined, tipo: "pedido" | "checkout"): string[] {
  if (!g) return ["no está en el panel"];
  const d: string[] = [];
  const ver = (que: string, a: unknown, b: unknown) => { if (JSON.stringify(a ?? null) !== JSON.stringify(b ?? null)) d.push(que); };
  ver("total", Math.round(Number(real.totalPriceSet.shopMoney.amount)), g.total);
  const orden = (l: unknown[]) => l.map((x) => JSON.stringify(x)).sort();
  ver("productos", orden(real.lineItems.nodes.map((l: Nodo) => [l.title, l.quantity, Math.round(Number(l.originalUnitPriceSet.shopMoney.amount))])), orden(g.productos.map((p) => [p.nombre, p.cantidad, p.precio])));
  const correo = real.email || real.customer?.defaultEmailAddress?.emailAddress;
  if (correo) ver("correo", correo.toLowerCase(), g.correo);
  if (tipo === "pedido") {
    ver("número", real.name.replace("#", ""), g.numero);
    const f = real.displayFinancialStatus;
    ver("pago", f === "REFUNDED" || f === "VOIDED" ? "devuelto" : f === "PAID" || f === "AUTHORIZED" || f === "PARTIALLY_REFUNDED" ? "pagado" : "pendiente", g.pago);
    ver("cancelación", !!real.cancelledAt, !!g.cancelado);
    ver("seguimiento", real.fulfillments.filter((x: Nodo) => x.status === "SUCCESS").map((x: Nodo) => x.trackingInfo[0]?.number).filter(Boolean).sort(), [...(g.seguimientos ?? [])].sort());
  }
  return d;
}
