// Hace vivir la tienda simulada dentro del navegador, para la demostración sin servidor.
import { atender, conversacionNueva, escribirPersona, type Conversacion, type Efecto, type Solicitud } from "./agente.ts";
import { cerebroSimulado } from "./cerebro-simulado.ts";
import { mensajeriaSimulada, type Envio } from "./conexiones.ts";
import { guiones, type Guion } from "./conversaciones-simuladas.ts";
import { avisarCarrito } from "./herramientas.ts";
import { aplicarEfectos, mundoEnMemoria } from "./mundo.ts";
import type { Saber } from "./negocio.ts";
import { resolver } from "./resolver.ts";
import { procesar, SIEMPRE, type FlujoId } from "./seguimientos.ts";
import { avisos, RELOJ_INICIAL, TAMANO } from "./tienda-simulada.ts";
import { aplicar, fichaPedido, tiendaVacia, type Tienda } from "./tienda.ts";
import type { Config } from "./tipos.ts";

export interface Demo { tienda: Tienda; reloj: number; envios: Envio[]; tomadas: Record<string, string>; serie: number; chats: Conversacion[]; solicitudes: Solicitud[]; saber: Saber[]; fallos: Record<string, number> }
const HORA = 3_600_000;
let lista: ReturnType<typeof avisos> | undefined;

/** Avanza el reloj: llegan avisos de la tienda y el agente decide, en el mismo orden en que pasaría de verdad. */
export function avanzar(d: Demo, hasta: number, conf: Config, apagados: FlujoId[], paso = HORA / 4): Demo {
  lista ??= avisos(TAMANO);
  const tienda = structuredClone(d.tienda), m = mensajeriaSimulada(d.envios);
  let serie = d.serie, desde = d.reloj;
  const nuevoId = () => `d${++serie}`;
  let i = lista.findIndex((e) => e.ocurrido > desde);
  if (i < 0) i = lista.length;
  for (let t = Math.min(desde + paso, hasta); ; t = Math.min(t + paso, hasta)) {
    for (; i < lista.length && lista[i].ocurrido <= t; i++) aplicar(tienda, lista[i], { nuevoId });
    tienda.casos = procesar(tienda.casos, t, conf, m, apagados);
    if (t >= hasta) break;
  }
  return { ...d, tienda, reloj: hasta, envios: m.enviados, serie };
}

/** Parte con cinco semanas de historia ya vividas. */
export const iniciar = (conf: Config): Demo =>
  avanzar(avanzar({ tienda: tiendaVacia(), reloj: RELOJ_INICIAL - 40 * 24 * HORA, envios: [], tomadas: {}, serie: 0, chats: [], solicitudes: [], saber: [], fallos: {} }, RELOJ_INICIAL - HORA, conf, [], 3 * HORA), RELOJ_INICIAL, conf, []);

// ---------- Conversaciones ----------
const poner = (d: Demo, c: Conversacion): Demo => ({ ...d, chats: [c, ...d.chats.filter((x) => x.id !== c.id)].sort((a, b) => b.actualizada - a.actualizada) });

/** Anota lo que escribió el cliente. */
export function decir(d: Demo, id: string, texto: string, x: Partial<Conversacion> = {}, cuando = d.reloj): Demo {
  const c = d.chats.find((y) => y.id === id) ?? conversacionNueva(id, "web", cuando, x);
  return poner(d, { ...c, ...(c.estado === "cerrada" && { estado: "agente" as const }), actualizada: cuando, mensajes: [...c.mensajes, { de: "cliente", texto, cuando }] });
}

function aplicarA(d: Demo, c: Conversacion, efectos: Efecto[], cuando: number): Demo {
  const tienda = efectos.length ? structuredClone(d.tienda) : d.tienda;
  let serie = d.serie;
  const nuevas = aplicarEfectos(tienda, efectos, c.id, cuando, { nuevoId: () => `d${++serie}` });
  const fono = c.contacto.telefono?.slice(-9);
  const suya = c.personaId ?? tienda.personas.find((p) => (c.contacto.correo ? p.correo === c.contacto.correo : !!fono && p.telefono?.endsWith(fono)))?.id;
  return poner({ ...d, tienda, serie, solicitudes: [...nuevas, ...d.solicitudes] }, { ...c, personaId: suya });
}

/** El agente piensa su respuesta. Devuelve cómo aplicarla, porque mientras tanto pudieron pasar otras cosas. */
export async function pensar(d: Demo, id: string, conf: Config, cuando = d.reloj): Promise<(ahora: Demo) => Demo> {
  const antes = d.chats.find((c) => c.id === id)!, fallos = { ...d.fallos };
  const r = await atender(antes, mundoEnMemoria(d.tienda, conf, d.saber, cuando, fallos), cerebroSimulado);
  return (e) => (e.chats.find((c) => c.id === id) !== antes ? e : aplicarA({ ...e, fallos }, r.conv, r.efectos, cuando));
}

