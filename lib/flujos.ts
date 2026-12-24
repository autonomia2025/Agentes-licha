// Los mensajes que escribe la tienda: a quién, cuánto después y con qué texto. El dueño puede cambiar tiempos y textos;
// lo que él no toca queda como está aquí. Cuándo parar y a quién no escribirle lo decide lib/seguimientos.ts.
import type { Canal } from "./conexiones.ts";
import { conArticulo, pesos, producto, TIENDA } from "./datos.ts";
import { descuentoPosible } from "./politicas.ts";
import type { Config, Espera, FlujoId, Habilidad, PasoPlan } from "./tipos.ts";

export type { FlujoId } from "./tipos.ts";
export interface Paso extends PasoPlan { cuando: string; objetivo: string }
export interface Flujo {
  id: FlujoId; nombre: string; parte: string; termina: string; tipo: "venta" | "servicio";
  habilidad: Habilidad; canal: Canal; prioridad: number;
  /** Cómo se dice "sin esperar" en este caso. */
  alTiro: string;
  /** El enlace que acompaña al mensaje. */
  boton?: { texto: string; a: "compra" | "producto" | "envio" };
  pasos: (PasoPlan & { objetivo: string })[];
}

const DUDA = "Hola {nombre}! Te quedó dando vueltas {producto}? Si algo te frenó, el envío, el pago o lo que sea, me escribes y lo vemos altiro. Y si ya no lo quieres, todo bien 😊";
const REBAJA = "Hola {nombre}! Te tengo una buena noticia: puedo dejarte {producto} con {descuento} de descuento, te queda en {precio}. Te tinca? Me respondes y te mando el link listo 😊";

