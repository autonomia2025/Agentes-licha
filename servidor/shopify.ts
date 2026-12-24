// La conexión con la tienda. Leer es libre; lo único que cambia algo es cancelarPedido y crearDescuento, y ambos exigen la puerta "cambios".
import { CONSULTAS, VERSION, checkoutAEvento, diferencias, numeroDe, pedidoAEventos, productoACatalogo, temaShopify, type EnCatalogo } from "../lib/shopify.ts";
import { CONFIG_INICIAL } from "../lib/datos.ts";
import { TEMAS } from "../lib/tienda.ts";
import type { Base } from "./base.ts";
import { ponerFicha } from "./ficha.ts";
import { ErrorServicio, esperar, pedir, sitioTienda, web } from "./pedir.ts";
import { abierta, anotarPrueba, leerConexiones } from "./puertas.ts";
import { anotarAviso, procesarAvisos } from "./tienda.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Nodo = Record<string, any>;
const DIA = 86_400_000;
export const DOMINIO = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

let llave: { token: string; vence: number; de: string } | undefined;
/** Shopify entrega una llave que dura 24 horas. Vive solo en memoria. */
async function token(): Promise<string> {
  const { SHOPIFY_TIENDA: tienda = "", SHOPIFY_CLIENT_ID: id = "", SHOPIFY_CLIENT_SECRET: secreto = "" } = process.env;
  if (!DOMINIO.test(tienda)) throw new ErrorServicio("SHOPIFY_TIENDA debe ser la dirección interna, por ejemplo mi-tienda.myshopify.com.", 0);
  const de = `${tienda}:${id}`;
  if (llave?.de === de && llave.vence > Date.now() + 300_000) return llave.token;
  const r = await pedir("Shopify", `${sitioTienda()}/admin/oauth/access_token`, { cuerpo: { client_id: id, client_secret: secreto, grant_type: "client_credentials" }, repetible: true }).catch((e) => {
    if (JSON.stringify(e.datos ?? "").includes("shop_not_permitted")) throw new ErrorServicio("La aplicación y la tienda no son de la misma cuenta de Shopify. La aplicación debe crearla el dueño de la tienda.", e.estado);
    throw e;
  });
  llave = { token: r.access_token, vence: Date.now() + (r.expires_in ?? 3600) * 1000, de };
  return llave.token;
}
export const olvidarLlave = () => { llave = undefined; };

/** `cambia`: es una acción. Si se corta la conexión no se repite sola, porque pudo haberse hecho. */
export async function shopify(consulta: string, variables: Nodo = {}, cambia = false): Promise<Nodo> {
  for (let intento = 1; ; intento++) {
    let r: Nodo;
    try {
      r = await pedir("Shopify", `${sitioTienda()}/admin/api/${VERSION}/graphql.json`, { cuerpo: { query: consulta, variables }, claves: { "X-Shopify-Access-Token": await token() }, repetible: !cambia, plazo: 25_000 });
    } catch (e) {
      if (e instanceof ErrorServicio && e.estado === 401 && intento === 1) { olvidarLlave(); continue; }
      throw e;
    }
    if (!r.errors?.length) return r.data;
    if (r.errors.some((e: Nodo) => e.extensions?.code === "THROTTLED") && intento < 8) { await esperar(1500 * intento); continue; }
    const negado = r.errors.find((e: Nodo) => e.extensions?.code === "ACCESS_DENIED");
    throw new ErrorServicio(negado ? `A la aplicación le falta un permiso de Shopify: ${String(negado.message).slice(0, 200)}` : `Shopify rechazó la consulta: ${String(r.errors[0].message).slice(0, 200)}`, 200, r.errors);
  }
}
async function* paginas(consulta: string, campo: string, filtro?: string): AsyncGenerator<Nodo[]> {
  let cursor: string | null = null;
  do {
    const r: Nodo = (await shopify(consulta, { cursor, ...(filtro && { filtro }) }))[campo];
    yield r.nodes;
    cursor = r.pageInfo.hasNextPage ? r.pageInfo.endCursor : null;
  } while (cursor);
}

const PERMISOS = ["read_orders", "read_customers", "read_products", "read_inventory", "read_fulfillments"];
export async function comprobarShopify(): Promise<{ ok: boolean; nota: string }> {
  const r = await shopify(CONSULTAS.tienda);
  const tiene: string[] = r.currentAppInstallation.accessScopes.map((x: Nodo) => x.handle);
  const faltan = PERMISOS.filter((p) => !tiene.includes(p) && !tiene.includes(p.replace("read", "write")));
  if (faltan.length) return { ok: false, nota: `Conecta con ${r.shop.name}, pero faltan permisos: ${faltan.join(", ")}.` };
  if (r.shop.currencyCode !== "CLP") return { ok: false, nota: `La tienda vende en ${r.shop.currencyCode} y el sistema trabaja en pesos chilenos.` };
  return { ok: true, nota: `Conectada con ${r.shop.name} (${r.shop.primaryDomain.host}). Plan ${r.shop.plan.publicDisplayName}.` };
}
export async function comprobarCambios(): Promise<{ ok: boolean; nota: string }> {
  const tiene: string[] = (await shopify(CONSULTAS.tienda)).currentAppInstallation.accessScopes.map((x: Nodo) => x.handle);
  const faltan = ["write_orders", "write_discounts"].filter((p) => !tiene.includes(p));
  return faltan.length ? { ok: false, nota: `Faltan permisos en Shopify: ${faltan.join(", ")}.` } : { ok: true, nota: "Puede cancelar pedidos y crear descuentos." };
}

