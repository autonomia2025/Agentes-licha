// Motor de seguimientos: decide a quién escribir, cuándo, y sobre todo cuándo parar.
import { enHorario, sumarHabiles } from "./calendario.ts";
import type { Canal, Mensajeria, Salida } from "./conexiones.ts";
import { flujo, pasosDe, SIEMPRE, type FlujoId } from "./flujos.ts";
import { enGrupoControl } from "./impacto.ts";
import { redactar } from "./plantillas.ts";
import { decidir } from "./politicas.ts";
import type { Config } from "./tipos.ts";
export { FLUJOS, flujo, pasosDe, SIEMPRE, type Flujo, type FlujoId } from "./flujos.ts";

const HORA = 3_600_000;
const SEMANA = 7 * 24 * HORA;
const SEPARACION = 20 * HORA; // entre dos mensajes de venta a la misma persona
const CADUCA = 72 * HORA; // un mensaje de venta muy atrasado ya no se envía

export interface Caso {
  id: string; persona: string; personaId?: string; flujo: FlujoId; productoId: string; inicio: number;
  enviados: { paso: number; cuando: number }[];
  permiso: boolean; /** Dejó su correo al pagar y nunca pidió que no le escriban: se le puede escribir por esa compra. */ dejoSuCompra?: boolean; buscaPrecio?: boolean;
  compro?: boolean; respondio?: boolean; reclamo?: boolean; baja?: boolean; pausado?: boolean;
  referencia?: string; // carrito, pedido o despacho que lo originó
  cerrado?: string; canal?: Canal; sinContacto?: boolean;
}

/** Dos personas pueden llamarse igual: manda el identificador. */
const quien = (c: Caso) => c.personaId ?? c.persona;

export type Estado =
  | { tipo: "espera"; paso: number; cuando: number }
  | { tipo: "listo" | "aprobar"; paso: number }
  | { tipo: "pausado" | "detenido" | "terminado"; motivo: string };