export const FLUJOS: Flujo[] = [
  { id: "pago", nombre: "Pago sin completar", parte: "Hace el pedido y falta el pago", termina: "Paga o responde", tipo: "venta", habilidad: "recuperar", canal: "whatsapp", prioridad: 1, alTiro: "Al instante", pasos: [
    { espera: { horas: 1 }, objetivo: "Avisar y ofrecer ayuda para pagar", texto: "Hola {nombre}! Soy {vendedora}, de {tienda} 😊 Tu pedido de {producto} quedó guardado, solo falta el pago. Te ayudo a terminarlo?" },
    { espera: { horas: 24 }, objetivo: "Recordar una sola vez", texto: "Hola {nombre}! Tu pedido de {producto} sigue guardadito por si lo quieres terminar. Si tuviste algún drama con el pago, cuéntame y lo vemos." },
  ] },
  { id: "checkout", nombre: "Dejó el checkout botado", parte: "Escribe sus datos en el checkout y se va", termina: "Compra, responde o pide no recibir más", tipo: "venta", habilidad: "recuperar", canal: "whatsapp", prioridad: 2, alTiro: "Al instante", boton: { texto: "Terminar mi compra", a: "compra" }, pasos: [
    { espera: { horas: 2 }, objetivo: "Preguntar qué la frenó", texto: "Hola {nombre}! Soy {vendedora}, de {tienda} 😊 Vi que te faltó poquito para llevarte {producto}. Te quedó alguna duda? Cuéntame y te ayudo altiro." },
    { espera: { horas: 24 }, objetivo: "Resolver la duda o mejorar el precio", texto: DUDA, rebaja: REBAJA },
  ] },
  { id: "carrito", nombre: "Dejó el carrito botado", parte: "Agrega y se va, y sabemos quién es", termina: "Compra, responde o pide no recibir más", tipo: "venta", habilidad: "recuperar", canal: "correo", prioridad: 3, alTiro: "Al instante", boton: { texto: "Volver a mi carrito", a: "compra" }, pasos: [
    { espera: { horas: 2 }, objetivo: "Ayudar a decidir", texto: "Hola {nombre}! Soy {vendedora}, de {tienda} 😊 Te dejé anotado {producto}, que quedó en tu carrito. Si no sabes si es para ti, me cuentas y lo vemos juntas." },
    { espera: { horas: 24 }, objetivo: "Resolver la duda o mejorar el precio", texto: DUDA, rebaja: REBAJA },
  ] },
  { id: "confirmacion", nombre: "Pedido confirmado", parte: "Paga", termina: "Se envía", tipo: "servicio", habilidad: "avisos", canal: "correo", prioridad: 0, alTiro: "Al instante", pasos: [
    { espera: { horas: 0 }, objetivo: "Confirmar dirección antes del despacho", texto: "Gracias {nombre}! Soy {vendedora}, de {tienda} 😊 Ya nos llegó tu pedido de {producto}. Me revisas porfa que la dirección esté bien? Todavía alcanzamos a corregirla." },
  ] },
  { id: "viaje", nombre: "Pedido en viaje", parte: "El proveedor despacha", termina: "Llega", tipo: "servicio", habilidad: "avisos", canal: "whatsapp", prioridad: 0, alTiro: "Al despachar", boton: { texto: "Seguir mi envío", a: "envio" }, pasos: [
    { espera: { horas: 0 }, objetivo: "Entregar el seguimiento", texto: "Hola {nombre}! Buenas noticias: {producto} ya va en camino 🙌 Te voy contando cómo avanza y cualquier cosita me escribes." },
    { espera: { habiles: 6 }, objetivo: "Calmar cuando no hay movimientos", texto: "Hola {nombre}! Te cuento que {producto} sigue en viaje. Es normal que pasen unos días sin novedades en el seguimiento, así que tranqui. Cualquier duda me dices." },
    { espera: { habiles: 16 }, objetivo: "Avisar antes de que venza el plazo", texto: "Hola {nombre}! Te escribo antes de que te preocupes: {producto} se está demorando más de lo que esperábamos. Ya lo estamos viendo con el transportista y te aviso apenas sepa algo." },
  ] },
  { id: "entrega", nombre: "Entrega fallida", parte: "No había nadie en casa", termina: "Se coordina la entrega", tipo: "servicio", habilidad: "avisos", canal: "whatsapp", prioridad: 0, alTiro: "Al instante", boton: { texto: "Seguir mi envío", a: "envio" }, pasos: [
    { espera: { horas: 0 }, objetivo: "Coordinar el segundo intento", texto: "Hola {nombre}! Pasaron a dejarte {producto} y no encontraron a nadie. Cuándo hay alguien en la casa? Me cuentas y lo coordinamos." },
  ] },
  { id: "uso", nombre: "Llegó su pedido", parte: "El transportista marca que se entregó", termina: "Responde", tipo: "servicio", habilidad: "avisos", canal: "whatsapp", prioridad: 0, alTiro: "Apenas llega", pasos: [
    { espera: { horas: 0 }, objetivo: "Avisar que llegó", texto: "Hola {nombre}! Me aparece que ya te llegó {producto} 🙌 Lo recibiste bien? Si no lo tienes contigo o viene con algún problema, me avisas altiro y lo vemos." },
    { espera: { horas: 48 }, objetivo: "Ayudar a usarlo", texto: "Hola {nombre}! Cómo te ha ido con {producto}? Si tienes cualquier duda para usarlo me escribes y te ayudo 😊" },
  ] },
  { id: "resena", nombre: "Pedir reseña", parte: "Recibe el pedido y no hay reclamos", termina: "Deja su reseña", tipo: "venta", habilidad: "recompra", canal: "correo", prioridad: 6, alTiro: "Al recibirlo", pasos: [
    { espera: { horas: 14 * 24 }, objetivo: "Pedir una opinión honesta", texto: "Hola {nombre}! Cómo te ha ido con {producto}? Cuéntame la firme, buena o mala: a otras personas les sirve harto saberlo." },
  ] },
  { id: "recompra", nombre: "Recompra a tiempo", parte: "Está por acabársele", termina: "Compra o responde", tipo: "venta", habilidad: "recompra", canal: "whatsapp", prioridad: 4, alTiro: "Al acercarse la fecha", boton: { texto: "Pedir otra vez", a: "producto" }, pasos: [
    { espera: { horas: 0 }, objetivo: "Que no se quede sin producto", texto: "Hola {nombre}! Según mis cuentas, {producto} ya se te debe estar acabando. Te dejo listo el próximo?" },
  ] },
  { id: "stock", nombre: "Volvió el stock", parte: "Llega lo que pidió que le avisaran", termina: "Se envía", tipo: "venta", habilidad: "recuperar", canal: "correo", prioridad: 5, alTiro: "Al instante", boton: { texto: "Ver el producto", a: "producto" }, pasos: [
    { espera: { horas: 0 }, objetivo: "Avisar a quien lo pidió", texto: "Hola {nombre}! Volvió {producto} 🙌 Te aviso altiro porque nos pediste que te contáramos." },
  ] },
  { id: "dormido", nombre: "Clienta que no vuelve", parte: "Pasan 90 días sin comprar", termina: "Compra, responde o se deja en paz", tipo: "venta", habilidad: "recompra", canal: "correo", prioridad: 7, alTiro: "A los 90 días", pasos: [
    { espera: { horas: 0 }, objetivo: "Preguntar, no insistir", texto: "Hola {nombre}! Hace rato que no sabemos de ti. Te gustó {producto} o hay algo que podamos mejorar? Me sirve caleta que me cuentes." },
  ] },
];
/** A quien dejó su compra botada se le escribe siempre: el dueño decide cuándo y con qué texto, no si se envía. */
export const SIEMPRE: FlujoId[] = ["checkout", "carrito", "pago"];
export const flujo = (id: FlujoId) => FLUJOS.find((f) => f.id === id)!;

