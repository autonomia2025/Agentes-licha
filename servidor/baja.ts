// Enlaces que van dentro de los mensajes: dejar de recibir correos de venta y seguir un envío. Van firmados: adivinando no se llega a los de otra persona.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { web } from "./pedir.ts";
import type { Base } from "./base.ts";
import { recibir } from "./tienda.ts";

const firma = (de: string, que = "baja") => createHmac("sha256", process.env.CRON_SECRET ?? "").update(`${que}:${de}`).digest("base64url").slice(0, 32);
export const enlaceBaja = (persona: string) => (web("PANEL_URL") && process.env.CRON_SECRET ? `${web("PANEL_URL")}/baja?p=${persona}&f=${firma(persona)}` : undefined);

const igual = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Lleva al seguimiento más reciente de ese envío: si el transportista cambia la dirección, el mensaje ya enviado sigue sirviendo. */
export const enlaceEnvio = (despacho: string) => (web("PANEL_URL") && process.env.CRON_SECRET && /^[\w-]{1,60}$/.test(despacho) ? `${web("PANEL_URL")}/envio/${despacho}.${firma(despacho, "envio")}` : undefined);
export async function destinoEnvio(b: Base, clave: string): Promise<string | null> {
  const [, despacho, f] = /^([\w-]{1,60})\.([\w-]{32})$/.exec(clave) ?? [];
  if (!process.env.CRON_SECRET || !despacho || !igual(firma(despacho, "envio"), f)) return null;
  const [d] = await b.q("select url from despachos where externo = $1", [despacho]);
  return d?.url && /^https:\/\//.test(d.url) ? d.url : null;
}

export async function darBaja(b: Base, persona: string, f: string, ahora: number): Promise<boolean> {
  if (!process.env.CRON_SECRET || !/^[0-9a-f-]{36}$/.test(persona)) return false;
  if (!igual(firma(persona), f)) return false;
  await recibir(b, { id: `baja-${randomUUID()}`, tema: "chat/baja", ocurrido: ahora, datos: { persona } });
  return true;
}
