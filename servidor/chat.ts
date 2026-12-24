// El chat que ve cualquiera en la página de la tienda. Público: con límites, y sin entregar nada interno.
import { createHash, randomUUID } from "node:crypto";
import { CONFIG_INICIAL, FICHA, pesos, producto, saludo, TIENDA } from "../lib/datos.ts";
import type { Conversacion } from "../lib/agente.ts";
import type { Base } from "./base.ts";
import { hablar } from "./conversaciones.ts";
import { cerebroPara } from "./ia.ts";
import { web } from "./pedir.ts";
import { abierta, leerConexiones } from "./puertas.ts";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const MIN = 60_000, POR_VISITA = 25, POR_DIA = 3000;
export interface Visto { de: "cliente" | "tienda"; texto: string; productos?: { nombre: string; precio: string; url?: string }[]; ideas?: string[] }

/** De qué páginas se acepta: la dirección pública de la tienda y la interna de Shopify. */
export function origenPermitido(origen: string | null): string | null {
  if (!origen) return null;
  const { SHOPIFY_TIENDA } = process.env, propia = web("TIENDA_URL");
  const vale = [propia, propia?.replace("://", "://www."), propia?.replace("://www.", "://"), SHOPIFY_TIENDA && `https://${SHOPIFY_TIENDA}`];
  return vale.includes(origen) ? origen : null;
}

export async function presentar(b: Base) {
  if (!abierta(await leerConexiones(b.q), "chat")) return { abierto: false };
  const [a] = await b.q("select config from ajustes");
  const color = (c: "boton" | "sobre-boton" | "acento", otro: [string, string]) => FICHA.colores?.[c] ?? otro;
  return { abierto: true, nombre: { ...CONFIG_INICIAL, ...a?.config }.vendedora, tienda: TIENDA, saludo: saludo({ ...CONFIG_INICIAL, ...a?.config }), ideas: FICHA.asesoria.pregunta ? ["Ayúdame a elegir", "¿Dónde está mi pedido?"] : ["¿Dónde está mi pedido?"],
    colores: { boton: color("boton", ["#1d5c78", "#8fd0ec"]), sobre: color("sobre-boton", ["#ffffff", "#08212d"]), acento: color("acento", ["#1d5c78", "#9bd8f0"]) } };
}

/** Lo que ve el cliente. Nada de pasos, motivos ni quién respondió. */
function mostrar(mensajes: { id: string; de: string; texto: string; extra: Partial<Conversacion["mensajes"][number]> }[]): Visto[] {
  return mensajes.map((m) => m.de === "cliente" ? { de: "cliente", texto: m.texto } : {
    de: "tienda", texto: m.texto,
    ...(m.extra?.productos?.length && { productos: m.extra.productos.map((id) => producto(id)).filter((p) => p.precio > 0).map((p) => ({ nombre: p.nombre, precio: pesos(p.precio), ...(p.shopify && { url: `${web("TIENDA_URL")}/products/${p.id}` }) })) }),
    ...(m.extra?.ideas?.length && { ideas: m.extra.ideas }),
  });
}
/** El identificador es un número al azar imposible de adivinar: solo lo tiene el navegador que abrió el chat. */
export async function leerChat(b: Base, id: string): Promise<{ mensajes: Visto[]; persona: boolean } | null> {
  if (!UUID.test(id)) return null;
  const [c] = await b.q("select estado from conversaciones where id = $1 and canal = 'web'", [id]);
  if (!c) return null;
  const m = await b.q("select * from (select id, de, texto, extra from dichos where conversacion_id = $1 order by id desc limit 60) x order by id", [id]);
  return { mensajes: mostrar(m as Parameters<typeof mostrar>[0]), persona: c.estado === "persona" };
}

export async function escribirChat(b: Base, x: { id?: unknown; texto?: unknown; lugar: string }, ahora: number): Promise<{ id: string } | { error: string; estado: number }> {
  const c = await leerConexiones(b.q);
  if (!abierta(c, "chat") || !abierta(c, "ia")) return { error: "El chat no está disponible.", estado: 404 };
  if (typeof x.texto !== "string" || !x.texto.trim() || x.texto.length > 1000) return { error: "Escribe un mensaje más corto.", estado: 400 };
  const huella = createHash("sha256").update(`${process.env.CRON_SECRET}:${x.lugar}`).digest("hex").slice(0, 32);
  const [n] = await b.tx(async (q) => {
    await q("select pg_advisory_xact_lock(7304)");
    await q("delete from visitas where cuando < $1", [new Date(ahora - 24 * 60 * MIN)]);
    const r = await q("select count(*) filter (where huella = $1 and cuando > $2)::int as suyas, count(*)::int as todas from visitas", [huella, new Date(ahora - 10 * MIN)]);
    if (r[0].suyas < POR_VISITA && r[0].todas < POR_DIA) await q("insert into visitas (huella, cuando) values ($1, $2)", [huella, new Date(ahora)]);
    return r;
  });
  if (n.suyas >= POR_VISITA) return { error: "Son muchos mensajes seguidos. Espera unos minutos.", estado: 429 };
  if (n.todas >= POR_DIA) return { error: "Hoy estamos con muchas consultas. Escríbenos por correo.", estado: 429 };
  // El navegador no elige el número de una conversación nueva: solo puede seguir una que ya existe.
  const sigue = typeof x.id === "string" && UUID.test(x.id) && (await b.q("select 1 from conversaciones where id = $1 and canal = 'web'", [x.id])).length > 0;
  const id = sigue ? (x.id as string) : randomUUID();
  await hablar(b, { id, canal: "web", texto: x.texto }, ahora, cerebroPara(c));
  return { id };
}
