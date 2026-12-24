// Lo que la tienda informa a sus clientes sale de su ficha. Si algo no está definido va en null: el agente no lo inventa y le pregunta al equipo.
import { FICHA, PRODUCTOS } from "./datos.ts";
import type { Producto } from "./tipos.ts";

export const limpiar = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Una respuesta que el equipo ya dio y que el agente puede repetir. */
export interface Saber { id: string; pregunta: string; respuesta: string }

const VACIAS = new Set("para como cual cuales donde cuando tiene tienen esta este esto estos estas hola quiero saber puedo pueden hacen algo sobre porque desde hasta mucho buenas gracias favor quisiera ustedes trae viene".split(" "));
const raices = (t: string) => new Set(limpiar(t).split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !VACIAS.has(w)).map((w) => w.slice(0, 5)));

/** Productos nombrados en un texto, del más claro al menos claro. */
export function nombrados(texto: string): Producto[] {
  const t = limpiar(texto);
  const exactos = PRODUCTOS.filter((p) => t.includes(limpiar(p.nombre)));
  if (exactos.length) return exactos;
  const conCompra = /cafetera|comprar|quiero|precio|cuesta|vale|garant|stock|descuento|rebaja|agrega|\d ?%/.test(`${t} ${texto}`);
  return PRODUCTOS.filter((p) => (p.reconoce ? new RegExp(p.reconoce).test(t) : limpiar(p.nombre).split(" ").some((w) => w.length > 3 && !FICHA.comunes.includes(w) && t.includes(w)))
    || (p.ambiguo && conCompra && t.includes(p.id) && !new RegExp(`(para|molid\\S*|molienda) (en )?(la |una |mi )?${p.id}`).test(t)));
}

const parecidas = (a: string, b: string) => {
  // Lo que vale para un producto no vale para otro.
  if (nombrados(a).map((p) => p.id).sort().join() !== nombrados(b).map((p) => p.id).sort().join()) return false;
  const x = raices(a), y = raices(b), comunes = [...x].filter((w) => y.has(w)).length;
  return comunes > 0 && comunes / Math.max(x.size, y.size) >= 0.6;
};

/** Busca primero en lo que la tienda informa y después en lo que el equipo ya respondió. */
/** Preguntas de salud: solo se responde con lo que la tienda publicó sobre eso o lo que contestó el equipo. */
export const SALUD = /embaraz|lactan|amamant|alerg|(piel|ojos?) sensible|rosacea|dermatit|medicament|tratamiento|lentes de contacto|ingrediente/;
const DELICADA = /embaraz|lactan|amamant|alerg|dermatit|medicament|tratamiento/;

export function consultar(pregunta: string, saber: Saber[]): { respuesta: string | null; tema?: string } {
  const t = limpiar(pregunta);
  const aprendida = saber.find((s) => parecidas(pregunta, s.pregunta));
  if (aprendida) return { respuesta: aprendida.respuesta };
  const salud = SALUD.test(t);
  const temas = DELICADA.test(t) ? [] : FICHA.informacion.filter((x) => (!salud || x.salud) && new RegExp(x.reconoce).test(t));
  if (!temas.length) return { respuesta: null };
  const falta = temas.find((x) => !x.respuesta);
  if (falta) return { respuesta: null, tema: falta.tema };
  // Costo y plazo se preguntan juntos: se responden juntos.
  const juntos = ["plazo", "envio"], entrega = temas.some((x) => juntos.includes(x.tema));
  const lista = [...temas.filter((x) => !juntos.includes(x.tema)), ...(entrega ? FICHA.informacion.filter((x) => juntos.includes(x.tema)) : [])];
  return { respuesta: lista.map((x) => x.respuesta).filter(Boolean).slice(0, 3).join(" "), tema: temas[0].tema };
}
