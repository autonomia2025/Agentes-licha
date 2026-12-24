// Datos ficticios de una tienda inventada. Se reemplazan al conectar la tienda real.
import type { Config, Contexto, Habilidad, Producto } from "./tipos.ts";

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

export const PRODUCTOS: Producto[] = [
  { id: "huila", nombre: "Huila", detalle: "Floral y dulce · 250 g", precio: 9990, costo: 5200, stock: 42, dibujo: "bolsa", color: "#e8501f" },
  { id: "alerce", nombre: "Mezcla Alerce", detalle: "Chocolate y nuez · 250 g", precio: 7990, costo: 4700, stock: 88, dibujo: "bolsa", color: "#1f6f8b" },
  { id: "guji", nombre: "Etiopía Guji", detalle: "Frutal y cítrico · 250 g", precio: 13990, costo: 9400, stock: 9, dibujo: "bolsa", color: "#d99a1c" },
  { id: "v60", nombre: "Cafetera V60", detalle: "Filtro, 1 a 4 tazas", precio: 16990, costo: 10200, stock: 15, dibujo: "v60", color: "#cfe3ea" },
  { id: "moka", nombre: "Cafetera moka", detalle: "Intenso, 3 tazas", precio: 24990, costo: 15900, stock: 11, dibujo: "moka", color: "#8fa6b2" },
  { id: "prensa", nombre: "Prensa francesa", detalle: "Con cuerpo, 600 ml", precio: 19990, costo: 12800, stock: 0, dibujo: "prensa", color: "#5a7683" },
  { id: "molino", nombre: "Molinillo manual", detalle: "Muelas de acero", precio: 39990, costo: 29500, stock: 6, dibujo: "molino", color: "#33505e", excluidoDescuento: true },
  { id: "taza", nombre: "Taza Alerce", detalle: "Cerámica, 280 ml", precio: 8990, costo: 3900, stock: 30, dibujo: "taza", color: "#f08a5d" },
];

export const producto = (id: string) => PRODUCTOS.find((p) => p.id === id)!;

/** Compras acumuladas por día desde el abandono, últimos 60 días. */
export const EXPERIMENTO = {
  agente: { personas: 1240, dias: [0, 74, 112, 138, 156, 169, 178, 186, 192, 197, 201, 204, 207, 209, 211] },
  control: { personas: 310, dias: [0, 9, 14, 18, 21, 23, 25, 27, 28, 29, 30, 31, 32, 33, 33] },
  margenPorPedido: 10460,
  costos: 158000,
};

export interface Pendiente {
  id: string; titulo: string; quien: string; detalle: string; sugerencia: string;
  aceptar: string; rechazar: string; hecho: string;
}
export const PENDIENTES: Pendiente[] = [
  { id: "p1", titulo: "Reembolso de $24.990", quien: "Valentina P. · pedido 1048", detalle: "La moka llegó con la válvula rota. Envió foto y no quiere cambio.", sugerencia: "Aprobar: está en plazo y la foto muestra la falla.", aceptar: "Aprobar", rechazar: "Rechazar", hecho: "Reembolso aprobado" },
  { id: "p2", titulo: "Devolución fuera de plazo", quien: "Rodrigo T. · pedido 991", detalle: "Quiere devolver una V60 sin uso, 4 días después del plazo.", sugerencia: "Ofrecer cambio: ha comprado 6 veces.", aceptar: "Ofrecer cambio", rechazar: "Rechazar", hecho: "Cambio ofrecido" },
  { id: "p3", titulo: "No sé qué responder", quien: "3 compradores preguntaron", detalle: "¿El molinillo tiene repuestos? No aparece en la tienda.", sugerencia: "Si confirmas que sí, lo usaré desde ahora.", aceptar: "Sí tiene", rechazar: "No tiene", hecho: "Respuesta aprendida" },
];

export const ACTIVIDAD = [
  { hora: "11:42", texto: "Avisó a Camila R. que su pedido se atrasó, antes de que preguntara", tipo: "aviso" },
  { hora: "11:36", texto: "Evitó una devolución: el café molido fino no servía para su prensa", tipo: "cuidado" },
  { hora: "11:20", texto: "No le escribió a Pablo S.: tiene un reclamo abierto", tipo: "freno" },
  { hora: "11:04", texto: "Vendió Huila y una V60 a Martín S. sin descuento", tipo: "venta" },
  { hora: "10:51", texto: "Le recordó a Daniela M. que su café se acaba esta semana", tipo: "venta" },
] as { hora: string; texto: string; tipo: "aviso" | "cuidado" | "freno" | "venta" }[];

