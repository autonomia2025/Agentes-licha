// Shopify, IA, correo y WhatsApp de mentira, en este mismo computador. Anota todo lo que se les pide.
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { CONSULTAS } from "../lib/shopify.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Nodo = Record<string, any>;
export interface Llamada { ruta: string; metodo: string; claves: Nodo; cuerpo: Nodo }
type Respuesta = { estado?: number; datos: unknown } | "cortar";
const nombre = (q: string) => Object.entries(CONSULTAS).find(([, v]) => v === q)?.[0] ?? "desconocida";

export const PRODUCTOS_REALES = ["huila", "alerce", "guji", "v60", "moka", "prensa", "molino", "taza"].map((handle, i) => ({ id: `gid://shopify/Product/${900 + i}`, handle, title: handle.toUpperCase(),
  variants: { nodes: (handle === "huila" ? [1, 2] : [1]).map((k) => ({ id: `gid://shopify/ProductVariant/${(900 + i) * 10 + k}`, price: `${(i + 1) * 1000 + 990}.00`, availableForSale: handle !== "prensa", inventoryPolicy: "DENY", inventoryQuantity: 7, inventoryItem: { tracked: true, unitCost: { amount: `${(i + 1) * 300}.0` } } })) } }));
const plata = (n: number) => ({ shopMoney: { amount: `${n}.0` } });
const fecha = (n: number) => new Date(n).toISOString().replace(".000", "");

/** Pedidos y checkouts como los entrega Shopify. */
export function tiendaReal(base: number) {
  const cliente = (i: number) => ({ id: `gid://shopify/Customer/${5000 + i}`, firstName: `Clienta${i}`, lastName: "Prueba", updatedAt: fecha(base - 9 * 3_600_000), defaultEmailAddress: { emailAddress: `c${i}@ejemplo.cl`, marketingState: i % 3 ? "SUBSCRIBED" : "NOT_SUBSCRIBED", marketingUpdatedAt: fecha(base - 9 * 3_600_000) }, defaultPhoneNumber: { phoneNumber: `+5691234${String(1000 + i)}`, whatsAppMarketingConsent: { state: i % 2 ? "SUBSCRIBED" : "NEVER_SUBSCRIBED", updatedAt: fecha(base - 9 * 3_600_000) } } });
  const linea = (k: number, n: number) => ({ title: PRODUCTOS_REALES[k].title, sku: "", quantity: n, product: { id: PRODUCTOS_REALES[k].id }, originalUnitPriceSet: plata((k + 1) * 1000 + 990) });
  const pedidos = Array.from({ length: 24 }, (_, i): Nodo => {
    const creado = base - (i + 2) * 6 * 3_600_000, lineas = [linea(i % 8, 1 + (i % 3)), ...(i % 4 ? [] : [linea((i + 3) % 8, 1)])], enviado = i % 3 === 1;
    return {
      id: `gid://shopify/Order/${7000 + i}`, name: `#${1100 + i}`, createdAt: fecha(creado), updatedAt: fecha(creado + 3_600_000), processedAt: fecha(creado), cancelledAt: i === 5 ? fecha(creado + 1_800_000) : null,
      displayFinancialStatus: i === 5 ? "REFUNDED" : i % 5 === 2 ? "PENDING" : "PAID", displayFulfillmentStatus: enviado ? "FULFILLED" : "UNFULFILLED", email: `c${i}@ejemplo.cl`, phone: null, cartToken: `carro${i}`, checkoutToken: `check${i}`,
      totalPriceSet: plata(lineas.reduce((s, l) => s + l.quantity * Number(l.originalUnitPriceSet.shopMoney.amount), 2990)), customer: cliente(i), shippingAddress: { firstName: `Clienta${i}`, lastName: "Prueba", phone: null }, lineItems: { nodes: lineas },
      fulfillments: enviado ? [{ id: `gid://shopify/Fulfillment/${8000 + i}`, status: "SUCCESS", createdAt: fecha(creado + 3_000_000), updatedAt: fecha(creado + 3_000_000), displayStatus: "IN_TRANSIT", trackingInfo: [{ number: `TRK${i}`, url: `https://rastreo.ejemplo/TRK${i}`, company: "4PX" }], events: { nodes: [{ id: `gid://shopify/FulfillmentEvent/${8500 + i}`, status: "IN_TRANSIT", message: "En viaje", city: null, country: "CN", happenedAt: fecha(creado + 3_300_000) }] } }] : [],
    };
  });
  const checkouts = Array.from({ length: 12 }, (_, i): Nodo => {
    const creado = base - (i + 1) * 40 * 60_000, l = linea((i + 3) % 8, 1);
    return { id: `gid://shopify/AbandonedCheckout/${6000 + i}`, createdAt: fecha(creado), updatedAt: fecha(creado), completedAt: null, abandonedCheckoutUrl: `https://tienda.ejemplo/checkouts/cn/tokendecheckout${100 + i}/recover?key=k${i}`, totalPriceSet: plata(Number(l.originalUnitPriceSet.shopMoney.amount)), customer: cliente(100 + i), lineItems: { nodes: [l] } };
  });
  return { pedidos, checkouts };
}