const exigirReal = async (b: Base) => { const c = await leerConexiones(b.q); if (!c.real) throw new ErrorServicio(c.problema ?? "Primero hay que conectar Shopify.", 0); };

/** Trae precio, stock y costo. Si Shopify responde vacío, se conserva lo anterior. */
export async function traerCatalogo(b: Base): Promise<number> {
  await exigirReal(b);
  const cat: Record<string, EnCatalogo> = {};
  for await (const pagina of paginas(CONSULTAS.productos, "products")) for (const p of pagina) { const [h, c] = productoACatalogo(p); cat[h] = c; }
  const n = Object.keys(cat).length;
  if (n) await b.q("insert into ajustes (config, catalogo) values ($1, $2) on conflict (id) do update set catalogo = excluded.catalogo", [JSON.stringify(CONFIG_INICIAL), JSON.stringify(cat)]);
  // Los pedidos se reconocen por el número de cada producto: tiene que estar en uso antes de leerlos.
  await ponerFicha(b, Date.now(), true);
  return n;
}

/** Trae pedidos y checkouts. Repetirlo no duplica nada: sirve también para ponerse al día si se perdió un aviso. */
export async function importar(b: Base, desde: number, contar: (texto: string) => void = () => {}): Promise<{ pedidos: number; checkouts: number }> {
  await exigirReal(b);
  const filtro = `updated_at:>='${new Date(desde).toISOString()}'`, r = { pedidos: 0, checkouts: 0 };
  for await (const pagina of paginas(CONSULTAS.checkouts, "abandonedCheckouts", filtro)) {
    for (const c of pagina) await anotarAviso(b, checkoutAEvento(c));
    r.checkouts += pagina.length; await procesarAvisos(b); contar(`${r.checkouts} checkouts`);
  }
  for await (const pagina of paginas(CONSULTAS.pedidos, "orders", filtro)) {
    for (const o of pagina) for (const e of pedidoAEventos(o)) await anotarAviso(b, e);
    r.pedidos += pagina.length; await procesarAvisos(b); contar(`${r.pedidos} pedidos`);
  }
  return r;
}