export interface Mensaje { de: "cliente" | "agente" | "tu"; texto: string }
export interface Chat {
  id: string; nombre: string; canal: "WhatsApp" | "Web" | "Correo" | "Instagram"; hora: string;
  estado: "ia" | "atencion" | "resuelta"; tema: string; mensajes: Mensaje[];
  pasos: string[]; ficha: { compras: number; gastado: number; desde: string; notas: string[] };
}
export const CHATS: Chat[] = [
  {
    id: "c1", nombre: "Camila R.", canal: "WhatsApp", hora: "11:42", estado: "ia", tema: "Pedido 1082 con atraso",
    mensajes: [
      { de: "agente", texto: "Hola, Camila. Tu pedido 1082 se atrasó un día en el despacho: ahora llega el lunes. Quería avisarte yo antes de que lo notaras." },
      { de: "cliente", texto: "uy, gracias por avisar! el lunes no estoy en la casa :(" },
      { de: "agente", texto: "Sin problema. ¿Prefieres que lo entreguen el martes, o lo dejamos en un punto de retiro cerca de ti?" },
      { de: "cliente", texto: "El martes perfecto" },
      { de: "agente", texto: "Listo, quedó para el martes entre 10:00 y 14:00. Te aviso cuando salga." },
    ],
    pasos: ["Vio que el transportista marcó un atraso", "Avisó antes de que ella preguntara", "Reprogramó la entrega para el martes", "Pausó los mensajes de venta hasta que lo reciba"],
    ficha: { compras: 5, gastado: 86450, desde: "marzo", notas: ["Prepara en V60", "Prefiere cafés florales"] },
  },
  {
    id: "c2", nombre: "Valentina P.", canal: "Correo", hora: "11:30", estado: "atencion", tema: "Moka con falla",
    mensajes: [
      { de: "cliente", texto: "La moka me llegó con la válvula rota. Adjunto foto. Quiero que me devuelvan la plata." },
      { de: "agente", texto: "Lo siento mucho, Valentina. En la foto se ve la falla. Puedo enviarte una nueva hoy mismo, sin costo, o pedir la devolución de tu dinero. ¿Qué prefieres?" },
      { de: "cliente", texto: "La devolución, por favor" },
      { de: "agente", texto: "De acuerdo. Ya lo pedí y una persona del equipo lo va a confirmar. Te escribo apenas esté." },
    ],
    pasos: ["Verificó el pedido 1048 y su correo", "Revisó la foto: válvula rota", "Ofreció un cambio primero", "Pidió tu aprobación para devolver $24.990"],
    ficha: { compras: 1, gastado: 24990, desde: "diciembre", notas: ["Primera compra", "Reclamo abierto"] },
  },
  {
    id: "c3", nombre: "Martín S.", canal: "Web", hora: "11:04", estado: "resuelta", tema: "Compró Huila y V60",
    mensajes: [
      { de: "cliente", texto: "quiero empezar a tomar café bueno pero no cacho nada jaja" },
      { de: "agente", texto: "¡Buen comienzo! ¿Te gusta más suave y aromático, o intenso y con cuerpo?" },
      { de: "cliente", texto: "suave" },
      { de: "agente", texto: "Entonces una V60 con Huila molido medio. Son $26.980 y con eso ya puedes prepararlo en casa." },
      { de: "cliente", texto: "dale, lo compro" },
    ],
    pasos: ["Entendió que era principiante", "Eligió productos con stock", "Ajustó la molienda a la V60", "Cerró sin ofrecer descuento"],
    ficha: { compras: 1, gastado: 26980, desde: "diciembre", notas: ["Principiante", "Le gusta suave"] },
  },
  {
    id: "c4", nombre: "Daniela M.", canal: "Instagram", hora: "10:51", estado: "resuelta", tema: "Repuso su café",
    mensajes: [
      { de: "agente", texto: "Hola, Daniela. Por lo que sueles tomar, tu Mezcla Alerce debería acabarse esta semana. ¿Te mando lo mismo?" },
      { de: "cliente", texto: "jajaja justo me queda para mañana. sí!" },
      { de: "agente", texto: "Te dejé el carrito listo con dos bolsas, molidas para moka. Solo falta pagar." },
      { de: "cliente", texto: "Muchas gracias!" },
    ],
    pasos: ["Calculó que compra cada 24 días", "Escribió con permiso y en horario", "Preparó el carrito con su molienda"],
    ficha: { compras: 9, gastado: 142300, desde: "enero", notas: ["Prepara en moka", "Compra cada 24 días"] },
  },
];