export async function abrirServicios(base: number) {
  const llamadas: Llamada[] = [], tienda = tiendaReal(base);
  const permisos = ["read_orders", "read_customers", "read_products", "read_inventory", "read_fulfillments", "write_orders", "write_discounts"];
  const s = {
    llamadas, tienda, permisos, avisos: [] as Nodo[], cancelados: [] as string[], plantillas: [] as Nodo[], codigos: [] as string[],
    /** Respuestas de la IA, en orden. Sin ninguna, contesta un saludo. */
    ia: [] as (Nodo | ((c: Nodo) => Nodo))[], limite: 20 as number | null, recibidos: {} as Record<string, Nodo>,
    /** Para simular fallas: si devuelve algo, esa es la respuesta. */
    fallar: undefined as ((x: Llamada, operacion?: string) => Respuesta | undefined) | undefined,
    de: (parte: string, operacion?: string) => llamadas.filter((x) => x.ruta.startsWith(parte) && (!operacion || nombre(x.cuerpo.query) === operacion)),
    dominio: "verified", cerrar: () => new Promise((r) => { servidor.closeAllConnections(); servidor.close(r); }),
  };
  const paginar = (lista: Nodo[], v: Nodo, n: number) => { const i = Number(v.cursor ?? 0); return { nodes: lista.slice(i, i + n), pageInfo: { hasNextPage: i + n < lista.length, endCursor: String(i + n) } }; };
  const graphql = (q: string, v: Nodo): Nodo => {
    switch (nombre(q)) {
      case "tienda": return { shop: { name: "Prueba", currencyCode: "CLP", ianaTimezone: "America/Santiago", primaryDomain: { host: "tienda.ejemplo" }, plan: { publicDisplayName: "Grow" } }, currentAppInstallation: { accessScopes: s.permisos.map((handle) => ({ handle })) } };
      case "productos": return { products: paginar(PRODUCTOS_REALES, v, 5) };
      case "pedidos": case "numerosPedidos": return { orders: paginar(tienda.pedidos, v, 10) };
      case "checkouts": case "numerosCheckouts": return { abandonedCheckouts: paginar(tienda.checkouts, v, 5) };
      case "unPedido": return { order: tienda.pedidos.find((p) => p.id === v.id) };
      case "unCheckout": return { abandonedCheckouts: { nodes: tienda.checkouts.filter((c) => c.id.endsWith(`/${v.filtro.slice(3)}`)) } };
      case "avisos": return { webhookSubscriptions: { nodes: s.avisos } };
      case "crearAviso": s.avisos.push({ id: `${s.avisos.length}`, topic: v.tema, uri: v.uri }); return { webhookSubscriptionCreate: { webhookSubscription: { id: "1" }, userErrors: [] } };
      case "antesDeCancelar": { const p = tienda.pedidos.find((x) => x.id === v.id); return { order: p && { ...p, fulfillments: p.fulfillments.slice(0, 1) } }; }
      case "cancelar": s.cancelados.push(v.id); tienda.pedidos.find((x) => x.id === v.id)!.cancelledAt = fecha(base); return { orderCancel: { job: { id: "j", done: false }, orderCancelUserErrors: [] } };
      case "descuento": { const ya = s.codigos.includes(v.d.code); if (!ya) s.codigos.push(v.d.code); return { discountCodeBasicCreate: { codeDiscountNode: ya ? null : { id: "d" }, userErrors: ya ? [{ message: "ya existe", code: "TAKEN" }] : [] } }; }
    }
    throw new Error("Consulta desconocida");
  };
  const responder = (x: Llamada): Respuesta => {
    const op = x.ruta.includes("graphql") ? nombre(x.cuerpo.query) : undefined, f = s.fallar?.(x, op);
    if (f) return f;
    if (x.ruta === "/shopify/admin/oauth/access_token") return { datos: { access_token: "llave", scope: "", expires_in: 86399 } };
    if (op) return x.claves["x-shopify-access-token"] === "llave" ? { datos: { data: graphql(x.cuerpo.query, x.cuerpo.variables) } } : { estado: 401, datos: { errors: "no" } };
    if (x.ruta === "/ia/key") return { datos: { data: { limit: s.limite, limit_remaining: s.limite } } };
    if (x.ruta === "/ia/chat/completions") { const m = s.ia.shift() ?? { content: "¡Hola! ¿En qué te ayudo?" }; return { datos: { choices: [{ finish_reason: "stop", message: { role: "assistant", ...(typeof m === "function" ? m(x.cuerpo) : m) } }] } }; }
    if (x.ruta === "/correo/domains") return { datos: { data: [{ name: "ejemplo.cl", status: s.dominio }] } };
    if (x.ruta === "/correo/emails") return { datos: { id: `m${llamadas.length}` } };
    if (x.ruta.startsWith("/correo/emails/receiving/")) return s.recibidos[x.ruta.split("/").at(-1)!] ? { datos: s.recibidos[x.ruta.split("/").at(-1)!] } : { estado: 404, datos: { message: "no está" } };
    if (/^\/kapso\/\d+\/messages$/.test(x.ruta)) return { datos: { messages: [{ id: `wamid.${llamadas.length}` }] } };
    if (x.ruta === "/numeros/111") return { datos: { data: { phone_number_id: "111", business_account_id: "222" } } };
    if (x.ruta.startsWith("/kapso/222/message_templates")) {
      if (x.metodo === "GET") { const i = Number(new URL(x.ruta, "http://x").searchParams.get("after") ?? 0), l = s.plantillas.slice(i, i + 100); return { datos: { data: l, paging: { cursors: { after: String(i + 100) } } } }; }
      if (s.plantillas.some((p) => p.name === x.cuerpo.name)) return { estado: 400, datos: { error: { message: "ya existe" } } };
      s.plantillas.push({ name: x.cuerpo.name, status: "PENDING" });
      return { datos: { id: "1", status: "PENDING", category: x.cuerpo.category } };
    }
    if (x.ruta.startsWith("/kapso/")) return { datos: { display_phone_number: "+56 9 0000 0000", verified_name: "Prueba", quality_rating: "GREEN" } };
    return { estado: 404, datos: {} };
  };
  const servidor = createServer((req, res) => {
    const trozos: Buffer[] = [];
    req.on("data", (t) => trozos.push(t)).on("end", () => {
      const t = Buffer.concat(trozos).toString(), x: Llamada = { ruta: req.url!, metodo: req.method!, claves: req.headers, cuerpo: t ? JSON.parse(t) : {} };
      llamadas.push(x);
      const r = responder(x);
      if (r === "cortar") return void req.socket.destroy();
      res.writeHead(r.estado ?? 200, { "Content-Type": "application/json" }).end(JSON.stringify(r.datos));
    });
  });
  await new Promise<void>((r) => servidor.listen(0, "127.0.0.1", r));
  process.env.SERVICIOS_DE_PRUEBA = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  return s;
}

export const CLAVES: Record<string, string> = {
  SHOPIFY_TIENDA: "prueba.myshopify.com", SHOPIFY_CLIENT_ID: "id", SHOPIFY_CLIENT_SECRET: "secreto-shopify", OPENROUTER_API_KEY: "clave-ia", IA_MODELO: "modelo/prueba", PANEL_URL: "https://panel.ejemplo", TIENDA_URL: "https://tienda.ejemplo/",
  CORREO_API_KEY: "clave-correo", CORREO_DESDE: "Prueba <hola@ejemplo.cl>", CORREO_WEBHOOK_SECRET: `whsec_${Buffer.from("secreto-correo").toString("base64")}`, KAPSO_API_KEY: "clave-kapso", KAPSO_PHONE_NUMBER_ID: "111", KAPSO_WEBHOOK_SECRET: "secreto-kapso", CRON_SECRET: "secreto-cron-largo-de-prueba",
};
