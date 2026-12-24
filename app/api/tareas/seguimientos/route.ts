// La llama una tarea programada cada 5 minutos (vercel.json). Sin el secreto correcto no hace nada.
import { createHash, timingSafeEqual } from "node:crypto";
import { base } from "../../../../servidor/base.ts";
import { alimentarSimulacion, limpiarAvisos, procesarAvisos } from "../../../../servidor/tienda.ts";
import { atenderPendientes, limpiarConversaciones } from "../../../../servidor/conversaciones.ts";
import { darVuelta } from "../../../../servidor/seguimientos.ts";

export const dynamic = "force-dynamic";
const h = (t: string) => createHash("sha256").update(t).digest();

export async function GET(r: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || !timingSafeEqual(h(r.headers.get("authorization") ?? ""), h(`Bearer ${secreto}`))) return new Response("No autorizado", { status: 401 });
  const b = await base(), ahora = Date.now();
  await alimentarSimulacion(b, ahora);
  const avisos = await procesarAvisos(b);
  await limpiarAvisos(b);
  await limpiarConversaciones(b, ahora);
  await atenderPendientes(b, ahora);
  return Response.json({ avisos, enviados: await darVuelta(b, ahora) });
}