export interface Oportunidad {
  id: string; nombre: string; productoId: string; motivo: string; pista: string;
  plan: string; canal: string; contexto: Contexto; usaDescuento?: boolean;
}
export const OPORTUNIDADES: Oportunidad[] = [
  { id: "o1", nombre: "Ignacia V.", productoId: "v60", motivo: "Duda del producto", pista: "Volvió 3 veces a leer las medidas", plan: "Explicar qué filtros usa y cuántas tazas rinde", canal: "WhatsApp", contexto: { consentimiento: true, mensajesEstaSemana: 0, hora: 11 } },
  { id: "o2", nombre: "Tomás L.", productoId: "huila", motivo: "Costo de envío", pista: "Se fue al ver el despacho", plan: "Mostrarle que con dos bolsas el envío es gratis", canal: "Correo", contexto: { consentimiento: true, mensajesEstaSemana: 1, hora: 11 } },
  { id: "o3", nombre: "Pablo S.", productoId: "moka", motivo: "Precio", pista: "Comparó con otra moka más barata", plan: "Esperar a que se resuelva su reclamo", canal: "WhatsApp", contexto: { consentimiento: true, reclamoAbierto: true, hora: 11 } },
  { id: "o4", nombre: "Francisca A.", productoId: "alerce", motivo: "Precio", pista: "Preguntó dos veces por promociones", plan: "Ofrecer un descuento pequeño, con vencimiento", canal: "WhatsApp", contexto: { consentimiento: true, mensajesEstaSemana: 1, hora: 11 }, usaDescuento: true },
  { id: "o5", nombre: "Visitante", productoId: "taza", motivo: "Desconocido", pista: "No dejó datos de contacto", plan: "Ayudarle si vuelve a la tienda", canal: "Ninguno", contexto: { consentimiento: false, hora: 11 } },
  { id: "o6", nombre: "Joaquín B.", productoId: "molino", motivo: "Duda del producto", pista: "Quedó en el grupo de comparación", plan: "No escribirle, para poder medir", canal: "WhatsApp", contexto: { consentimiento: true, enGrupoControl: true, hora: 11 } },
];

export type EstadoPedido = "preparando" | "camino" | "atrasado" | "entregado" | "cambio";
export const PEDIDOS: { id: string; nombre: string; total: number; estado: EstadoPedido; detalle: string; accion: string }[] = [
  { id: "1082", nombre: "Camila R.", total: 23980, estado: "atrasado", detalle: "Llega el martes, no el viernes", accion: "El agente avisó y reprogramó" },
  { id: "1081", nombre: "Martín S.", total: 26980, estado: "preparando", detalle: "Sale hoy en la tarde", accion: "Le enviará una guía para su primera V60" },
  { id: "1079", nombre: "Sofía N.", total: 13990, estado: "camino", detalle: "Llega hoy", accion: "Sin novedades" },
  { id: "1074", nombre: "Andrés K.", total: 17980, estado: "cambio", detalle: "Molienda equivocada", accion: "Cambió la bolsa en vez de devolver el dinero" },
  { id: "1070", nombre: "Daniela M.", total: 15980, estado: "entregado", detalle: "Entregado el martes", accion: "Le preguntará cómo le quedó el café" },
  { id: "1066", nombre: "Lucas F.", total: 32970, estado: "entregado", detalle: "Entregado el lunes", accion: "Calificó con 5 y dejó una reseña" },
];

export const CLIENTES = [
  { nombre: "Daniela M.", compras: 9, gastado: 142300, cada: 24, quedan: 1, producto: "Mezcla Alerce", animo: "Contenta" },
  { nombre: "Rodrigo T.", compras: 6, gastado: 98400, cada: 30, quedan: 4, producto: "Huila", animo: "Con un cambio en curso" },
  { nombre: "Camila R.", compras: 5, gastado: 86450, cada: 21, quedan: 9, producto: "Huila", animo: "Tranquila tras el atraso" },
  { nombre: "Lucas F.", compras: 4, gastado: 71900, cada: 28, quedan: 18, producto: "Etiopía Guji", animo: "Contento" },
  { nombre: "Sofía N.", compras: 3, gastado: 41970, cada: 35, quedan: 35, producto: "Etiopía Guji", animo: "Espera su pedido" },
];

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
