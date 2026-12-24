// Datos ficticios de una tienda inventada. Se reemplazan al conectar la tienda real.
import type { Config, Habilidad, Producto } from "./tipos.ts";

export const TIENDA = "Tostaduría Alerce";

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
};

export const HABILIDADES: { id: Habilidad; nombre: string; detalle: string }[] = [
  { id: "asesorar", nombre: "Asesorar y recomendar", detalle: "Ayuda a elegir y revisa que el producto le sirva antes de vender." },
  { id: "recuperar", nombre: "Recuperar carritos", detalle: "Entiende por qué no compró y escribe solo si tiene sentido." },
  { id: "descuentos", nombre: "Ofrecer descuentos", detalle: "Último recurso, siempre dentro de tu tope y tu margen." },
  { id: "pedidos", nombre: "Resolver pedidos", detalle: "Estados, cambios de dirección y cancelaciones." },
  { id: "avisos", nombre: "Avisar antes de que reclamen", detalle: "Detecta atrasos y le escribe al cliente primero." },
  { id: "devoluciones", nombre: "Cambios y devoluciones", detalle: "Ofrece un cambio primero; si no sirve, la devolución." },
  { id: "recompra", nombre: "Incentivar la recompra", detalle: "Calcula cuándo se le acaba y le escribe justo a tiempo." },
  { id: "mejoras", nombre: "Proponer mejoras", detalle: "Convierte las dudas repetidas en arreglos para la tienda." },
];

const MOLIENDA: Producto["antes"] = { pregunta: "¿En qué lo preparas? Así te lo mando con la molienda correcta.", opciones: [
  { nombre: "V60", reconoce: "v60|filtro|goteo", detalle: "molido medio" }, { nombre: "Moka", reconoce: "moka|italiana", detalle: "molido fino" },
  { nombre: "Prensa francesa", reconoce: "prensa", detalle: "molido grueso" }, { nombre: "Espresso", reconoce: "espresso|expreso", detalle: "molido extrafino" },
  { nombre: "En grano", reconoce: "grano|molinillo|muelo", detalle: "en grano" },
] };

export const PRODUCTOS: Producto[] = [
  { id: "huila", nombre: "Huila", detalle: "Floral y dulce · 250 g", precio: 9990, costo: 5200, stock: 42, dibujo: "bolsa", color: "#e8501f", dura: 24, antes: MOLIENDA },
  { id: "alerce", nombre: "Mezcla Alerce", detalle: "Chocolate y nuez · 250 g", precio: 7990, costo: 4700, stock: 88, dibujo: "bolsa", color: "#1f6f8b", dura: 24, antes: MOLIENDA },
  { id: "guji", nombre: "Etiopía Guji", detalle: "Frutal y cítrico · 250 g", precio: 13990, costo: 9400, stock: 9, dibujo: "bolsa", color: "#d99a1c", dura: 24, antes: MOLIENDA },
  { id: "v60", nombre: "Cafetera V60", detalle: "Filtro, 1 a 4 tazas", precio: 16990, costo: 10200, stock: 15, dibujo: "v60", color: "#cfe3ea" },
  { id: "moka", nombre: "Cafetera moka", detalle: "Intenso, 3 tazas", precio: 24990, costo: 15900, stock: 11, dibujo: "moka", color: "#8fa6b2" },
  { id: "prensa", nombre: "Prensa francesa", detalle: "Con cuerpo, 600 ml", precio: 19990, costo: 12800, stock: 0, dibujo: "prensa", color: "#5a7683" },
  { id: "molino", nombre: "Molinillo manual", detalle: "Muelas de acero", precio: 39990, costo: 29500, stock: 6, dibujo: "molino", color: "#33505e", excluidoDescuento: true },
  { id: "taza", nombre: "Taza Alerce", detalle: "Cerámica, 280 ml", precio: 8990, costo: 3900, stock: 30, dibujo: "taza", color: "#f08a5d" },
];

/** Un producto que no está en el catálogo se muestra con su nombre y nunca recibe descuento. */
export const producto = (id: string): Producto => PRODUCTOS.find((p) => p.id === id)
  ?? { id, nombre: id, detalle: "", precio: 0, costo: 0, stock: 0, dibujo: "bolsa", color: "#8fa6b2", excluidoDescuento: true };

/** Compras acumuladas por día desde el abandono, últimos 60 días. */
export const EXPERIMENTO = {
  agente: { personas: 1240, dias: [0, 74, 112, 138, 156, 169, 178, 186, 192, 197, 201, 204, 207, 209, 211] },
  control: { personas: 310, dias: [0, 9, 14, 18, 21, 23, 25, 27, 28, 29, 30, 31, 32, 33, 33] },
  margenPorPedido: 10460,
  costos: 158000,
};

export interface Mejora {
  id: string; titulo: string; veces: number; cita: string; antes: string; despues: string; efecto: string;
}
export const MEJORAS: Mejora[] = [
  { id: "m1", titulo: "Decir para qué cafetera sirve cada molienda", veces: 31, cita: "Compré fino y no me sirve para la prensa", antes: "Molido fino, medio o grueso.", despues: "Fino para moka, medio para V60 y grueso para prensa francesa.", efecto: "Es el motivo de 4 de cada 10 cambios" },
  { id: "m2", titulo: "Mostrar el costo de envío antes del pago", veces: 24, cita: "El despacho me salió casi lo mismo que el café", antes: "El envío se calcula al pagar.", despues: "Envío desde $2.990. Gratis sobre $19.900.", efecto: "Aparece en 1 de cada 5 carritos abandonados" },
  { id: "m3", titulo: "Reponer la prensa francesa", veces: 17, cita: "¿Cuándo vuelve la prensa?", antes: "Agotado.", despues: "Vuelve pronto. Déjanos tu correo y te avisamos.", efecto: "Pidieron que les avisemos" },
];

export const CONEXIONES = [
  { nombre: "Shopify", detalle: "Catálogo, pedidos y clientes", estado: "Falta conectar" },
  { nombre: "WhatsApp", detalle: "Atención y seguimiento", estado: "Falta conectar" },
  { nombre: "Correo", detalle: "Atención y seguimiento", estado: "Falta conectar" },
  { nombre: "Instagram", detalle: "Mensajes directos", estado: "Falta conectar" },
  { nombre: "ChatGPT y Google", detalle: "Que otras IA encuentren y recomienden tus productos", estado: "Por confirmar en Chile" },
];

export const pesos = (n: number) => (n < 0 ? "-$" : "$") + Math.abs(Math.round(n)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
export const numero = (n: number, d = 1) => n.toFixed(d).replace(".", ",");
