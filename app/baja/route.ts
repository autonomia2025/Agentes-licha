// Página del enlace "No recibir más correos de venta". Abrirla no hace nada: algunos programas de correo la abren solos.
import { TIENDA } from "../../lib/datos.ts";
import { base } from "../../servidor/base.ts";
import { darBaja } from "../../servidor/baja.ts";

export const dynamic = "force-dynamic";
const limpio = (t: string) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const pagina = (titulo: string, cuerpo: string, status = 200) => new Response(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="robots" content="noindex"><title>${limpio(TIENDA)}</title>
<style>:root{color-scheme:light dark}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;box-sizing:border-box;font:17px/1.5 system-ui,sans-serif;background:linear-gradient(160deg,light-dark(#d9ecf4,#0c1a22),light-dark(#f4efe6,#14232c))}
main{max-width:420px;padding:32px;border-radius:28px;background:light-dark(rgb(255 255 255/.72),rgb(255 255 255/.08));box-shadow:inset 0 0 0 1px light-dark(#fff,rgb(255 255 255/.16)),0 18px 50px -18px rgb(0 0 0/.3)}h1{font-size:26px;line-height:1.15;margin:0 0 10px}p{margin:0 0 18px}button{font:600 16px system-ui;min-height:48px;padding:0 24px;border:0;border-radius:24px;background:light-dark(#173f54,#a9dcf2);color:light-dark(#fff,#0c1a22);cursor:pointer}</style>
<main><h1>${titulo}</h1>${cuerpo}</main></html>`, { status, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });

export async function GET() {
  await base();
  return pagina("¿No quieres más correos de venta?", `<p>Seguirás recibiendo solo los avisos de tus pedidos.</p><form method="post"><button>No recibir más</button></form>`);
}
export async function POST(r: Request) {
  const u = new URL(r.url).searchParams;
  return (await darBaja(await base(), u.get("p") ?? "", u.get("f") ?? "", Date.now())) ? pagina("Listo", "<p>No te enviaremos más correos de venta.</p>") : pagina("Ese enlace no sirve", "<p>Responde el correo y te damos de baja a mano.</p>", 400);
}
