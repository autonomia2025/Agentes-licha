// Motor de seguimientos: decide a quién escribir, cuándo, y sobre todo cuándo parar.
import { enHorario, sumarHabiles } from "./calendario.ts";
import type { Canal, Mensajeria, Salida } from "./conexiones.ts";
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
  referencia?: string; // carrito, pedido o despacho que lo originó
  cerrado?: string; canal?: Canal; sinContacto?: boolean;
}

interface Paso { espera: { horas: number } | { habiles: number }; cuando: string; objetivo: string; texto: (c: Caso, conf: Config) => string }
export interface Flujo {
  id: FlujoId; nombre: string; parte: string; termina: string; tipo: "venta" | "servicio";
  habilidad: Habilidad; canal: Canal; prioridad: number; pasos: Paso[];
}

/** Dos personas pueden llamarse igual: manda el identificador. */
const quien = (c: Caso) => c.personaId ?? c.persona;
const conNombre = (c: Caso) => (c.persona && c.persona !== "Sin nombre" ? `, ${c.persona.split(" ")[0]}` : "");
const hola = (c: Caso) => `Hola${conNombre(c)}`;
const prod = (c: Caso) => producto(c.productoId).nombre;

export const FLUJOS: Flujo[] = [
  { id: "pago", nombre: "Pago sin completar", parte: "Hace el pedido y falta el pago", termina: "Paga o responde", tipo: "venta", habilidad: "recuperar", canal: "whatsapp", prioridad: 1, pasos: [
    { espera: { horas: 1 }, cuando: "1 hora", objetivo: "Avisar y dar otra forma de pagar", texto: (c) => `${hola(c)}. Tu pedido de ${prod(c)} quedó guardado, pero falta completar el pago. ¿Quieres usar otro medio?` },
    { espera: { horas: 24 }, cuando: "24 horas", objetivo: "Recordar una sola vez", texto: (c) => `${hola(c)}. Tu pedido de ${prod(c)} sigue guardado por si quieres terminarlo.` },
  ] },
  { id: "checkout", nombre: "Checkout abandonado", parte: "Deja sus datos y no paga", termina: "Compra, responde o pide no recibir más", tipo: "venta", habilidad: "recuperar", canal: "whatsapp", prioridad: 2, pasos: [
    { espera: { horas: 0.75 }, cuando: "45 minutos", objetivo: "Preguntar si necesita ayuda", texto: (c) => `${hola(c)}. Vi que casi terminas tu compra de ${prod(c)}. ¿Te quedó alguna duda con el envío o el pago?` },
    { espera: { horas: 24 }, cuando: "24 horas", objetivo: "Resolver la duda o mejorar el precio", texto: oferta },
  ] },
  { id: "carrito", nombre: "Carrito abandonado", parte: "Agrega y se va, con contacto conocido", termina: "Compra, responde o pide no recibir más", tipo: "venta", habilidad: "recuperar", canal: "correo", prioridad: 3, pasos: [
    { espera: { horas: 1 }, cuando: "1 hora", objetivo: "Ayudar a decidir", texto: (c) => `${hola(c)}. Guardamos ${prod(c)} en tu carrito. Si quieres, te ayudo a ver si es para ti.` },
    { espera: { horas: 24 }, cuando: "24 horas", objetivo: "Resolver la duda o mejorar el precio", texto: oferta },
  ] },
  { id: "confirmacion", nombre: "Pedido confirmado", parte: "Paga", termina: "Se envía", tipo: "servicio", habilidad: "avisos", canal: "correo", prioridad: 0, pasos: [
    { espera: { horas: 0 }, cuando: "Al instante", objetivo: "Confirmar dirección y plazo antes del despacho", texto: (c) => `¡Gracias${conNombre(c)}! Recibimos tu pedido de ${prod(c)}. Revisa que la dirección esté bien: aún podemos corregirla.` },
  ] },
  { id: "viaje", nombre: "Pedido en viaje", parte: "El proveedor despacha", termina: "Llega", tipo: "servicio", habilidad: "avisos", canal: "whatsapp", prioridad: 0, pasos: [
    { espera: { horas: 0 }, cuando: "Al despachar", objetivo: "Entregar el seguimiento", texto: (c) => `${hola(c)}. ${prod(c)} ya va en camino. Te iré contando cómo avanza.` },
    { espera: { habiles: 6 }, cuando: "Día hábil 6", objetivo: "Calmar cuando no hay movimientos", texto: (c) => `${hola(c)}. Tu pedido sigue en viaje. Es normal no ver cambios por unos días.` },
    { espera: { habiles: 16 }, cuando: "Día hábil 16", objetivo: "Avisar antes de que venza el plazo", texto: (c) => `${hola(c)}. Tu pedido está tardando más de lo que esperábamos. Ya estamos revisándolo con el transportista y te cuento apenas sepa algo.` },
  ] },
  { id: "entrega", nombre: "Entrega fallida", parte: "No había nadie en casa", termina: "Se coordina la entrega", tipo: "servicio", habilidad: "avisos", canal: "whatsapp", prioridad: 0, pasos: [
    { espera: { horas: 0 }, cuando: "Al instante", objetivo: "Coordinar el segundo intento", texto: (c) => `${hola(c)}. Pasaron con tu pedido y no encontraron a nadie. ¿Habrá alguien mañana?` },
  ] },
  { id: "uso", nombre: "Primeros días de uso", parte: "Recibe el pedido", termina: "Responde", tipo: "servicio", habilidad: "avisos", canal: "whatsapp", prioridad: 0, pasos: [
    { espera: { horas: 48 }, cuando: "2 días", objetivo: "Saber si llegó bien y enseñar a usarlo", texto: (c) => `${hola(c)}. ¿Llegó todo bien con ${prod(c)}? Si quieres, te cuento cómo sacarle más provecho.` },
  ] },
  { id: "resena", nombre: "Pedir reseña", parte: "Pasan 14 días sin reclamos", termina: "Deja su reseña", tipo: "venta", habilidad: "recompra", canal: "correo", prioridad: 6, pasos: [
    { espera: { horas: 14 * 24 }, cuando: "14 días", objetivo: "Pedir una opinión honesta", texto: (c) => `${hola(c)}. ¿Cómo te ha ido con ${prod(c)}? Tu opinión, buena o mala, ayuda a otras personas.` },
  ] },
  { id: "recompra", nombre: "Recompra a tiempo", parte: "Está por acabársele", termina: "Compra o responde", tipo: "venta", habilidad: "recompra", canal: "whatsapp", prioridad: 4, pasos: [
    { espera: { horas: 0 }, cuando: "Al acercarse la fecha", objetivo: "Que no se quede sin producto", texto: (c) => `${hola(c)}. ${prod(c)} debería acabarse pronto. ¿Te dejo listo el próximo pedido?` },
  ] },
  { id: "stock", nombre: "Volvió el stock", parte: "Llega lo que pidió que le avisaran", termina: "Se envía", tipo: "venta", habilidad: "recuperar", canal: "correo", prioridad: 5, pasos: [
    { espera: { horas: 0 }, cuando: "Al instante", objetivo: "Avisar a quien lo pidió", texto: (c) => `${hola(c)}. Volvió ${prod(c)}, como nos pediste que te avisáramos.` },
  ] },
  { id: "dormido", nombre: "Clienta que no vuelve", parte: "Pasan 90 días sin comprar", termina: "Compra, responde o se deja en paz", tipo: "venta", habilidad: "recompra", canal: "correo", prioridad: 7, pasos: [
    { espera: { horas: 0 }, cuando: "A los 90 días", objetivo: "Preguntar, no insistir", texto: (c) => `${hola(c)}. Hace tiempo que no te vemos. ¿Te gustó ${prod(c)} o hay algo que debamos mejorar?` },
  ] },
];

