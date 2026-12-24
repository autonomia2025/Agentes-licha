// Motor de seguimientos: decide a quién escribir, cuándo, y sobre todo cuándo parar.
import { enHorario, sumarHabiles } from "./calendario.ts";
import type { Canal, Mensajeria } from "./conexiones.ts";
import { pesos, producto } from "./datos.ts";
import { enGrupoControl } from "./impacto.ts";
import { decidir, descuentoPosible } from "./politicas.ts";
import type { Config, Habilidad } from "./tipos.ts";

const HORA = 3_600_000;
const SEMANA = 7 * 24 * HORA;
const SEPARACION = 20 * HORA; // entre dos mensajes de venta a la misma persona
const CADUCA = 72 * HORA; // un mensaje de venta muy atrasado ya no se envía

export type FlujoId = "pago" | "checkout" | "carrito" | "confirmacion" | "viaje" | "entrega" | "uso" | "resena" | "recompra" | "stock" | "dormido";

export interface Caso {
  id: string; persona: string; personaId?: string; flujo: FlujoId; productoId: string; inicio: number;
  enviados: { paso: number; cuando: number }[];
  permiso: boolean; buscaPrecio?: boolean;
  compro?: boolean; respondio?: boolean; reclamo?: boolean; baja?: boolean; pausado?: boolean;
}

interface Paso { espera: { horas: number } | { habiles: number }; cuando: string; objetivo: string; texto: (c: Caso, conf: Config) => string }
export interface Flujo {
  id: FlujoId; nombre: string; parte: string; termina: string; tipo: "venta" | "servicio";
  habilidad: Habilidad; canal: Canal; prioridad: number; pasos: Paso[];
}

/** Dos personas pueden llamarse igual: manda el identificador. */
const quien = (c: Caso) => c.personaId ?? c.persona;
const nombre = (c: Caso) => c.persona.split(" ")[0];
const prod = (c: Caso) => producto(c.productoId).nombre;

