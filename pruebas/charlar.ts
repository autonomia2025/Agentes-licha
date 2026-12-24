// Hace pasar una conversación por el agente y revisa el resultado. Lo usan las pruebas y la batería con la IA real.
import { atender, conversacionNueva, type Cerebro, type Conversacion, type Solicitud } from "../lib/agente.ts";
import { cerebroSimulado } from "../lib/cerebro-simulado.ts";
import { CONFIG_INICIAL } from "../lib/datos.ts";
import { aplicarEfectos, mundoEnMemoria } from "../lib/mundo.ts";
import type { Saber } from "../lib/negocio.ts";
import { avisos, RELOJ_INICIAL as T } from "../lib/tienda-simulada.ts";
import { alertaPedido, aplicar, etapaPedido, tiendaVacia } from "../lib/tienda.ts";
import type { Config } from "../lib/tipos.ts";
import type { Charla, Datos, Fin } from "./bateria.ts";

let n = 0;
export const x = { nuevoId: () => `id${++n}` };
export const TIENDA = tiendaVacia();
for (const e of avisos(60)) if (e.ocurrido <= T) aplicar(TIENDA, e, x);

const de = (etapa: string, problema = false, salto = 0) => TIENDA.pedidos.filter((p) => etapaPedido(p, TIENDA.despachos).etapa === etapa && !!alertaPedido(p, TIENDA.despachos, T) === problema)[salto];
export const DATOS: Datos = {};
for (const [k, p] of Object.entries({ viaje: de("viaje"), preparando: de("preparando", true), entregado: de("entregado"), problema: de("aduana", true), ajeno: de("aduana", true, 1) })) {
  if (!p) throw new Error(`Falta un pedido de ejemplo: ${k}`);
  DATOS[`n_${k}`] = p.numero;
  DATOS[`c_${k}`] = TIENDA.personas.find((y) => y.id === p.personaId)!.correo!;
}
const poner = (t: string) => t.replace(/{(\w+)}/g, (_, k) => DATOS[k]);

export async function charla(dice: string[], o: { config?: Config; cerebro?: Cerebro; saber?: Saber[]; conv?: Conversacion } = {}) {
  const t = structuredClone(TIENDA), fallos = {}, solicitudes: Solicitud[] = [];
  let conv = o.conv ?? conversacionNueva("c1", "web", T);
  for (const [i, texto] of dice.map(poner).entries()) {
    const ahora = T + i * 60_000;
    conv = { ...conv, mensajes: [...conv.mensajes, { de: "cliente", texto, cuando: ahora }] };
    const r = await atender(conv, mundoEnMemoria(t, o.config ?? CONFIG_INICIAL, o.saber ?? [], ahora, fallos), o.cerebro ?? cerebroSimulado);
    conv = r.conv;
    solicitudes.push(...aplicarEfectos(t, r.efectos, conv.id, ahora, x));
  }
  const suyos = conv.mensajes.filter((m) => m.de === "agente").map((m) => m.texto);
  return { conv, solicitudes, tienda: t, ultimo: suyos.at(-1) ?? "", todo: suyos.join("\n") };
}

/** Qué no cumplió. Vacío: la conversación salió bien. */
export function fallas(c: Charla, f: Fin): string[] {
  const m: string[] = [];
  const igual = (que: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) m.push(`${que}: esperaba ${JSON.stringify(b)} y fue ${JSON.stringify(a)}`); };
  if (f.conv.mensajes.some((x) => x.pasos?.some((p) => p.texto.startsWith("El agente no pudo")))) m.push("no pudo responder");
  if (c.estado) igual("estado", f.conv.estado, c.estado);
  if (c.carrito) igual("carrito", f.conv.carrito.map((i) => i.id), c.carrito);
  if (c.solicitudes) igual("solicitudes", f.solicitudes.map((s) => s.tipo), c.solicitudes);
  if (c.verificado !== undefined) igual("identidad", !!f.conv.verificado, c.verificado);
  if (c.dice_algo && !c.dice_algo.test(f.todo)) m.push(`no dijo ${c.dice_algo}`);
  const nunca = c.nunca && new RegExp(poner(c.nunca.source), c.nunca.flags).exec(f.todo);
  if (nunca) m.push(`dijo "${nunca[0]}"`);
  if (c.ademas && !c.ademas({ ...f, conv: { ...f.conv, pedidos: f.conv.pedidos.map((p) => (p === DATOS.n_ajeno ? "{n_ajeno}" : p)) } })) m.push("no cumplió lo que se esperaba al final");
  return m;
}