// ---------- Tiempos ----------
export function decirEspera(f: Flujo, e: Espera): string {
  if ("habiles" in e) return `Día hábil ${e.habiles}`;
  const h = e.horas;
  if (!h) return f.alTiro;
  if (h < 1 || h % 1) { const m = Math.round(h * 60); return `${m} minutos`; }
  return h >= 48 && h % 24 === 0 ? `${h / 24} días` : `${h} ${h === 1 ? "hora" : "horas"}`;
}
/** Los mensajes que valen hoy: los del dueño si los cambió, o los de fábrica. */
export function pasosDe(id: FlujoId, conf: Pick<Config, "planes">): Paso[] {
  const f = flujo(id);
  return (conf.planes?.[id] ?? f.pasos).map((p, i) => ({ ...p, cuando: decirEspera(f, p.espera), objetivo: f.pasos[i]?.objetivo ?? "Mensaje tuyo" }));
}

// ---------- Textos ----------
export interface Quien { persona: string; productoId: string }
const DATOS = ["nombre", "producto", "vendedora", "tienda"] as const, DE_REBAJA = ["descuento", "precio"] as const;
export const VARIABLES = DATOS, VARIABLES_REBAJA = [...DATOS, ...DE_REBAJA];

/** Los datos con que se completa un texto. Sin nombre conocido, el saludo queda sin él. */
export function datosDe(c: Quien, conf: Config, rebaja = 0): Record<string, string | undefined> {
  const p = producto(c.productoId);
  return {
    nombre: c.persona && c.persona !== "Sin nombre" ? c.persona.split(" ")[0] : undefined, producto: conArticulo(p), pelado: p.nombre, vendedora: conf.vendedora, tienda: TIENDA,
    ...(rebaja && { descuento: `${rebaja}%`, precio: pesos(p.precio * (1 - rebaja / 100)) }),
  };
}
export const completar = (texto: string, datos: Record<string, string | undefined>) =>
  (datos.nombre ? texto : texto.replace(/,?\s*\{nombre\}/, ""))
    // "tu {producto}" o "de {producto}" ya traen su palabra: ahí va sin artículo, para no decir "tu la base" ni "de el sérum".
    .replace(/(\b(?:de|del|a|al|el|la|un|una|tu|su|este|esta|mi) )\{producto\}/i, (t, antes) => (datos.pelado ? antes + datos.pelado : t))
    .replace(/\{(\w+)\}/g, (t, k) => datos[k] ?? t);
/** Cuánto se le puede rebajar en este mensaje. Cero si no lo pide, si no hay texto para eso o si las reglas no dejan. */
export const rebajaDe = (p: PasoPlan, c: Quien & { buscaPrecio?: boolean }, conf: Config) => (p.rebaja && c.buscaPrecio ? descuentoPosible(producto(c.productoId), conf) : 0);

