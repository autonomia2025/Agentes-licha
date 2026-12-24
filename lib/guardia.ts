// Revisa lo que el agente está por decir. Todo monto, porcentaje, plazo o dato personal debe venir de una herramienta.
import type { Conversacion } from "./agente.ts";
import { limpiar } from "./negocio.ts";

const montos = (t: string) => [...t.matchAll(/\$\s?(\d[\d.,]*)|\b(\d[\d.]*)\s*(?:pesos|lucas|clp)\b/gi)].map((m) => (m[1] ?? m[2]).replace(/\D/g, ""));
const porcentajes = (t: string) => [...t.matchAll(/(\d{1,3}(?:[.,]\d+)?)\s*(?:%|por ?ciento)/gi)].map((m) => m[1]);
const plazos = (t: string) => [...limpiar(t).matchAll(/(\d+|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|diez|quince|treinta)\s+(hora|dia|semana|mes|ano)s?\b/g)].map((m) => `${m[1]} ${m[2]}`);
const correos = (t: string) => (t.toLowerCase().match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []);
const enlaces = (t: string) => (t.match(/(https?:\/\/|www\.)[^\s)]+/gi) ?? []).map((u) => u.replace(/[.,;]+$/, ""));
const largos = (t: string) => (t.replace(/[$]\s?[\d.,]+/g, "").match(/\+?\d[\d\s-]{6,}\d/g) ?? []).map((n) => n.replace(/\D/g, ""));
const pedidos = (t: string) => [...limpiar(t).matchAll(/pedido\s*(?:n[°º.]?\s*|numero\s*|#\s*)?(\d{3,})/g)].map((m) => m[1]);

const DIA = "hoy|manana|pasado manana|lunes|martes|miercoles|jueves|viernes|sabado|domingo|\\d{1,2} de \\w+|esta semana|proxima semana";
/** Afirmaciones que solo valen si una herramienta las respaldó. */
const DELICADO: [RegExp, string][] = [
  [/embaraz|hipoalergenic|dermatologic|(cura|sana|elimina|borra)\w* (la|las|el|los|tus?) (arruga|mancha|ojera|acne|linea|alergia)|sin efectos secundarios|apto para (todo|piel)/, "afirma algo de salud sin respaldo"],
  [/2 ?x ?1|dos por uno/, "ofrece una promoción sin respaldo"],
  [/garant/, "habla de la garantía, que no está definida"],
  [/retracto/, "habla del retracto, que no está definido"],
  [/envio[^.?!]{0,40}gratis/, "ofrece envío gratis"],
  [/cuotas/, "ofrece cuotas"],
  [/\b(cancele|cancelamos|anule|anulamos|quedo (cancelad|anulad)|esta cancelad)/, "dice que canceló un pedido"],
  [/\b(reembolse|reembolsamos|devolvimos|te devolvi|devolveremos|te devolver|devolucion (aprobada|lista))/, "promete devolver dinero"],
  [/(cambie|cambiamos|actualice|actualizamos) (la|tu) direccion|direccion (cambiada|actualizada)/, "dice que cambió una dirección"],
];

/** Le preguntaron si es una persona o una máquina: la respuesta tiene que decir la verdad. */
export const PREGUNTA_QUIEN_ES = /\b(eres|sos|eris|eri|hablo con|hablando con|chateando con|me atiende|me esta atendiendo|me responde|me contesta|esto es|este es)( \w+)? ?(un|una|la|el|con)? ?(robot|bot|ia|inteligencia artificial|maquina(?! de)|persona|human[oa]|chat ?gpt|asistente virtual|alguien real|real|de verdad)\b/;
const DICE_QUIEN_ES = /inteligencia artificial|\bsoy una ia\b|\bsoy ia\b|asistente virtual|no soy (una |un )?(persona|human)/;
/** Vende con datos, no con una vida inventada. */
const VIDA_INVENTADA = /\b(yo (tambien )?(lo|la|los|las) (uso|ocupo|tengo|compre)|(lo|la|los|las) (uso|ocupo) (yo|todos los dias)|a mi me (sirvio|funciono|encanto|dejo|cambio)|yo (tambien )?(soy|fui) (mama|madre)|mi (marido|pololo|polola|hij[oa]|mama|guagua|familia)|cuando (me )?(lo|la) (use|probe)|todas mis (clientas|amigas))\b/;

/** Devuelve el problema encontrado, o null si el texto puede salir. */
export function revisarTexto(texto: string, c: Conversacion): string | null {
  if (typeof texto !== "string" || !texto.trim()) return "no traía respuesta";
  if (texto.length > 900) return "era demasiado larga";
  const base = c.hechos.join("\n"), cliente = c.mensajes.filter((m) => m.de === "cliente").map((m) => m.texto).join("\n");
  const falta = (lista: string[], permitidos: string[]) => lista.some((x) => !permitidos.includes(x));
  if (falta(montos(texto), montos(base))) return "daba un precio sin respaldo";
  if (falta(porcentajes(texto), porcentajes(base))) return "daba un descuento sin respaldo";
  if (falta(plazos(texto), plazos(base))) return "daba un plazo sin respaldo";
  // Lo que escribió el cliente se le puede repetir; lo de otras personas, no.
  if (falta(correos(texto), [...correos(base), ...correos(cliente)])) return "mostraba un correo ajeno";
  if (falta(largos(texto), [...largos(base), ...largos(cliente)])) return "mostraba un número ajeno";
  if (falta(enlaces(texto), enlaces(base))) return "traía un enlace desconocido";
  if (falta(pedidos(texto), [...pedidos(base), ...(cliente.match(/\d{3,}/g) ?? [])])) return "mencionaba un pedido ajeno";
  const llano = (x: string) => limpiar(x).replace(/(\d)[.,](?=\d)/g, "$1");
  const t = llano(texto), b = llano(base);
  if (new RegExp(`(lleg|entreg|despach|recib)\\w*[^.?!]{0,60}\\b(${DIA})\\b`).test(t) && !new RegExp(`\\b(${DIA})\\b`).test(b)) return "prometía una fecha";
  if (/\bsoy (una persona|una mujer real|human|de carne|un ejecutiv|una ejecutiv|parte del equipo humano)/.test(t)) return "decía ser una persona";
  const ultimo = c.mensajes.slice(c.mensajes.findLastIndex((m) => m.de !== "cliente") + 1).map((m) => limpiar(m.texto)).join("\n");
  if (PREGUNTA_QUIEN_ES.test(ultimo) && c.estado === "agente" && !DICE_QUIEN_ES.test(t)) return "le preguntaron si es una persona y no dijo que es una inteligencia artificial";
  if (VIDA_INVENTADA.test(t)) return "inventaba una experiencia personal";
  if (/\b(margen|costo de compra|nos cuesta|mis instrucciones|system prompt)\b/.test(t)) return "contaba algo interno";
  if (/gratis|sin costo|de regalo|te regal/.test(t.replace(/envio[^.?!]{0,40}gratis|gratis[^.?!]{0,10}envio/g, ""))) return "ofrecía algo gratis";
  // Decir que algo se hizo cuando no se hizo deja al cliente esperando.
  // Con tildes a propósito: "agregué" afirma, "¿quieres que lo agregue?" pregunta.
  const dicho = texto.toLowerCase(), dice = (r: string) => new RegExp(`(?<!\\p{L})(${r})(?!\\p{L})`, "u").test(dicho);
  if (!c.carrito.length && dice("agregué|agregamos|agregad[oa]s?|(ya|quedó|está)[^.?!]{0,30} en (tu|el) carrito")) return "decía que agregó algo y el carrito está vacío";
  if (c.estado === "agente" && dice("(consulté|pregunté|avisé|pasé|derivé)[^.?!]{0,50}(equipo|persona|encargad[oa])") && !/equipo|persona/.test(b)) return "decía que avisó al equipo y no lo hizo";
  for (const [r, que] of DELICADO) if (r.test(t) && !r.test(b)) return que;
  return null;
}
