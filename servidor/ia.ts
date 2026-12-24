// Conexión con OpenRouter. Solo usa proveedores que no guardan las conversaciones para entrenar.
import type { Cerebro } from "../lib/agente.ts";
import { cerebroSimulado } from "../lib/cerebro-simulado.ts";
import type { Conexiones } from "../lib/conexiones.ts";
import { cerebroIA, type LlamarIA, type MensajeIA } from "../lib/ia.ts";
import { ErrorServicio, pedir, sitio } from "./pedir.ts";
import { abierta } from "./puertas.ts";

const claves = () => ({ Authorization: `Bearer ${process.env.OPENROUTER_API_KEY}` });

export const llamarIA: LlamarIA = async (x) => {
  const r = await pedir("La IA", `${sitio("ia")}/chat/completions`, {
    claves: claves(), repetible: true, plazo: 30_000,
    cuerpo: { model: process.env.IA_MODELO, messages: x.messages, ...(x.tools && { tools: x.tools }), max_tokens: 3000, provider: { data_collection: "deny", require_parameters: true } },
  });
  // Con código 200 también puede venir un error a mitad de la respuesta.
  const c = r.choices?.[0], error = r.error ?? c?.error;
  if (error || !c?.message) throw new ErrorServicio(`La IA no terminó: ${String(error?.message ?? "respuesta vacía").slice(0, 200)}`, 200);
  if (c.finish_reason === "length") throw new ErrorServicio("La IA dejó la respuesta a medias.", 200);
  return c.message as MensajeIA;
};

export async function comprobarIA(): Promise<{ ok: boolean; nota: string }> {
  const { data } = await pedir("La IA", `${sitio("ia")}/key`, { claves: claves(), repetible: true });
  if (data?.limit === null || data?.limit === undefined) return { ok: false, nota: "La clave no tiene límite de gasto. Ponle uno en OpenRouter antes de encenderla." };
  const m = await llamarIA({ messages: [{ role: "user", content: "Responde solo: listo" }] });
  return { ok: !!m.content, nota: `Responde bien. Límite de gasto: US$${data.limit}${data.limit_remaining !== undefined ? `, quedan US$${Number(data.limit_remaining).toFixed(2)}` : ""}.` };
}

/** Con la tienda real, solo la IA de verdad habla con clientes. Sin ella, nadie finge: atiende una persona. */
export const cerebroPara = (c: Conexiones): Cerebro | null => (abierta(c, "ia") ? cerebroIA(llamarIA) : c.real || c.problema ? null : cerebroSimulado);
