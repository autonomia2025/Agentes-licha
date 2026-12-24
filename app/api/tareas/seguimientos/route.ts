// La llama una tarea programada cada 5 minutos (vercel.json). Sin el secreto correcto no hace nada.
import { createHash, timingSafeEqual } from "node:crypto";
import { base } from "../../../../servidor/base.ts";
import { entregaPara, entregarRespuestas } from "../../../../servidor/canales.ts";
import { cerebroPara } from "../../../../servidor/ia.ts";
import { abierta, leerConexiones } from "../../../../servidor/puertas.ts";
import { hacerGestion } from "../../../../servidor/gestiones.ts";
import { traerCatalogo, importar } from "../../../../servidor/shopify.ts";
import { alimentarSimulacion, limpiarAvisos, procesarAvisos } from "../../../../servidor/tienda.ts";
import { atenderPendientes, limpiarConversaciones } from "../../../../servidor/conversaciones.ts";
import { ponerPlantillas } from "../../../../servidor/plantillas.ts";
import { darVuelta } from "../../../../servidor/seguimientos.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
const h = (t: string) => createHash("sha256").update(t).digest();

export async function GET(r: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || !timingSafeEqual(h(r.headers.get("authorization") ?? ""), h(`Bearer ${secreto}`))) return new Response("No autorizado", { status: 401 });
  const b = await base(), ahora = Date.now();
  await alimentarSimulacion(b, ahora);
  const avisos = await procesarAvisos(b);
  await limpiarAvisos(b);
  await limpiarConversaciones(b, ahora);
  const c = await leerConexiones(b.q);
  const fallas: string[] = [];
  // Si un servicio falla, lo demás sigue.
  const intentar = async (que: string, f: () => Promise<unknown>) => { try { await f(); } catch (e) { fallas.push(que); console.error(`${que}:`, e instanceof Error ? e.message : e); } };
  await intentar("Conversaciones pendientes", () => atenderPendientes(b, ahora, cerebroPara(c)));
  // Una respuesta que quedó a la mitad pudo haber salido: la revisa una persona.
  await b.q(`with d as (update dichos set salida = 'fallido', extra = extra || '{"nota":"No se sabe si alcanzó a salir."}' where salida = 'enviando' and cuando < $1 returning conversacion_id)
    update conversaciones set estado = 'persona', motivo = 'No se sabe si salió la respuesta', version = version + 1 where id in (select conversacion_id from d)`, [new Date(ahora - 600_000)]);
  await intentar("Respuestas pendientes", () => entregarRespuestas(b, ahora));
  await b.q("update solicitudes set gestion = 'a_mano', nota = 'No se sabe si alcanzó a hacerse. Revísalo en Shopify.' where gestion = 'haciendo' and resuelta < $1", [new Date(ahora - 600_000)]);
  for (const { id } of c.real ? await b.q("select id from solicitudes where gestion = 'pendiente'") : []) await intentar("Gestiones", () => hacerGestion(b, id, ahora));
  // Cada hora vuelve a leer lo último: corrige precios, stock y cualquier aviso que se haya perdido.
  if (c.real && new Date(ahora).getUTCMinutes() < 5) {
    await intentar("Catálogo", () => traerCatalogo(b));
    await intentar("Puesta al día con Shopify", () => importar(b, ahora - 3 * 3_600_000));
  }
  if (abierta(c, "whatsapp") && (!c.plantillas || new Date(ahora).getUTCMinutes() < 5)) await intentar("Mensajes de WhatsApp por aprobar", () => ponerPlantillas(b, ahora));
  return Response.json({ avisos, enviados: await darVuelta(b, ahora, await entregaPara(b)), fallas });
}
