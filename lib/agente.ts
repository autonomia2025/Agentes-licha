// El agente que conversa. El "cerebro" (hoy reglas simples, después un modelo de IA) lee y propone;
// las herramientas deciden con lib/politicas.ts, y lib/guardia.ts revisa cada respuesta antes de que salga.
import { producto } from "./datos.ts";
import { revisarTexto } from "./guardia.ts";
import { HERRAMIENTAS, type Mesa, type NombreHerramienta, type Resultado } from "./herramientas.ts";
import type { Saber } from "./negocio.ts";
import type { Etapa, Alerta } from "./tienda.ts";
import type { Config, Tono } from "./tipos.ts";

export type CanalChat = "web" | "whatsapp" | "correo";
export interface PasoAgente { texto: string; freno?: boolean }
export interface Mensaje { de: "cliente" | "agente" | "persona"; texto: string; cuando: number; pasos?: PasoAgente[]; productos?: string[]; ideas?: string[]; /** Solo WhatsApp y correo: si todavía no sale o no se pudo enviar. */ salida?: "pendiente" | "fallido"; nota?: string }
export interface Item { id: string; opcion?: string; n: number }
export interface Conversacion {
  id: string; canal: CanalChat; nombre: string;
  personaId?: string; // de quién parece ser, por el contacto que dejó. No prueba identidad.
  verificado?: string; // persona cuya identidad sí se comprobó
  estado: "agente" | "persona" | "cerrada"; motivo?: string;
  mensajes: Mensaje[]; carrito: Item[]; descuentos: Record<string, number>; alternativas: string[]; buscaPrecio?: boolean; reclamo?: boolean;
  contacto: { nombre?: string; correo?: string; telefono?: string }; permisos: ("correo" | "whatsapp")[];
  turno: number; intentos: number; porConfirmar?: { accion: string; clave: string; turno: number };
  pedidos: string[]; // números que esta conversación puede ver
  hechos: string[]; // datos ciertos que el agente puede repetir
  memoria: Record<string, unknown>;
  creada: number; actualizada: number;
}
export const conversacionNueva = (id: string, canal: CanalChat, ahora: number, x: Partial<Conversacion> = {}): Conversacion => ({
  id, canal, nombre: "Visita web", estado: "agente", mensajes: [], carrito: [], descuentos: {}, alternativas: [], contacto: {}, permisos: [],
  turno: 0, intentos: 0, pedidos: [], hechos: [], memoria: {}, creada: ahora, actualizada: ahora, ...x,
});

export type TipoSolicitud = "duda" | "descuento" | "carrito" | "devolucion" | "cancelacion" | "direccion";
export interface Solicitud {
  id: string; conversacionId: string; tipo: TipoSolicitud; estado: "espera" | "aprobada" | "rechazada";
  /** Lo aprobado que hay que hacer en Shopify. */
  gestion?: "pendiente" | "haciendo" | "hecha" | "a_mano"; nota?: string; enlace?: string;
  detalle: string; motivo: string; pedido?: string; productoId?: string; opcion?: string; monto?: number; creada: number; quien?: string;
}
export type NuevaSolicitud = Omit<Solicitud, "id" | "conversacionId" | "creada">;
export type Efecto =
  | { tipo: "evento"; tema: string; datos: Record<string, unknown> }
  | { tipo: "solicitud"; solicitud: NuevaSolicitud };

/** Lo que se sabe de un pedido, listo para contarlo. */
export interface Ficha {
  id: string; numero: string; personaId: string; nombre: string; etapa: Etapa; productos: string; total: number; pagado: boolean; despachado: boolean;
  resumen: string; alerta?: Alerta["tipo"];
}
/** Lo que el agente necesita de afuera. En el servidor lee la base; en la demostración, la memoria. */
export interface Mundo {
  ahora: number; config: Config; saber: Saber[];
  /** Entrega el pedido solo si el correo es el de la compra. "bloqueado" si ya hubo demasiados intentos con ese correo. */
  verificar(numero: string, correo: string): Promise<Ficha | "bloqueado" | null>;
  /** Solo pedidos de una persona ya verificada. */
  pedidos(personaId: string): Promise<Ficha[]>;
  /** Enlace para pagar lo que hay en el carrito. Solo existe con la tienda real. */
  enlacePago?(c: Conversacion): Promise<string | null>;
}

export interface Lectura { conv: Conversacion; entrada: string; tono: Tono; config: Config; saber: Saber[]; correccion?: string; borrador?: string }
export interface Dicho { texto: string; productos?: string[]; ideas?: string[] }
export type Usar = (nombre: NombreHerramienta, datos?: Record<string, unknown>) => Promise<Resultado>;
export type Cerebro = (x: Lectura, usar: Usar) => Promise<Dicho>;

const MAX_USOS = 8, MAX_TURNOS = 60;
const FIJOS = {
  pausa: "Ahora te va a atender una persona del equipo. Deja tu mensaje y te responden por aquí.",
  falla: "Prefiero que esto lo vea una persona del equipo. Ya le pasé la conversación para que no tengas que repetir nada.",
};

/** Mensajes del cliente que todavía no tienen respuesta. */
export function sinResponder(c: Conversacion): string {
  const i = c.mensajes.findLastIndex((m) => m.de !== "cliente");
  return c.mensajes.slice(i + 1).map((m) => m.texto).join("\n");
}

