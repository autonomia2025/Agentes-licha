// Prueba cada conexión con una lectura que no cambia ni envía nada.
import { PUERTAS, type Puerta } from "../lib/conexiones.ts";
import { comprobarCorreo, comprobarWhatsapp } from "./canales.ts";
import { comprobarIA } from "./ia.ts";
import { web } from "./pedir.ts";
import { comprobarCambios, comprobarShopify } from "./shopify.ts";

const comprobarChat = async () => {
  const u = web("TIENDA_URL") ?? "", p = web("PANEL_URL") ?? "";
  const vale = (x: string) => /^https:\/\/[^/]+$/.test(x);
  return vale(u) && vale(p) ? { ok: true, nota: `Listo para ${new URL(u).host}. Falta pegar en el tema de la tienda: <script src="${p}/chat.js" defer></script>` } : { ok: false, nota: "TIENDA_URL y PANEL_URL deben empezar con https:// y ser solo la dirección, sin nada después." };
};
const PRUEBAS: Record<Puerta, () => Promise<{ ok: boolean; nota: string }>> = { shopify: comprobarShopify, cambios: comprobarCambios, ia: comprobarIA, chat: comprobarChat, correo: comprobarCorreo, whatsapp: comprobarWhatsapp };

export async function comprobar(id: Puerta): Promise<{ ok: boolean; nota: string }> {
  const faltan = PUERTAS.find((p) => p.id === id)!.claves.filter((c) => !process.env[c]?.trim());
  if (faltan.length) return { ok: false, nota: `Falta: ${faltan.join(", ")}.` };
  try { return await PRUEBAS[id](); } catch (e) { return { ok: false, nota: e instanceof Error ? e.message : "No respondió." }; }
}
