// Enlace para dejar de recibir correos de venta. Va firmado: nadie puede dar de baja a otra persona adivinando.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { web } from "./pedir.ts";
import type { Base } from "./base.ts";
import { recibir } from "./tienda.ts";

const firma = (persona: string) => createHmac("sha256", process.env.CRON_SECRET ?? "").update(`baja:${persona}`).digest("base64url").slice(0, 32);
export const enlaceBaja = (persona: string) => (web("PANEL_URL") && process.env.CRON_SECRET ? `${web("PANEL_URL")}/baja?p=${persona}&f=${firma(persona)}` : undefined);

export async function darBaja(b: Base, persona: string, f: string, ahora: number): Promise<boolean> {
  if (!process.env.CRON_SECRET || !/^[0-9a-f-]{36}$/.test(persona)) return false;
  const debe = Buffer.from(firma(persona)), trae = Buffer.from(f);
  if (debe.length !== trae.length || !timingSafeEqual(debe, trae)) return false;
  await recibir(b, { id: `baja-${randomUUID()}`, tema: "chat/baja", ocurrido: ahora, datos: { persona } });
  return true;
}