/** Las conversaciones de muestra, respondidas por el agente. */
export async function sembrar(d: Demo, conf: Config): Promise<Demo> {
  for (const [i, g] of guiones(d.reloj).entries()) {
    if (g.carrito) { d = await contesta(d, `muestra-${i}`, g, conf); continue; }
    const p = g.correo ? d.tienda.personas.find((x) => x.correo === g.correo) : undefined;
    for (const [k, texto] of g.dice.entries()) {
      const cuando = d.reloj - (g.hace - k) * 60_000;
      d = decir(d, `muestra-${i}`, texto, { canal: g.canal, ...(p && { personaId: p.id, verificado: p.id, nombre: p.nombre }) }, cuando);
      d = (await pensar(d, `muestra-${i}`, conf, cuando))(d);
    }
  }
  return d;
}

/** Alguien responde el WhatsApp que le llegó por su carrito: el agente retoma desde ahí. */
async function contesta(d: Demo, id: string, g: Guion, conf: Config): Promise<Demo> {
  const x = d.tienda.casos.filter((c) => SIEMPRE.includes(c.flujo) && c.flujo !== "pago" && !c.compro && !c.cerrado && !c.baja && !c.reclamo && !d.chats.some((y) => y.personaId === c.personaId))
    .map((c) => ({ c, m: d.envios.filter((e) => e.clave.startsWith(`${c.id}:`) && e.canal === g.canal).at(-1) })).filter((y) => y.m).sort((a, b) => b.m!.cuando - a.m!.cuando)[0];
  if (!x) return d;
  const { nombre } = d.tienda.personas.find((p) => p.id === x.c.personaId)!, de = { canal: g.canal, personaId: x.c.personaId, verificado: x.c.personaId, nombre };
  d = poner(d, { ...conversacionNueva(id, g.canal, x.m!.cuando, de), mensajes: [{ de: "agente", texto: x.m!.texto, cuando: x.m!.cuando }] });
  for (const [k, texto] of g.dice.entries()) {
    const cuando = d.reloj - (g.hace - k) * 60_000;
    d = decir(d, id, texto, {}, cuando);
    d = aplicarA(d, d.chats.find((c) => c.id === id)!, [{ tipo: "evento", tema: "chat/respuesta", datos: { persona: x.c.personaId } }], cuando);
    d = (await pensar(d, id, conf, cuando))(d);
  }
  return d;
}

export const responderChat = (d: Demo, id: string, texto: string): Demo => poner(d, escribirPersona(d.chats.find((c) => c.id === id)!, texto, d.reloj));
export function estadoChat(d: Demo, id: string, estado: Conversacion["estado"]): Demo {
  const c = d.chats.find((x) => x.id === id)!, resuelto = estado === "cerrada" && c.reclamo && c.verificado;
  return aplicarA(d, { ...c, estado, motivo: undefined, ...(resuelto && { reclamo: false }) }, resuelto ? [{ tipo: "evento", tema: "chat/resuelto", datos: { persona: c.verificado } }] : [], d.reloj);
}
export function quitar(d: Demo, id: string, i: number): Demo {
  const c = d.chats.find((x) => x.id === id)!, conv = { ...c, carrito: c.carrito.filter((_, k) => k !== i) };
  return aplicarA(d, conv, [avisarCarrito(conv, d.reloj)], d.reloj);
}
export function decidirSolicitud(d: Demo, id: string, acepta: boolean, texto: string, ensenar: boolean, conf: Config): Demo | string {
  const s = d.solicitudes.find((x) => x.id === id)!, c = d.chats.find((x) => x.id === s.conversacionId)!;
  const p = s.pedido ? d.tienda.pedidos.find((x) => x.numero === s.pedido && x.personaId === c.verificado) : undefined;
  const r = resolver(c, s, acepta, texto, "ti", conf, d.reloj, p && fichaPedido(p, d.tienda.despachos, c.nombre, d.reloj));
  if (typeof r === "string") return r;
  const e = aplicarA(d, r.conv, r.efectos, d.reloj);
  return { ...e, solicitudes: e.solicitudes.map((x) => (x.id === id ? r.solicitud : x)), ...(s.tipo === "duda" && ensenar && { saber: [{ id: s.id, pregunta: s.detalle, respuesta: texto.trim() }, ...e.saber] }) };
}