export const FLUJOS: Flujo[] = [
  { id: "pago", nombre: "Pago fallido", parte: "El banco rechaza el pago", termina: "Paga o responde", tipo: "venta", habilidad: "recuperar", canal: "whatsapp", prioridad: 1, pasos: [
    { espera: { horas: 0.25 }, cuando: "15 minutos", objetivo: "Avisar y dar otra forma de pagar", texto: (c) => `Hola, ${nombre(c)}. El banco no aprobó el pago de ${prod(c)}. ¿Quieres intentarlo con otro medio?` },
    { espera: { horas: 24 }, cuando: "24 horas", objetivo: "Recordar una sola vez", texto: (c) => `Hola, ${nombre(c)}. Tu pedido de ${prod(c)} sigue guardado por si quieres terminarlo.` },
  ] },
  { id: "checkout", nombre: "Checkout abandonado", parte: "Deja sus datos y no paga", termina: "Compra, responde o pide no recibir más", tipo: "venta", habilidad: "recuperar", canal: "whatsapp", prioridad: 2, pasos: [
    { espera: { horas: 0.75 }, cuando: "45 minutos", objetivo: "Preguntar si necesita ayuda", texto: (c) => `Hola, ${nombre(c)}. Vi que casi terminas tu compra de ${prod(c)}. ¿Te quedó alguna duda con el envío o el pago?` },
    { espera: { horas: 24 }, cuando: "24 horas", objetivo: "Resolver la duda o mejorar el precio", texto: oferta },
  ] },
  { id: "carrito", nombre: "Carrito abandonado", parte: "Agrega y se va, con contacto conocido", termina: "Compra, responde o pide no recibir más", tipo: "venta", habilidad: "recuperar", canal: "correo", prioridad: 3, pasos: [
    { espera: { horas: 1 }, cuando: "1 hora", objetivo: "Ayudar a decidir", texto: (c) => `Hola, ${nombre(c)}. Guardamos ${prod(c)} en tu carrito. Si quieres, te ayudo a ver si es para ti.` },
    { espera: { horas: 24 }, cuando: "24 horas", objetivo: "Resolver la duda o mejorar el precio", texto: oferta },
  ] },
  { id: "confirmacion", nombre: "Pedido confirmado", parte: "Paga", termina: "Se envía", tipo: "servicio", habilidad: "avisos", canal: "correo", prioridad: 0, pasos: [
    { espera: { horas: 0 }, cuando: "Al instante", objetivo: "Confirmar dirección y plazo antes del despacho", texto: (c) => `¡Gracias, ${nombre(c)}! Recibimos tu pedido de ${prod(c)}. Revisa que la dirección esté bien: aún podemos corregirla.` },
  ] },
  { id: "viaje", nombre: "Pedido en viaje", parte: "El proveedor despacha", termina: "Llega", tipo: "servicio", habilidad: "avisos", canal: "whatsapp", prioridad: 0, pasos: [
    { espera: { horas: 0 }, cuando: "Al despachar", objetivo: "Entregar el seguimiento", texto: (c) => `Hola, ${nombre(c)}. ${prod(c)} ya va en camino. Te iré contando cómo avanza.` },
    { espera: { habiles: 6 }, cuando: "Día hábil 6", objetivo: "Calmar cuando no hay movimientos", texto: (c) => `Hola, ${nombre(c)}. Tu pedido sigue en viaje. Es normal no ver cambios por unos días.` },
    { espera: { habiles: 16 }, cuando: "Día hábil 16", objetivo: "Avisar antes de que venza el plazo", texto: (c) => `Hola, ${nombre(c)}. Tu pedido está tardando más de lo que esperábamos. Ya estamos revisándolo con el transportista y te cuento apenas sepa algo.` },
  ] },
  { id: "entrega", nombre: "Entrega fallida", parte: "No había nadie en casa", termina: "Se coordina la entrega", tipo: "servicio", habilidad: "avisos", canal: "whatsapp", prioridad: 0, pasos: [
    { espera: { horas: 0 }, cuando: "Al instante", objetivo: "Coordinar el segundo intento", texto: (c) => `Hola, ${nombre(c)}. Pasaron con tu pedido y no encontraron a nadie. ¿Habrá alguien mañana?` },
  ] },
  { id: "uso", nombre: "Primeros días de uso", parte: "Recibe el pedido", termina: "Responde", tipo: "servicio", habilidad: "avisos", canal: "whatsapp", prioridad: 0, pasos: [
    { espera: { horas: 48 }, cuando: "2 días", objetivo: "Saber si llegó bien y enseñar a usarlo", texto: (c) => `Hola, ${nombre(c)}. ¿Llegó todo bien con ${prod(c)}? Si quieres, te cuento cómo sacarle más provecho.` },
  ] },
  { id: "resena", nombre: "Pedir reseña", parte: "Pasan 14 días sin reclamos", termina: "Deja su reseña", tipo: "venta", habilidad: "recompra", canal: "correo", prioridad: 6, pasos: [
    { espera: { horas: 14 * 24 }, cuando: "14 días", objetivo: "Pedir una opinión honesta", texto: (c) => `Hola, ${nombre(c)}. ¿Cómo te ha ido con ${prod(c)}? Tu opinión, buena o mala, ayuda a otras personas.` },
  ] },
  { id: "recompra", nombre: "Recompra a tiempo", parte: "Está por acabársele", termina: "Compra o responde", tipo: "venta", habilidad: "recompra", canal: "whatsapp", prioridad: 4, pasos: [
    { espera: { horas: 0 }, cuando: "Al acercarse la fecha", objetivo: "Que no se quede sin producto", texto: (c) => `Hola, ${nombre(c)}. ${prod(c)} debería acabarse pronto. ¿Te dejo listo el próximo pedido?` },
  ] },
  { id: "stock", nombre: "Volvió el stock", parte: "Llega lo que pidió que le avisaran", termina: "Se envía", tipo: "venta", habilidad: "recuperar", canal: "correo", prioridad: 5, pasos: [
    { espera: { horas: 0 }, cuando: "Al instante", objetivo: "Avisar a quien lo pidió", texto: (c) => `Hola, ${nombre(c)}. Volvió ${prod(c)}, como nos pediste que te avisáramos.` },
  ] },
  { id: "dormido", nombre: "Clienta que no vuelve", parte: "Pasan 90 días sin comprar", termina: "Compra, responde o se deja en paz", tipo: "venta", habilidad: "recompra", canal: "correo", prioridad: 7, pasos: [
    { espera: { horas: 0 }, cuando: "A los 90 días", objetivo: "Preguntar, no insistir", texto: (c) => `Hola, ${nombre(c)}. Hace tiempo que no te vemos. ¿Te gustó ${prod(c)} o hay algo que debamos mejorar?` },
  ] },
];