/** Qué toca hacer con un caso en este momento. No envía nada. */
export function evaluar(c: Caso, ahora: number, conf: Config, x: { apagados?: FlujoId[]; todos?: Caso[]; adelantar?: boolean; salida?: Salida } = {}): Estado {
  const f = flujo(c.flujo);
  const venta = f.tipo === "venta", siempre = SIEMPRE.includes(f.id), pasos = pasosDe(f.id, conf);
  if (!siempre && x.apagados?.includes(f.id)) return { tipo: "detenido", motivo: "Este seguimiento está apagado." };
  if (c.cerrado) return { tipo: "terminado", motivo: c.cerrado };
  if (c.compro && venta) return { tipo: "terminado", motivo: "Compró: no se le escribe más por esto." };
  if (c.pausado) return { tipo: "pausado", motivo: "Lo llevas tú." };
  if (c.respondio && venta) return { tipo: "terminado", motivo: "Respondió: sigue en la conversación." };
  if (c.baja && venta) return { tipo: "detenido", motivo: "Pidió no recibir mensajes de venta." };
  if (c.sinContacto) return { tipo: "detenido", motivo: "No hay por dónde escribirle: no dejó correo, y para WhatsApp hace falta su permiso." };
  const canal = c.canal ?? f.canal, abierto = x.salida ? x.salida[canal] : 0;
  if (abierto === undefined) return { tipo: "detenido", motivo: `Solo mirando: falta encender ${canal === "whatsapp" ? "WhatsApp" : "el correo"}.` };
  const cuandoToca = (i: number) => { const e = pasos[i].espera; return "horas" in e ? c.inicio + e.horas * HORA : sumarHabiles(c.inicio, e.habiles); };
  let paso = Math.max(-1, ...c.enviados.map((e) => e.paso)) + 1;
  // Un aviso de servicio que ya perdió su momento se salta, para no mandar varios seguidos.
  while (!venta && paso < pasos.length && (ahora - cuandoToca(paso) > CADUCA || (!x.adelantar && cuandoToca(paso) < abierto))) paso++;
  if (paso >= pasos.length && !c.enviados.some((e) => e.paso >= pasos.length - 1)) return { tipo: "terminado", motivo: "Ya pasó el momento de avisar." };
  if (paso >= pasos.length) return { tipo: "terminado", motivo: "Se envió todo. No se insiste." };

  const suyos = (x.todos ?? [c]).filter((o) => quien(o) === quien(c));
  const de = (l: Caso[]) => l.filter((o) => flujo(o.flujo).tipo === "venta").flatMap((o) => o.enviados.map((e) => e.cuando)), ventas = de(suyos);
  // El primer mensaje a quien dejó su carrito no espera por otros seguimientos ni por el tope.
  const primero = siempre && !c.enviados.length;
  const d = venta
    ? decidir("mensaje_comercial", {
        consentimiento: c.permiso, dejoSuCompra: c.dejoSuCompra, siempre: primero, reclamoAbierto: suyos.some((o) => o.reclamo),
        enGrupoControl: !siempre && enGrupoControl(quien(c), conf.grupoControl),
        mensajesEstaSemana: ventas.filter((t) => ahora - t < SEMANA).length,
      }, { ...conf, habilidades: { ...conf.habilidades, recuperar: siempre || conf.habilidades[f.habilidad] } })
    : decidir("mensaje_servicio", {}, conf);
  if (d.resultado === "rechazar") return { tipo: "detenido", motivo: d.motivo };

  const toca = cuandoToca(paso);
  if (venta && !x.adelantar && ahora - toca > CADUCA) return { tipo: "detenido", motivo: "Pasó demasiado tiempo: ya no ayuda." };
  if (venta && !x.adelantar && toca < abierto) return { tipo: "detenido", motivo: "Es de antes de encender los envíos." };
  // Entre dos mensajes del mismo plan manda el tiempo que puso el dueño. Entre planes distintos, casi un día.
  const propio = c.enviados.at(-1)?.cuando, otros = de(suyos.filter((o) => o !== c && o.id !== c.id && (!primero || SIEMPRE.includes(o.flujo))));
  const separado = venta ? Math.max(0, ...otros.map((t) => t + SEPARACION), propio === undefined ? 0 : propio + Math.min(SEPARACION, paso ? toca - cuandoToca(paso - 1) : 0)) : 0;
  const cuando = enHorario(Math.max(x.adelantar ? ahora : toca, separado), venta);
  if (ahora < cuando) return { tipo: "espera", paso, cuando };
  if (enHorario(ahora, venta) > ahora) return { tipo: "espera", paso, cuando: enHorario(ahora, venta) };

  if (redactar(c, paso, conf, canal === "whatsapp" ? x.salida?.aprobadas : undefined) === null) return { tipo: "detenido", motivo: "Falta que Meta apruebe este mensaje de WhatsApp." };

  // Una sola conversación de venta a la vez: gana la más urgente. El primer mensaje por un carrito solo espera a otro igual que aún no sale.
  if (venta && suyos.some((o) => o !== c && o.id !== c.id && flujo(o.flujo).tipo === "venta" && flujo(o.flujo).prioridad < f.prioridad
    && (!primero || (SIEMPRE.includes(o.flujo) && !o.enviados.length && ahora - o.inicio < CADUCA))
    && !o.compro && !o.cerrado && !o.respondio && !o.pausado && (SIEMPRE.includes(o.flujo) || !x.apagados?.includes(o.flujo)) && o.enviados.length < pasosDe(o.flujo, conf).length)) {
    return { tipo: "detenido", motivo: "Ya tiene otro seguimiento más importante." };
  }
  return { tipo: d.resultado === "aprobar" ? "aprobar" : "listo", paso };
}

function enviar(c: Caso, paso: number, ahora: number, conf: Config, correo: Mensajeria, salida?: Salida): Caso {
  const f = flujo(c.flujo);
  const canal = c.canal ?? f.canal, texto = redactar(c, paso, conf, canal === "whatsapp" ? salida?.aprobadas : undefined);
  if (texto === null) return c;
  correo.enviar({ clave: `${c.id}:${f.id}:${paso}`, para: c.persona, canal, texto, cuando: ahora });
  return { ...c, enviados: [...c.enviados, { paso, cuando: ahora }] };
}

/** Una vuelta del reloj. En producción la llama una tarea programada. */
export function procesar(casos: Caso[], ahora: number, conf: Config, correo: Mensajeria, apagados: FlujoId[] = [], salida?: Salida): Caso[] {
  const r = [...casos];
  const orden = r.map((_, i) => i).sort((a, b) => flujo(r[a].flujo).prioridad - flujo(r[b].flujo).prioridad);
  for (const i of orden) {
    const e = evaluar(r[i], ahora, conf, { apagados, todos: r, salida });
    if (e.tipo === "listo") r[i] = enviar(r[i], e.paso, ahora, conf, correo, salida);
  }
  return r;
}

/** Envío pedido por una persona: se salta la espera, nunca las reglas. */
export function enviarAhora(c: Caso, todos: Caso[], ahora: number, conf: Config, correo: Mensajeria, apagados: FlujoId[] = [], salida?: Salida): { caso: Caso; motivo?: string } {
  const e = evaluar(c, ahora, conf, { apagados, todos, adelantar: true, salida });
  if (e.tipo === "listo" || e.tipo === "aprobar") return { caso: enviar(c, e.paso, ahora, conf, correo, salida) };
  return { caso: c, motivo: "motivo" in e ? e.motivo : "Todavía no: es muy pronto o está fuera de horario." };
}
