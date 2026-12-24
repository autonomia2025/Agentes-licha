// Lo que el resto del código sabe de la tienda. Sale de la ficha en uso: la inventada, o la real cuando se carga.
import { EJEMPLO } from "./ficha-ejemplo.ts";
import type { Dato, Ficha } from "./ficha.ts";
import type { Config, Habilidad, Producto } from "./tipos.ts";

export const CONFIG_INICIAL: Config = {
  activo: true,
  tono: "cercano",
  autonomia: "controlado",
  descuentoMax: 10,
  margenMinimo: 30,
  maxMensajesSemana: 2,
  grupoControl: 20,
  habilidades: {
    asesorar: true, recuperar: true, pedidos: true, descuentos: true,
    devoluciones: true, avisos: true, recompra: true, mejoras: true,
  },
  vendedora: "Sofía",
  indicaciones: "",
  planes: {},
};

export const HABILIDADES: { id: Habilidad; nombre: string; detalle: string }[] = [
  { id: "asesorar", nombre: "Asesorar y recomendar", detalle: "Ayuda a elegir y revisa que el producto le sirva antes de vender." },
  { id: "recuperar", nombre: "Recuperar carritos", detalle: "A quien deja el carrito o el checkout botado le escribe siempre. Esto suma avisar cuando vuelve el stock." },
  { id: "descuentos", nombre: "Ofrecer descuentos", detalle: "Último recurso, siempre dentro de tu tope y tu margen." },
  { id: "pedidos", nombre: "Resolver pedidos", detalle: "Estados, cambios de dirección y cancelaciones." },
  { id: "avisos", nombre: "Avisar antes de que reclamen", detalle: "Detecta atrasos y le escribe al cliente primero." },
  { id: "devoluciones", nombre: "Cambios y devoluciones", detalle: "Ofrece un cambio primero; si no sirve, la devolución." },
  { id: "recompra", nombre: "Incentivar la recompra", detalle: "Calcula cuándo se le acaba y le escribe justo a tiempo." },
  { id: "mejoras", nombre: "Proponer mejoras", detalle: "Convierte las dudas repetidas en arreglos para la tienda." },
];

export let FICHA: Ficha = EJEMPLO;
export let TIENDA = EJEMPLO.nombre;
export let PRODUCTOS: Producto[] = EJEMPLO.productos;
export let PLAZOS = EJEMPLO.plazos;

/** Este sistema atiende una sola tienda: hay una ficha en uso a la vez. */
export function usarFicha(f: Ficha | null | undefined, informado: Record<string, string> = {}): void {
  const base = f ?? EJEMPLO;
  const de = (que: string, id: string) => informado[`${que}:${id}`]?.trim() || undefined;
  FICHA = { ...base, informacion: conInformado(base.informacion, informado), productos: base.productos.map((p) => ({ ...p, ...(de("vende", p.id) && { vende: de("vende", p.id) }), ...(base.productos.some((q) => q.id === de("combina", p.id)) && { combina: de("combina", p.id) }) })) };
  TIENDA = FICHA.nombre; PRODUCTOS = FICHA.productos; PLAZOS = FICHA.plazos;
}
/** Lo que el dueño escribió en el panel manda sobre la ficha. */
export const conInformado = (l: Dato[], informado: Record<string, string>): Dato[] => l.map((d) => (informado[d.tema]?.trim() ? { ...d, respuesta: informado[d.tema].trim() } : d));

/** El saludo, con el nombre de quien atiende. */
export const saludo = (c: Pick<Config, "tono" | "vendedora">) => FICHA.voz.saludo[c.tono].replace("{vendedora}", c.vendedora);

/** Un producto que no está en el catálogo se muestra con su nombre y nunca recibe descuento. */
export const producto = (id: string): Producto => PRODUCTOS.find((p) => p.id === id)
  ?? { id, nombre: id, detalle: "", precio: 0, costo: null, stock: 0, dibujo: "bolsa", color: "#8fa6b2", excluidoDescuento: true };
/** Sin dato de stock se vende: en dropshipping lo tiene el proveedor, y la tienda avisa si se agota. */
export const hay = (p: Producto) => p.stock === null || p.stock > 0;
/** Cómo lo pediría una persona: "la cafetera moka". */
export const conArticulo = (p: Producto) => (p.articulo ? `${p.articulo} ${p.nombre}` : p.nombre);

export const pesos = (n: number) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
export const numero = (n: number, d = 1) => n.toFixed(d).replace(".", ",");
