// Aquí llegan los avisos de Shopify. Sin firma válida no se lee nada.
import { base } from "../../../servidor/base.ts";
import { anotarAviso, firmaValida, procesarAvisos } from "../../../servidor/tienda.ts";
import { TEMAS } from "../../../lib/tienda.ts";

export const dynamic = "force-dynamic";

export async function POST(r: Request) {
  const secreto = process.env.SHOPIFY_CLIENT_SECRET, tienda = process.env.SHOPIFY_TIENDA;
  const cuerpo = Buffer.from(await r.arrayBuffer());
  if (!secreto || !tienda || !firmaValida(cuerpo, r.headers.get("x-shopify-hmac-sha256"), secreto) || r.headers.get("x-shopify-shop-domain") !== tienda) return new Response("No autorizado", { status: 401 });
  const id = r.headers.get("x-shopify-webhook-id"), tema = r.headers.get("x-shopify-topic") ?? "";
  if (!id) return new Response("Falta el identificador", { status: 400 });
  if (!(TEMAS as readonly string[]).includes(tema)) return new Response(null, { status: 200 });
  let datos;
  try { datos = JSON.parse(cuerpo.toString("utf8")); } catch { return new Response("Contenido inválido", { status: 400 }); }
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) return new Response("Contenido inválido", { status: 400 });
  const b = await base();
  // Primero se guarda; si algo falla al aplicarlo, la tarea programada lo reintenta.
  if (await anotarAviso(b, { id, tema, ocurrido: Date.parse(r.headers.get("x-shopify-triggered-at") ?? "") || Date.now(), datos })) await procesarAvisos(b, id);
  return new Response(null, { status: 200 });
}