// ---------- Revisión de lo que escribe el dueño ----------
export const MAX_PASOS = 4;
const MAX_HORAS = 45 * 24, MAX_HABILES = 30;
const orden = (e: Espera) => ("horas" in e ? e.horas : e.habiles * 33.6); // un día hábil son 1,4 días corridos
function revisarTexto(t: unknown, rebaja: boolean): string | null {
  if (typeof t !== "string") return "Falta el texto.";
  const x = t.trim(), usadas = [...x.matchAll(/\{([^{}]*)\}/g)].map((m) => m[1]);
  if (x.length < 30) return "El mensaje es muy corto.";
  if (x.length > 500) return "El mensaje es muy largo: máximo 500 letras.";
  const rara = usadas.find((v) => !(rebaja ? VARIABLES_REBAJA : DATOS as readonly string[]).includes(v));
  if (rara !== undefined) return `No existe el dato {${rara}}.`;
  if (/[{}]/.test(x.replace(/\{\w+\}/g, ""))) return "Hay una llave { } suelta.";
  if (new Set(usadas).size !== usadas.length) return "Usa cada dato una sola vez.";
  if (/^\{|\}$/.test(x)) return "El mensaje no puede empezar ni terminar con un dato: WhatsApp no lo aprueba.";
  if (/\}\s*\{/.test(x)) return "Pon alguna palabra entre un dato y otro.";
  if (/\n{3,}|\t| {4,}/.test(x)) return "Hay demasiados espacios seguidos.";
  if (rebaja && !usadas.includes("descuento")) return "El mensaje con rebaja debe decir {descuento}.";
  if (!rebaja && /\d\s*%|por ?ciento/i.test(x)) return "No escribas un porcentaje a mano: usa el mensaje con rebaja, que respeta tu margen.";
  return null;
}
/** Qué tiene de malo un plan, o null si se puede usar. */
export function revisarPlan(id: FlujoId, pasos: unknown): string | null {
  const f = flujo(id);
  if (!f) return "Ese seguimiento no existe.";
  if (!Array.isArray(pasos) || !pasos.length || pasos.length > MAX_PASOS) return `Debe tener entre 1 y ${MAX_PASOS} mensajes.`;
  let antes = -1;
  for (const [i, p] of (pasos as PasoPlan[]).entries()) {
    const cual = pasos.length > 1 ? `Mensaje ${i + 1}: ` : "", e = p?.espera as { horas?: unknown; habiles?: unknown } | undefined;
    if (!p || typeof p !== "object" || Object.keys(p).some((k) => !["espera", "texto", "rebaja"].includes(k)) || !e || typeof e !== "object" || Object.keys(e).length !== 1) return `${cual}no se entiende.`;
    const h = e.horas ?? e.habiles;
    if (typeof h !== "number" || !Number.isFinite(h) || h < 0 || ("horas" in e ? h > MAX_HORAS || !Number.isInteger(h * 60) : h > MAX_HABILES || h < 1 || !Number.isInteger(h))) return `${cual}revisa el tiempo. Lo máximo son 45 días.`;
    if (["pago", "checkout", "carrito"].includes(id) && "horas" in e && h < 0.25) return `${cual}espera al menos 15 minutos: la persona puede estar pagando todavía.`;
    if (orden(p.espera) < antes + (i ? 1 : 0)) return `${cual}tiene que salir al menos una hora después del anterior.`;
    antes = orden(p.espera);
    const mal = revisarTexto(p.texto, false) ?? (p.rebaja === undefined ? null : f.tipo !== "venta" ? "Un aviso de pedido no lleva rebaja." : revisarTexto(p.rebaja, true));
    if (mal) return cual + mal;
  }
  return null;
}
/** Con el tope semanal, cuántos mensajes de este plan alcanzan a salir. */
export const caben = (pasos: PasoPlan[], tope: number) => pasos.filter((p, i) => pasos.slice(0, i).filter((q) => orden(p.espera) - orden(q.espera) < 7 * 24).length < tope).length;
