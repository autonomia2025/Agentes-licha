// Aquí llegan los correos de clientes y los avisos de rebote. Sin firma válida no se lee nada.
import { after } from "next/server";
import { base } from "../../../servidor/base.ts";
import { firmaCorreo, recibirAvisoCorreo } from "../../../servidor/entrada.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(r: Request) {
  const cuerpo = await r.text();
  if (!firmaCorreo(cuerpo, r.headers, Date.now())) return new Response("No autorizado", { status: 401 });
  let datos: { type?: string; data?: Record<string, unknown> };
  try { datos = JSON.parse(cuerpo); } catch { return new Response("Contenido inválido", { status: 400 }); }
  // Si algo falla aquí, se responde con error y el servicio de correo lo vuelve a mandar.
  const falta = await recibirAvisoCorreo(await base(), datos, Date.now());
  if (falta) after(falta);
  return new Response(null, { status: 200 });
}
