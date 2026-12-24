// WhatsApp solo deja escribir primero con textos aprobados por Meta. Salen de los mismos planes que edita el dueño:
// así lo que se aprueba y lo que se envía nunca se separan. Si cambia un texto, cambia su nombre y hay que aprobarlo de nuevo.
import { PRODUCTOS } from "./datos.ts";
import { completar, datosDe, FLUJOS, flujo, pasosDe, rebajaDe, type Quien } from "./flujos.ts";
import type { Config, FlujoId, PasoPlan } from "./tipos.ts";

export interface Plantilla { nombre: string; flujo: FlujoId; paso: number; categoria: "MARKETING" | "UTILITY"; fuente: string; texto: string; datos: string[]; ejemplo: Record<string, string>; boton?: string; rebaja: boolean }

const huella = (t: string) => { let h = 2166136261; for (const c of t) h = Math.imul(h ^ c.codePointAt(0)!, 16777619); return (h >>> 0).toString(36); };
/** El nombre de la tienda va escrito en la plantilla; lo demás son datos que cambian en cada envío. */
function armar(id: FlujoId, paso: number, texto: string, rebaja: boolean, conf: Config): Plantilla {
  const f = flujo(id), fuente = texto.trim().replace("{tienda}", datosDe({ persona: "", productoId: "" }, conf).tienda!), datos = [...fuente.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  const muestra: Record<string, string> = { nombre: "Camila", producto: PRODUCTOS[0].nombre, vendedora: conf.vendedora, descuento: "10%", precio: "$8.990" };
  return {
    nombre: `seguimiento_${id}_${paso + 1}${rebaja ? "_rebaja" : ""}_${huella(`${fuente}|${f.boton?.texto ?? ""}`)}`, flujo: id, paso, rebaja, categoria: f.tipo === "venta" ? "MARKETING" : "UTILITY",
    fuente, texto: fuente.replace(/\{(\w+)\}/g, "{{$1}}"), datos, ejemplo: Object.fromEntries(datos.map((d) => [d, muestra[d]])), ...(f.boton && { boton: f.boton.texto }),
  };
}
const dePlan = (id: FlujoId, pasos: PasoPlan[], conf: Config) => pasos.flatMap((p, i) => [armar(id, i, p.texto, false, conf), ...(p.rebaja ? [armar(id, i, p.rebaja, true, conf)] : [])]);

/** Las que hoy hacen falta: los textos del dueño y, de respaldo, los de fábrica. */
export function plantillasDe(conf: Config, id?: FlujoId): Plantilla[] {
  const todas = (id ? [flujo(id)] : FLUJOS).flatMap((f) => [...dePlan(f.id, pasosDe(f.id, conf), conf), ...dePlan(f.id, f.pasos, conf)]);
  return todas.filter((p, i) => todas.findIndex((q) => q.nombre === p.nombre) === i);
}

/** Va donde iría el nombre cuando no se conoce: Meta no acepta datos vacíos. */
const sinNombre = (fuente: string) => (/gracias,? \{nombre\}/i.test(fuente) ? "de verdad" : "qué tal");

/**
 * Lo que se le va a escribir. Con `aprobadas` (WhatsApp real) usa solo textos que Meta ya aprobó:
 * primero el del dueño y, si todavía no está, el de fábrica. Null si no hay ninguno.
 */
export function redactar(c: Quien & { flujo: FlujoId; buscaPrecio?: boolean }, paso: number, conf: Config, aprobadas?: string[]): string | null {
  const suyos = pasosDe(c.flujo, conf), fabrica = flujo(c.flujo).pasos;
  for (const p of aprobadas ? [suyos[paso], fabrica[paso]] : [suyos[paso]]) {
    if (!p) continue;
    const d = rebajaDe(p, c, conf);
    for (const [texto, r] of [...(d ? [[p.rebaja!, d] as const] : []), [p.texto, 0] as const]) {
      if (aprobadas && !aprobadas.includes(armar(c.flujo, paso, texto, r > 0, conf).nombre)) continue;
      return completar(texto.trim(), datosDe(c, conf, r));
    }
  }
  return null;
}

/** Encuentra la plantilla de un mensaje ya escrito y saca sus datos. */
export function comoPlantilla(lista: Plantilla[], id: string, paso: number, texto: string): { plantilla: Plantilla; datos: Record<string, string> } | null {
  for (const p of lista) {
    if (p.flujo !== id || p.paso !== paso) continue;
    for (const con of p.datos.includes("nombre") ? [true, false] : [true]) {
      const fuente = con ? p.fuente : completar(p.fuente, {}), orden: string[] = [];
      const regla = fuente.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{(\w+)\}/g, (_, k) => { orden.push(k); return "(.+?)"; });
      const m = new RegExp(`^${regla}$`, "su").exec(texto);
      if (m) return { plantilla: p, datos: { ...Object.fromEntries(orden.map((k, i) => [k, m[i + 1]])), ...(!con && { nombre: sinNombre(p.fuente) }) } };
    }
  }
  return null;
}