function oferta(c: Caso, conf: Config): string {
  const p = producto(c.productoId);
  const d = c.buscaPrecio ? descuentoPosible(p, conf) : 0;
  return d
    ? `${hola(c)}. Si te sirve, puedo dejarte ${p.nombre} con ${d}% de descuento: queda en ${pesos(p.precio * (1 - d / 100))}. Respóndeme y te lo dejo listo.`
    : `${hola(c)}. ¿Te quedó alguna duda sobre ${p.nombre}? Pregúntame lo que quieras; si no, no te escribo más por esto.`;
}

export const flujo = (id: FlujoId) => FLUJOS.find((f) => f.id === id)!;

export type Estado =
  | { tipo: "espera"; paso: number; cuando: number }
  | { tipo: "listo" | "aprobar"; paso: number }
  | { tipo: "pausado" | "detenido" | "terminado"; motivo: string };

/** Qué toca hacer con un caso en este momento. No envía nada. */
export function evaluar(c: Caso, ahora: number, conf: Config, x: { apagados?: FlujoId[]; todos?: Caso[]; adelantar?: boolean; salida?: Salida } = {}): Estado {
  const f = flujo(c.flujo);
  const venta = f.tipo === "venta";
  if (x.apagados?.includes(f.id)) return { tipo: "detenido", motivo: "Este seguimiento está apagado." };
  if (c.cerrado) return { tipo: "terminado", motivo: c.cerrado };
  if (c.compro && venta) return { tipo: "terminado", motivo: "Compró: no se le escribe más por esto." };
  if (c.pausado) return { tipo: "pausado", motivo: "Lo llevas tú." };
  if (c.respondio && venta) return { tipo: "terminado", motivo: "Respondió: sigue en la conversación." };
  if (c.baja && venta) return { tipo: "detenido", motivo: "Pidió no recibir mensajes de venta." };
  if (c.sinContacto) return { tipo: "detenido", motivo: "No hay por dónde escribirle: falta su correo o su permiso para WhatsApp." };
  const canal = c.canal ?? f.canal, abierto = x.salida ? x.salida[canal] : 0;
  if (abierto === undefined) return { tipo: "detenido", motivo: `Solo mirando: falta encender ${canal === "whatsapp" ? "WhatsApp" : "el correo"}.` };
  const cuandoToca = (i: number) => { const e = f.pasos[i].espera; return "horas" in e ? c.inicio + e.horas * HORA : sumarHabiles(c.inicio, e.habiles); };
  let paso = Math.max(-1, ...c.enviados.map((e) => e.paso)) + 1;
  // Un aviso de servicio que ya perdió su momento se salta, para no mandar varios seguidos.
  while (!venta && paso < f.pasos.length && (ahora - cuandoToca(paso) > CADUCA || (!x.adelantar && cuandoToca(paso) < abierto))) paso++;
  if (paso >= f.pasos.length && !c.enviados.some((e) => e.paso === f.pasos.length - 1)) return { tipo: "terminado", motivo: "Ya pasó el momento de avisar." };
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

  const toca = cuandoToca(paso);
  if (venta && !x.adelantar && ahora - toca > CADUCA) return { tipo: "detenido", motivo: "Pasó demasiado tiempo: ya no ayuda." };
  if (venta && !x.adelantar && toca < abierto) return { tipo: "detenido", motivo: "Es de antes de encender los envíos." };
  const separado = venta && ventas.length ? Math.max(...ventas) + SEPARACION : 0;
  const cuando = enHorario(Math.max(x.adelantar ? ahora : toca, separado), venta);
  if (ahora < cuando) return { tipo: "espera", paso, cuando };
  if (enHorario(ahora, venta) > ahora) return { tipo: "espera", paso, cuando: enHorario(ahora, venta) };

  // Una sola conversación de venta a la vez: gana la más urgente.
  if (venta && suyos.some((o) => o !== c && o.id !== c.id && flujo(o.flujo).tipo === "venta" && flujo(o.flujo).prioridad < f.prioridad
    && !o.compro && !o.cerrado && !o.respondio && !o.pausado && !x.apagados?.includes(o.flujo) && o.enviados.length < flujo(o.flujo).pasos.length)) {
    return { tipo: "detenido", motivo: "Ya tiene otro seguimiento más importante." };
  }
  return { tipo: d.resultado === "aprobar" ? "aprobar" : "listo", paso };
}