function oferta(c: Caso, conf: Config): string {
  const p = producto(c.productoId);
  const d = c.buscaPrecio ? descuentoPosible(p, conf) : 0;
  return d
    ? `Hola, ${nombre(c)}. Si te sirve, puedo dejarte ${p.nombre} con ${d}% de descuento: queda en ${pesos(p.precio * (1 - d / 100))}.`
    : `Hola, ${nombre(c)}. ¿Te quedó alguna duda sobre ${p.nombre}? Pregúntame lo que quieras; si no, no te escribo más por esto.`;
}

export const flujo = (id: FlujoId) => FLUJOS.find((f) => f.id === id)!;

export type Estado =
  | { tipo: "espera"; paso: number; cuando: number }
  | { tipo: "listo" | "aprobar"; paso: number }
  | { tipo: "pausado" | "detenido" | "terminado"; motivo: string };

/** Qué toca hacer con un caso en este momento. No envía nada. */
export function evaluar(c: Caso, ahora: number, conf: Config, x: { apagados?: FlujoId[]; todos?: Caso[]; adelantar?: boolean } = {}): Estado {
  const f = flujo(c.flujo);
  const venta = f.tipo === "venta";
  if (x.apagados?.includes(f.id)) return { tipo: "detenido", motivo: "Este seguimiento está apagado." };
  if (c.compro && venta) return { tipo: "terminado", motivo: "Compró: no se le escribe más por esto." };
  if (c.pausado) return { tipo: "pausado", motivo: "Lo llevas tú." };
  if (c.respondio && venta) return { tipo: "terminado", motivo: "Respondió: sigue en la conversación." };
  if (c.baja && venta) return { tipo: "detenido", motivo: "Pidió no recibir mensajes de venta." };
  const paso = c.enviados.length;
  if (paso >= f.pasos.length) return { tipo: "terminado", motivo: "Se envió todo. No se insiste." };

  const suyos = (x.todos ?? [c]).filter((o) => quien(o) === quien(c));
  const ventas = suyos.filter((o) => flujo(o.flujo).tipo === "venta").flatMap((o) => o.enviados.map((e) => e.cuando));
  const d = venta
    ? decidir("mensaje_comercial", {
        consentimiento: c.permiso, reclamoAbierto: suyos.some((o) => o.reclamo),
        enGrupoControl: enGrupoControl(quien(c), conf.grupoControl),
        mensajesEstaSemana: ventas.filter((t) => ahora - t < SEMANA).length,
      }, { ...conf, habilidades: { ...conf.habilidades, recuperar: conf.habilidades[f.habilidad] } })
    : decidir("mensaje_servicio", {}, conf);
  if (d.resultado === "rechazar") return { tipo: "detenido", motivo: d.motivo };

  const e = f.pasos[paso].espera;
  const toca = "horas" in e ? c.inicio + e.horas * HORA : sumarHabiles(c.inicio, e.habiles);
  if (venta && !x.adelantar && ahora - toca > CADUCA) return { tipo: "detenido", motivo: "Pasó demasiado tiempo: ya no ayuda." };
  const separado = venta && ventas.length ? Math.max(...ventas) + SEPARACION : 0;
  const cuando = enHorario(Math.max(x.adelantar ? ahora : toca, separado), venta);
  if (ahora < cuando) return { tipo: "espera", paso, cuando };
  if (enHorario(ahora, venta) > ahora) return { tipo: "espera", paso, cuando: enHorario(ahora, venta) };

  // Una sola conversación de venta a la vez: gana la más urgente.
  if (venta && suyos.some((o) => o !== c && o.id !== c.id && flujo(o.flujo).tipo === "venta" && flujo(o.flujo).prioridad < f.prioridad
    && !o.compro && !o.respondio && !o.pausado && !x.apagados?.includes(o.flujo) && o.enviados.length < flujo(o.flujo).pasos.length)) {
    return { tipo: "detenido", motivo: "Ya tiene otro seguimiento más importante." };
  }
  return { tipo: d.resultado === "aprobar" ? "aprobar" : "listo", paso };
}

