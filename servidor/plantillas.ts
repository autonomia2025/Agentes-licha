// Manda a aprobar los mensajes de WhatsApp y anota en qué va cada uno. Crear una plantilla no le escribe a nadie.
import { plantillasDe, type Plantilla } from "../lib/plantillas.ts";
import { flujo } from "../lib/seguimientos.ts";
import { CONFIG_INICIAL } from "../lib/datos.ts";
import type { Base, Consulta } from "./base.ts";
import { ErrorServicio, pedir, sitio, web } from "./pedir.ts";
import { abierta, leerConexiones } from "./puertas.ts";
import { leerAjustes } from "./seguimientos.ts";

export type EstadoPlantilla = "aprobada" | "revision" | "rechazada";
const claves = () => ({ "X-API-Key": process.env.KAPSO_API_KEY! });
const deMeta = (s: unknown): EstadoPlantilla => (s === "APPROVED" ? "aprobada" : s === "PENDING" ? "revision" : "rechazada");

/** Lo que guardamos la última vez que se miró: nombre → estado. */
export async function leerPlantillas(q: Consulta): Promise<Record<string, EstadoPlantilla> | undefined> {
  return (await q("select comprobado->'plantillas'->'estados' as e from ajustes"))[0]?.e ?? undefined;
}

export function cuerpoPlantilla(p: Plantilla): Record<string, unknown> {
  const a = flujo(p.flujo).boton?.a, base = a === "envio" ? web("PANEL_URL") && `${web("PANEL_URL")}/envio` : web("TIENDA_URL");
  if (p.boton && !base) throw new ErrorServicio(`Falta ${a === "envio" ? "PANEL_URL" : "TIENDA_URL"} para los botones de WhatsApp.`, 0);
  return {
    name: p.nombre, language: "es_CL", category: p.categoria, parameter_format: "NAMED", components: [
      { type: "BODY", text: p.texto, ...(p.datos.length && { example: { body_text_named_params: p.datos.map((d) => ({ param_name: d, example: p.ejemplo[d] })) } }) },
      ...(p.boton ? [{ type: "BUTTONS", buttons: [{ type: "URL", text: p.boton, url: `${base}/{{1}}`, example: [`${base}/ejemplo`] }] }] : []),
    ],
  };
}

/** Mira qué aprobó Meta y manda las que falten. Repetirlo no duplica nada. */
export async function ponerPlantillas(b: Base, ahora: number): Promise<{ estados: Record<string, EstadoPlantilla>; mandadas: number; fallas: string[] }> {
  if (!abierta(await leerConexiones(b.q), "whatsapp")) throw new Error("WhatsApp está apagado.");
  const cuenta = (await pedir("WhatsApp", `${sitio("numeros")}/${process.env.KAPSO_PHONE_NUMBER_ID}`, { claves: claves(), repetible: true })).data?.business_account_id;
  if (!cuenta) throw new ErrorServicio("WhatsApp no informó la cuenta de negocio de ese número.", 0);
  const url = `${sitio("kapso")}/${encodeURIComponent(cuenta)}/message_templates`, hay = new Map<string, EstadoPlantilla>();
  for (let sigue = "", n = 0; n < 20; n++) {
    const r = await pedir("WhatsApp", `${url}?language=es_CL&limit=100${sigue}`, { claves: claves(), repetible: true });
    for (const t of r.data ?? []) if (String(t.name).startsWith("seguimiento_")) hay.set(t.name, deMeta(t.status));
    const c = r.paging?.cursors?.after;
    if (!c || (r.data ?? []).length < 100) break;
    sigue = `&after=${encodeURIComponent(c)}`;
  }
  const quiere = plantillasDe((await leerAjustes(b.q)).config), estados: Record<string, EstadoPlantilla> = {}, fallas: string[] = [];
  let mandadas = 0;
  for (const p of quiere) {
    let e = hay.get(p.nombre);
    if (!e) try { e = deMeta((await pedir("WhatsApp", url, { claves: claves(), cuerpo: cuerpoPlantilla(p) })).status ?? "PENDING"); mandadas++; } catch (x) { fallas.push(`${p.nombre}: ${x instanceof Error ? x.message : "no se pudo"}`); continue; }
    estados[p.nombre] = e;
  }
  await b.q("insert into ajustes (config, comprobado) values ($1, $2) on conflict (id) do update set comprobado = ajustes.comprobado || excluded.comprobado", [JSON.stringify(CONFIG_INICIAL), JSON.stringify({ plantillas: { estados, cuando: ahora } })]);
  return { estados, mandadas, fallas };
}