function enviar(c: Caso, paso: number, ahora: number, conf: Config, correo: Mensajeria): Caso {
  const f = flujo(c.flujo);
  correo.enviar({ clave: `${c.id}:${f.id}:${paso}`, para: c.persona, canal: c.canal ?? f.canal, texto: f.pasos[paso].texto(c, conf), cuando: ahora });
  return { ...c, enviados: [...c.enviados, { paso, cuando: ahora }] };
}

/** Una vuelta del reloj. En producción la llama una tarea programada. */
export function procesar(casos: Caso[], ahora: number, conf: Config, correo: Mensajeria, apagados: FlujoId[] = [], salida?: Salida): Caso[] {
  const r = [...casos];
  const orden = r.map((_, i) => i).sort((a, b) => flujo(r[a].flujo).prioridad - flujo(r[b].flujo).prioridad);
  for (const i of orden) {
    const e = evaluar(r[i], ahora, conf, { apagados, todos: r, salida });
    if (e.tipo === "listo") r[i] = enviar(r[i], e.paso, ahora, conf, correo);
  }
  return r;
}

/** Envío pedido por una persona: se salta la espera, nunca las reglas. */
export function enviarAhora(c: Caso, todos: Caso[], ahora: number, conf: Config, correo: Mensajeria, apagados: FlujoId[] = [], salida?: Salida): { caso: Caso; motivo?: string } {
  const e = evaluar(c, ahora, conf, { apagados, todos, adelantar: true, salida });
  if (e.tipo === "listo" || e.tipo === "aprobar") return { caso: enviar(c, e.paso, ahora, conf, correo) };
  return { caso: c, motivo: "motivo" in e ? e.motivo : "Todavía no: es muy pronto o está fuera de horario." };
}
