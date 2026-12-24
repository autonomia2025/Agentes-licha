// Cómo se ve y qué dice un correo. Simple a propósito: parece escrito por una persona y se lee en cualquier programa.
import { FICHA, TIENDA } from "./datos.ts";
import type { FlujoId } from "./seguimientos.ts";

const ASUNTO: Record<FlujoId, string> = {
  pago: "Tu pedido quedó guardado", checkout: "Te faltó poquito", carrito: "Quedó algo en tu carrito", confirmacion: "Recibimos tu pedido", viaje: "Novedades de tu pedido", entrega: "No pudimos entregarte tu pedido",
  uso: "Cómo te llegó?", resena: "Cómo te ha ido?", recompra: "Se te puede estar acabando", stock: "Volvió lo que buscabas", dormido: "Tanto tiempo!",
};
export const asuntoDe = (f: FlujoId) => ASUNTO[f];

const limpio = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export function armarCorreo(x: { texto: string; boton?: { texto: string; url: string }; baja?: string; porque?: string; firma?: string }): { text: string; html: string } {
  const color = FICHA.colores?.boton?.[0] ?? "#1d5c78", letra = FICHA.colores?.["sobre-boton"]?.[0] ?? "#ffffff";
  const parrafos = x.texto.split(/\n+/).filter(Boolean);
  const pie = x.porque ? x.porque : x.baja ? "Recibes este correo porque aceptaste que te escribiéramos." : "Te escribimos por tu conversación o tu pedido.";
  return {
    text: [x.texto, x.boton && `${x.boton.texto}: ${x.boton.url}`, x.firma && `${x.firma}\n${TIENDA}`, `--\n${TIENDA}\n${pie}`, x.baja && `No recibir más correos de venta: ${x.baja}`].filter(Boolean).join("\n\n"),
    html: `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"></head><body style="margin:0;padding:24px 16px;font:16px/1.55 -apple-system,'Segoe UI',Roboto,Arial,sans-serif"><div style="max-width:560px;margin:auto">${
      parrafos.map((p) => `<p style="margin:0 0 16px">${limpio(p)}</p>`).join("")}${
      x.boton ? `<p style="margin:24px 0"><a href="${limpio(x.boton.url)}" style="display:inline-block;padding:13px 24px;border-radius:24px;background:${color};color:${letra};text-decoration:none;font-weight:600">${limpio(x.boton.texto)}</a></p>` : ""}${x.firma ? `<p style="margin:0 0 16px">${limpio(x.firma)}<br>${limpio(TIENDA)}</p>` : ""
    }<p style="margin:32px 0 0;font-size:13px;opacity:.75">${limpio(TIENDA)}<br>${pie}${x.baja ? `<br><a href="${limpio(x.baja)}" style="color:inherit">No recibir más correos de venta</a>` : ""}</p></div></body></html>`,
  };
}

/** Deja solo lo que la persona escribió, sin la conversación citada debajo. */
export function sinCitas(t: string): string {
  const l = t.replace(/\r/g, "").split("\n");
  const i = l.findIndex((x, n) => /^\s*>/.test(x) || /^-{2,}\s*(mensaje original|original message|forwarded)/i.test(x) || /^_{10,}$/.test(x) || /^(de|from):\s.+@/i.test(x)
    || /^\s*(el|on)\s.{6,200}(escribi[óo]|wrote):?\s*$/i.test(x) || (/^\s*(el|on)\s.{6,}/i.test(x) && /(escribi[óo]|wrote):\s*$/i.test(l[n + 1] ?? "")));
  return (i > 0 ? l.slice(0, i) : l).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
/** Respuestas automáticas: contestarlas arma un ida y vuelta sin fin. */
export const esAutomatico = (de: string, asunto: string, cabeceras: Record<string, string>) => {
  const h = Object.fromEntries(Object.entries(cabeceras).map(([k, v]) => [k.toLowerCase(), String(v).toLowerCase()]));
  return /mailer-daemon|postmaster|no-?reply|no-?responder/i.test(de) || (!!h["auto-submitted"] && h["auto-submitted"] !== "no") || /bulk|list|junk/.test(h.precedence ?? "") || !!h["x-autoreply"] || !!h["list-id"]
    || /^(respuesta autom[áa]tica|automatic reply|out of office|fuera de (la )?oficina)/i.test(asunto);
};