/** Le pide a Shopify que avise de cada cambio. Solo crea los avisos que faltan. */
export async function registrarAvisos(): Promise<{ creados: number; total: number }> {
  const uri = `${web("PANEL_URL")}/api/shopify`;
  if (!/^https:\/\//.test(uri)) throw new ErrorServicio("Falta PANEL_URL con la dirección pública del panel (https).", 0);
  const ya = new Set((await shopify(CONSULTAS.avisos)).webhookSubscriptions.nodes.filter((x: Nodo) => x.uri === uri).map((x: Nodo) => x.topic));
  // Este lo exige Shopify a todas las aplicaciones y se configura en la propia aplicación.
  const temas = TEMAS.filter((t) => t !== "customers/redact").map(temaShopify);
  let creados = 0;
  for (const tema of temas) if (!ya.has(tema)) {
    const { userErrors: [e] } = (await shopify(CONSULTAS.crearAviso, { tema, uri }, true)).webhookSubscriptionCreate;
    if (e) throw new ErrorServicio(`Shopify no aceptó el aviso ${tema}: ${e.message}`, 200);
    creados++;
  }
  return { creados, total: temas.length };
}

export interface Comparacion { tipo: "pedido" | "checkout"; id: string; difiere: string[] }
/** Toma pedidos y checkouts al azar y los compara campo por campo con lo guardado. */
export async function comparar(b: Base, cuantos = { pedidos: 20, checkouts: 10 }, ahora = Date.now()): Promise<Comparacion[]> {
  await exigirReal(b);
  await procesarAvisos(b);
  const filtro = `created_at:>='${new Date(ahora - 59 * DIA).toISOString()}'`;
  const alAzar = async (consulta: string, campo: string, n: number) => {
    const ids: string[] = [];
    for await (const p of paginas(consulta, campo, filtro)) { ids.push(...p.map((x) => x.id)); if (ids.length >= 2000) break; }
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    return ids.slice(0, n);
  };
  const r: Comparacion[] = [];
  for (const id of await alAzar(CONSULTAS.numerosPedidos, "orders", cuantos.pedidos)) {
    const real = (await shopify(CONSULTAS.unPedido, { id })).order, n = numeroDe(id);
    const [p] = await b.q("select p.*, x.correo, array(select seguimiento from despachos d where d.pedido = p.externo and not d.anulado and d.seguimiento is not null) as seguimientos from pedidos p left join personas x on x.id = p.persona_id where p.externo = $1", [n]);
    r.push({ tipo: "pedido", id: real.name, difiere: diferencias(real, p && { numero: p.numero, total: Number(p.total), pago: p.pago, cancelado: !!p.cancelado, correo: p.correo, productos: p.productos, seguimientos: p.seguimientos }, "pedido") });
  }
  for (const id of await alAzar(CONSULTAS.numerosCheckouts, "abandonedCheckouts", cuantos.checkouts)) {
    const n = numeroDe(id), real = (await shopify(CONSULTAS.unCheckout, { filtro: `id:${n}` })).abandonedCheckouts.nodes[0];
    if (!real) continue;
    const [c] = await b.q("select c.*, x.correo from carritos c left join personas x on x.id = c.persona_id where c.abandono = $1", [n]);
    r.push({ tipo: "checkout", id: n, difiere: diferencias(real, c && { total: Number(c.total), correo: c.correo, productos: c.productos }, "checkout") });
  }
  return r;
}

/** Todo lo necesario para partir: productos, avisos y los últimos días de pedidos y checkouts. */
export async function traerTienda(b: Base, dias: number, contar?: (texto: string) => void): Promise<{ nota: string }> {
  const productos = await traerCatalogo(b), avisos = web("PANEL_URL") ? await registrarAvisos() : undefined;
  const r = await importar(b, Date.now() - dias * DIA, contar);
  const nota = `${productos} productos, ${r.pedidos} pedidos y ${r.checkouts} checkouts de los últimos ${dias} días. ${avisos ? `${avisos.total} avisos activos.` : "Falta PANEL_URL para recibir los avisos."}`;
  await anotarPrueba(b, "traido", !!avisos, nota);
  return { nota };
}
export async function compararYAnotar(b: Base): Promise<{ ok: boolean; nota: string; malos: Comparacion[] }> {
  const r = await comparar(b), malos = r.filter((x) => x.difiere.length), n = (t: string) => r.filter((x) => x.tipo === t).length;
  const chica = n("pedido") < 20 || n("checkout") < 10 ? " La tienda tiene menos de 20 pedidos o 10 checkouts en este período." : "";
  const nota = `${r.length - malos.length} de ${r.length} idénticos (${n("pedido")} pedidos y ${n("checkout")} checkouts).${chica}${malos.length ? ` Distintos: ${malos.slice(0, 5).map((x) => `${x.id} (${x.difiere.join(", ")})`).join("; ")}.` : ""}`;
  const ok = r.length > 0 && !malos.length;
  await anotarPrueba(b, "comparado", ok, nota);
  return { ok, nota, malos };
}

// ---------- Lo que sí cambia algo ----------
const exigirCambios = async (b: Base) => { if (!abierta(await leerConexiones(b.q), "cambios")) throw new Error("Los cambios en Shopify están apagados."); };

/** Cancela y devuelve el dinero al mismo medio de pago. Antes vuelve a mirar el pedido: pudo despacharse recién. */
export async function cancelarPedido(b: Base, pedido: string, nota: string): Promise<{ hecho: boolean; nota: string }> {
  await exigirCambios(b);
  const id = `gid://shopify/Order/${pedido}`, o = (await shopify(CONSULTAS.antesDeCancelar, { id })).order;
  if (!o) return { hecho: false, nota: "Shopify no encuentra ese pedido." };
  if (o.cancelledAt) return { hecho: true, nota: "Ya estaba cancelado en Shopify." };
  if (o.displayFulfillmentStatus !== "UNFULFILLED" || o.fulfillments.length) return { hecho: false, nota: "Shopify dice que ya se despachó o se está preparando: no se canceló." };
  const r = (await shopify(CONSULTAS.cancelar, { id, nota: nota.slice(0, 250) }, true)).orderCancel;
  const [e] = r.orderCancelUserErrors;
  return e ? { hecho: false, nota: `Shopify no lo canceló: ${e.message}` } : { hecho: true, nota: "Cancelado en Shopify. El dinero vuelve al mismo medio de pago." };
}

/** Un código de un solo uso, para un producto y por 48 horas. */
export async function crearDescuento(b: Base, x: { codigo: string; producto: string; porcentaje: number; ahora: number }): Promise<void> {
  await exigirCambios(b);
  if (!(x.porcentaje > 0 && x.porcentaje <= 30)) throw new Error("Ese descuento no está permitido.");
  const { userErrors: [e] } = (await shopify(CONSULTAS.descuento, { d: {
    title: `Agente ${x.codigo}`, code: x.codigo, startsAt: new Date(x.ahora - 60_000).toISOString(), endsAt: new Date(x.ahora + 2 * DIA).toISOString(), usageLimit: 1, appliesOncePerCustomer: true, context: { all: "ALL" },
    combinesWith: { orderDiscounts: false, productDiscounts: false, shippingDiscounts: true },
    customerGets: { value: { percentage: x.porcentaje / 100 }, items: { products: { productsToAdd: [`gid://shopify/Product/${x.producto}`] } } },
  } }, true)).discountCodeBasicCreate;
  if (e && e.code !== "TAKEN") throw new Error(`Shopify no creó el descuento: ${e.message}`);
}