export async function atender(previa: Conversacion, mundo: Mundo, cerebro: Cerebro): Promise<{ conv: Conversacion; efectos: Efecto[] }> {
  const entrada = sinResponder(previa);
  if (previa.estado !== "agente" || !entrada) return { conv: previa, efectos: [] };
  let conv = structuredClone(previa);
  conv.turno++;
  const mesa: Mesa = { conv, mundo, entrada, pasos: [], efectos: [] };
  const decir = (d: Dicho) => {
    const validos = (d.productos ?? []).filter((id) => producto(id).precio > 0).slice(0, 3);
    conv.mensajes.push({ de: "agente", texto: d.texto, cuando: mundo.ahora, pasos: mesa.pasos, ...(validos.length && { productos: validos }), ...(d.ideas?.length && conv.estado === "agente" && { ideas: d.ideas.slice(0, 4) }) });
    conv.actualizada = mundo.ahora;
    conv.hechos = conv.hechos.slice(-60);
    return { conv, efectos: mesa.efectos };
  };
  const aPersona = (motivo: string, texto: string) => {
    conv.estado = "persona"; conv.motivo = motivo;
    mesa.pasos.push({ texto: motivo, freno: true });
    return decir({ texto });
  };
  if (!mundo.config.activo) return aPersona("El agente está en pausa", FIJOS.pausa);
  if (conv.turno > MAX_TURNOS) return aPersona("La conversación se alargó demasiado", FIJOS.falla);

  let usos = 0;
  const usar: Usar = async (nombre, datos = {}) => {
    const h = Object.hasOwn(HERRAMIENTAS, nombre) ? HERRAMIENTAS[nombre] : undefined;
    if (!h) return { ok: false, texto: "Esa herramienta no existe." };
    if (++usos > MAX_USOS) return { ok: false, texto: "Ya se usaron demasiadas herramientas en este mensaje. Responde con lo que tienes." };
    const limpio: Record<string, string> = {};
    for (const [k, obligatorio] of Object.entries(h.campos)) {
      const v = (datos as Record<string, unknown>)[k];
      if (typeof v === "string" && v.trim()) limpio[k] = v.trim().slice(0, 300);
      else if (typeof v === "number" && Number.isFinite(v)) limpio[k] = String(v);
      else if (obligatorio) return { ok: false, texto: `Falta el dato "${k}".` };
    }
    const r = await h.usar(mesa, limpio);
    if (r.ok || r.falta === "aprobacion") conv.hechos.push(r.texto);
    return r;
  };
  const leer = (correccion?: string, borrador?: string): Lectura => ({ conv, entrada, tono: mundo.config.tono, config: mundo.config, saber: mundo.saber, correccion, borrador });
  try {
    let d = await cerebro(leer(), usar);
    let reparo = revisarTexto(d.texto, conv);
    if (reparo) {
      // Una sola oportunidad de corregir el texto, ya sin herramientas.
      d = { ...(await cerebro(leer(reparo, d.texto), async () => ({ ok: false, texto: "Solo corrige el texto." }))), productos: d.productos };
      reparo = revisarTexto(d.texto, conv);
    }
    if (reparo) return aPersona(`No envió una respuesta dudosa: ${reparo}`, FIJOS.falla);
    return decir(d);
  } catch (e) {
    // Si la IA falla a la mitad, no queda nada hecho a medias.
    console.error("El agente falló:", e instanceof Error ? e.message : e);
    conv = structuredClone(previa); conv.turno++;
    mesa.efectos = []; mesa.pasos = [];
    return aPersona("El agente no pudo responder", FIJOS.falla);
  }
}

// ---------- Lo que hace una persona ----------
export const NOMBRE_SOLICITUD: Record<TipoSolicitud, string> = {
  duda: "No sé qué responder", descuento: "Pide un descuento", carrito: "Quiere agregar un producto", devolucion: "Pide una devolución", cancelacion: "Quiere cancelar su pedido", direccion: "Quiere cambiar la dirección",
};

/** Resume el caso para que nadie tenga que leer todo ni preguntar dos veces. */
export function resumir(c: Conversacion): string[] {
  const primero = c.mensajes.find((m) => m.de === "cliente")?.texto;
  return [
    c.motivo && `${c.motivo}.`,
    primero && `Partió diciendo: “${primero.length > 90 ? `${primero.slice(0, 90)}…` : primero}”`,
    c.verificado ? `Identidad comprobada${c.pedidos.length ? `, pedido ${c.pedidos.join(" y ")}` : ""}.` : c.intentos > 0 ? "No logró comprobar su identidad." : null,
    c.carrito.length ? `En su carrito: ${c.carrito.map((i) => producto(i.id).nombre + (i.n > 1 ? ` × ${i.n}` : "")).join(", ")}.` : null,
    c.contacto.correo || c.contacto.telefono ? `Dejó ${[c.contacto.correo, c.contacto.telefono].filter(Boolean).join(" y ")}.` : null,
  ].filter((x): x is string => !!x);
}

export function escribirPersona(c: Conversacion, texto: string, ahora: number): Conversacion {
  return { ...c, estado: "persona", motivo: undefined, actualizada: ahora, mensajes: [...c.mensajes, { de: "persona", texto, cuando: ahora }] };
}