function enviar(c: Caso, paso: number, ahora: number, conf: Config, correo: Mensajeria): Caso {
  const f = flujo(c.flujo);
  correo.enviar({ clave: `${c.id}:${f.id}:${paso}`, para: c.persona, canal: f.canal, texto: f.pasos[paso].texto(c, conf), cuando: ahora });
  return { ...c, enviados: [...c.enviados, { paso, cuando: ahora }] };
}

/** Una vuelta del reloj. En producción la llama una tarea programada. */
export function procesar(casos: Caso[], ahora: number, conf: Config, correo: Mensajeria, apagados: FlujoId[] = []): Caso[] {
  const r = [...casos];
  const orden = r.map((_, i) => i).sort((a, b) => flujo(r[a].flujo).prioridad - flujo(r[b].flujo).prioridad);
  for (const i of orden) {
    const e = evaluar(r[i], ahora, conf, { apagados, todos: r });
    if (e.tipo === "listo") r[i] = enviar(r[i], e.paso, ahora, conf, correo);
  }
  return r;
}

/** Envío pedido por una persona: se salta la espera, nunca las reglas. */
export function enviarAhora(c: Caso, todos: Caso[], ahora: number, conf: Config, correo: Mensajeria, apagados: FlujoId[] = []): { caso: Caso; motivo?: string } {
  const e = evaluar(c, ahora, conf, { apagados, todos, adelantar: true });
  if (e.tipo === "listo" || e.tipo === "aprobar") return { caso: enviar(c, e.paso, ahora, conf, correo) };
  return { caso: c, motivo: "motivo" in e ? e.motivo : "Todavía no: es muy pronto o está fuera de horario." };
}

/** Casos ficticios para la demostración. */
export const RELOJ_INICIAL = Date.UTC(2027, 0, 12, 14); // martes, 11:00 en Chile
const hace = (h: number) => RELOJ_INICIAL - h * HORA;
export const CASOS: Caso[] = [
  { id: "s1", persona: "Marcela T.", flujo: "pago", productoId: "v60", inicio: hace(0.1), enviados: [], permiso: true },
  { id: "s2", persona: "Francisca A.", flujo: "checkout", productoId: "alerce", inicio: hace(0.5), enviados: [], permiso: true, buscaPrecio: true },
  { id: "s3", persona: "Antonia G.", flujo: "carrito", productoId: "molino", inicio: hace(0.8), enviados: [], permiso: true },
  { id: "s4", persona: "Pablo S.", flujo: "carrito", productoId: "moka", inicio: hace(2), enviados: [], permiso: true, reclamo: true },
  { id: "s5", persona: "Rosa M.", flujo: "checkout", productoId: "huila", inicio: hace(3), enviados: [], permiso: false },
  { id: "s6", persona: "Gloria P.", flujo: "confirmacion", productoId: "guji", inicio: hace(0), enviados: [], permiso: false },
  { id: "s7", persona: "Isabel R.", flujo: "viaje", productoId: "moka", inicio: sumarHabiles(hace(24 * 25), 1), enviados: [{ paso: 0, cuando: hace(24 * 23) }, { paso: 1, cuando: hace(24 * 14) }], permiso: true },
  { id: "s8", persona: "Silvia A.", flujo: "entrega", productoId: "molino", inicio: hace(0), enviados: [], permiso: true },
  { id: "s9", persona: "Daniela M.", flujo: "recompra", productoId: "alerce", inicio: RELOJ_INICIAL + 5 * HORA, enviados: [], permiso: true },
];
