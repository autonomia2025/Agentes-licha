// Aquí llegan los mensajes de WhatsApp, por Kapso. Sin firma válida no se lee nada.
import { after } from "next/server";
import { base } from "../../../servidor/base.ts";
import { firmaKapso, leerWhatsapp, recibirMensaje, recibirPreferencia, type Despues } from "../../../servidor/entrada.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(r: Request) {
  const cuerpo = Buffer.from(await r.arrayBuffer());
  if (!firmaKapso(cuerpo, r.headers.get("x-webhook-signature"))) return new Response("No autorizado", { status: 401 });
  let datos: unknown;
  try { datos = JSON.parse(cuerpo.toString("utf8")); } catch { return new Response("Contenido inválido", { status: 400 }); }
  const aviso = r.headers.get("x-webhook-event");
  if (aviso === "whatsapp.contact.marketing_preference_changed") await recibirPreferencia(await base(), datos as Record<string, unknown>, Date.now());
  const mensajes = aviso === "whatsapp.message.received" ? leerWhatsapp(datos) : [];
  // Kapso espera 10 segundos: se guarda, se le contesta altiro y el agente piensa después.
  if (mensajes.length) {
    const b = await base(), faltan: Despues[] = [];
    for (const m of mensajes) faltan.push(await recibirMensaje(b, m, Date.now()));
    after(async () => { for (const f of faltan) await f?.(); });
  }
  return new Response(null, { status: 200 });
}
