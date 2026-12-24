// Lo que la tienda informa a sus clientes. Si algo no está definido va en null: el agente no lo inventa y le pregunta al equipo.
import { PRODUCTOS } from "./datos.ts";
import { PLAZOS } from "./tienda.ts";
import type { Producto } from "./tipos.ts";

export const limpiar = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export type Tema = "envio" | "plazo" | "garantia" | "devolucion" | "pagos" | "boleta";
export const INFORMACION: Record<Tema, string | null> = {
  envio: "El envío cuesta desde $2.990 y es gratis sobre $19.900.",
  plazo: `Los pedidos vienen del extranjero y llegan en un máximo de ${PLAZOS.total} días hábiles desde el pago.`,
  garantia: null,
  devolucion: null,
  pagos: null,
  boleta: null,
};
const RECONOCE: [Tema, RegExp][] = [
  ["garantia", /garant/], ["devolucion", /retracto|arrepent|plazo.*(devol|cambi)|(devol|cambi).*(plazo|dias)|politica.*(devol|cambi)|puedo (devolver|cambiar)/],
  ["pagos", /cuotas|transferencia|webpay|tarjeta|(medios?|formas?|como).*pag/], ["boleta", /boleta|factura/],
  ["plazo", /demora|tarda|cuando (me )?lleg|cuanto.*lleg|llega/], ["envio", /envio|despacho|costo.*mandar/],
];

/** Una respuesta que el equipo ya dio y que el agente puede repetir. */
export interface Saber { id: string; pregunta: string; respuesta: string }

const VACIAS = new Set("para como cual cuales donde cuando tiene tienen esta este esto estos estas hola quiero saber puedo pueden hacen algo sobre porque desde hasta mucho buenas gracias favor quisiera ustedes trae viene".split(" "));
const raices = (t: string) => new Set(limpiar(t).split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !VACIAS.has(w)).map((w) => w.slice(0, 5)));

/** Productos nombrados en un texto, del más claro al menos claro. */
export function nombrados(texto: string): Producto[] {
  const t = limpiar(texto);
  const exactos = PRODUCTOS.filter((p) => t.includes(limpiar(p.nombre)));
  if (exactos.length) return exactos;
  return PRODUCTOS.filter((p) => limpiar(p.nombre).split(" ").some((w) => w.length > 3 && !["cafetera", "prensa", "moka", "manual", "mezcla"].includes(w) && t.includes(w))
    || (/cafetera|comprar|quiero|precio|cuesta|vale|garant|stock|descuento|rebaja|agrega|\d ?%/.test(`${t} ${texto}`) && !new RegExp(`(para|molid\\S*|molienda) (en )?(la |una |mi )?${p.id}`).test(t) && ["moka", "v60", "prensa"].includes(p.id) && t.includes(p.id)));
}

const parecidas = (a: string, b: string) => {
  // Lo que vale para un producto no vale para otro.
  if (nombrados(a).map((p) => p.id).sort().join() !== nombrados(b).map((p) => p.id).sort().join()) return false;
  const x = raices(a), y = raices(b), comunes = [...x].filter((w) => y.has(w)).length;
  return comunes > 0 && comunes / Math.max(x.size, y.size) >= 0.6;
};

/** Busca primero en lo que la tienda informa y después en lo que el equipo ya respondió. */
export function consultar(pregunta: string, saber: Saber[]): { respuesta: string | null; tema?: Tema } {
  const t = limpiar(pregunta);
  const aprendida = saber.find((s) => parecidas(pregunta, s.pregunta));
  if (aprendida) return { respuesta: aprendida.respuesta };
  const temas = RECONOCE.filter(([, r]) => r.test(t)).map(([x]) => x);
  if (!temas.length) return { respuesta: null };
  const falta = temas.find((x) => !INFORMACION[x]);
  if (falta) return { respuesta: null, tema: falta };
  // Costo y plazo se preguntan juntos: se responden juntos.
  return { respuesta: [INFORMACION.plazo, INFORMACION.envio].join(" "), tema: temas[0] };
}
