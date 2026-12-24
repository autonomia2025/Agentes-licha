// Lo usa public/chat.js desde la página de la tienda.
import { base } from "../../../servidor/base.ts";
import { escribirChat, leerChat, origenPermitido, presentar } from "../../../servidor/chat.ts";
import { origen } from "../../../servidor/sesion.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const responder = (r: Request, cuerpo: unknown, status = 200) => {
  const o = origenPermitido(r.headers.get("origin"));
  return Response.json(cuerpo, { status, headers: { "Cache-Control": "no-store", Vary: "Origin", ...(o && { "Access-Control-Allow-Origin": o }) } });
};
export function OPTIONS(r: Request) {
  const o = origenPermitido(r.headers.get("origin"));
  return new Response(null, { status: 204, headers: { Vary: "Origin", ...(o && { "Access-Control-Allow-Origin": o, "Access-Control-Allow-Methods": "GET, POST", "Access-Control-Allow-Headers": "content-type", "Access-Control-Max-Age": "86400" }) } });
}
export async function GET(r: Request) {
  const id = new URL(r.url).searchParams.get("id"), b = await base();
  if (!id) return responder(r, await presentar(b));
  const c = await leerChat(b, id);
  return c ? responder(r, c) : responder(r, { error: "Esa conversación ya no existe." }, 404);
}
export async function POST(r: Request) {
  if (!origenPermitido(r.headers.get("origin"))) return responder(r, { error: "No autorizado" }, 403);
  const t = await r.text();
  let x: { id?: unknown; texto?: unknown };
  try { x = t.length < 8000 ? JSON.parse(t) : null; } catch { x = null as never; }
  if (!x || typeof x !== "object") return responder(r, { error: "Contenido inválido" }, 400);
  const b = await base(), h = await escribirChat(b, { id: x.id, texto: x.texto, lugar: await origen() }, Date.now());
  return "error" in h ? responder(r, { error: h.error }, h.estado) : responder(r, { id: h.id, ...(await leerChat(b, h.id)) });
}
