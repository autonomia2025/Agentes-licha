// Conversación de demostración, sin modelo de lenguaje: reconoce intenciones con reglas simples.
// Al conectar un modelo cambia solo este archivo; las políticas quedan iguales.
import { decidir, descuentoPosible } from "./politicas.ts";
import { pesos, PRODUCTOS, producto } from "./datos.ts";
import type { Config, Producto, Tono } from "./tipos.ts";

export type Metodo = "V60" | "moka" | "prensa francesa" | "espresso" | "grano entero";
export interface Memoria {
  metodo?: Metodo; interes?: string; quiere?: string; esperando?: "metodo" | "comuna" | "pedido";
  descuentos: Record<string, number>; pidioRebaja?: boolean;
}
export interface Paso { texto: string; freno?: boolean }
export interface Respuesta {
  texto: string; pasos: Paso[]; productos: string[]; sugerencias: string[];
  agregar?: { id: string; molienda?: string }; memoria: Memoria; duda?: string;
}

export const SALUDO: Record<Tono, string> = {
  cercano: "¡Hola! ¿Buscas un café rico o quieres revisar un pedido?",
  formal: "Buenos días. ¿Desea asesoría para elegir un café o revisar un pedido?",
  experto: "Hola. Cuéntame qué cafetera usas y qué sabores te gustan, y afinamos tu elección.",
};
const RECOMIENDA: Record<Tono, string> = { cercano: "¡Te va a encantar", formal: "Le sugiero", experto: "Por perfil de taza, elegiría" };
export const MEMORIA_INICIAL: Memoria = { descuentos: {} };
export const limpiar = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

const MOLIENDA: Record<Metodo, string> = {
  V60: "molido medio", moka: "molido fino", "prensa francesa": "molido grueso", espresso: "molido extrafino", "grano entero": "en grano",
};
const METODOS: [RegExp, Metodo][] = [
  [/v60|filtro|goteo/, "V60"], [/moka|italiana/, "moka"], [/prensa/, "prensa francesa"],
  [/espresso|expreso/, "espresso"], [/grano|molinillo|muelo/, "grano entero"],
];
const ENVIOS: Record<string, string> = {
  santiago: "mañana", providencia: "mañana", nunoa: "mañana", "las condes": "mañana", maipu: "mañana",
  valparaiso: "en 2 días hábiles", "vina del mar": "en 2 días hábiles", concepcion: "en 3 días hábiles",
  temuco: "en 3 días hábiles", antofagasta: "en 4 días hábiles", "punta arenas": "en 6 días hábiles",
};
const esCafe = (p: Producto) => p.dibujo === "bolsa";

function nombrado(t: string): Producto | undefined {
  const exacto = PRODUCTOS.find((p) => t.includes(limpiar(p.nombre)));
  return exacto ?? PRODUCTOS.find((p) => {
    const n = limpiar(p.nombre);
    return n.split(" ").some((w) => w.length > 3 && !["cafetera", "prensa", "moka"].includes(w) && t.includes(w))
      || (/cafetera|comprar|quiero|precio|cuesta/.test(t) && ((p.id === "moka" && t.includes("moka")) || (p.id === "v60" && t.includes("v60")) || (p.id === "prensa" && t.includes("prensa"))));
  });
}

export function responder(entrada: string, previa: Memoria, c: Config): Respuesta {
  const t = limpiar(entrada);
  const m: Memoria = { ...previa, descuentos: { ...previa.descuentos } };
  const esperaba = m.esperando;
  m.esperando = undefined;
  const pasos: Paso[] = [];
  const listo = (texto: string, x: Partial<Respuesta> = {}): Respuesta =>
    ({ texto, pasos, productos: [], sugerencias: [], memoria: m, ...x });

  if (!c.activo) {
    pasos.push({ texto: "El agente está en pausa", freno: true });
    return listo("Ahora mismo te atiende el equipo. Déjanos tu mensaje y te respondemos pronto.");
  }

  const metodo = METODOS.find(([r]) => r.test(t))?.[1];
  const visto = nombrado(t);
  if (visto) m.interes = visto.id;

  if (/humano|una persona|hablar con alguien|ejecutiv/.test(t)) {
    pasos.push({ texto: "Pasó la conversación a una persona, con el resumen" });
    return listo("Claro. Le paso tu caso a una persona del equipo con todo lo que hablamos, para que no tengas que repetirlo.");
  }

  // Descuentos: primero la regla, después las palabras.
  const pedido = t.match(/(\d{1,3})\s*%/);
  if (pedido || /descuento|rebaja|caro|barat|promo|cupon/.test(t)) {
    const p = producto(m.interes ?? "huila");
    m.interes = p.id;
    const tope = descuentoPosible(p, c);
    if (pedido) {
      const d = decidir("crear_descuento", { producto: p, descuentoPedido: Number(pedido[1]) }, c);
      if (d.resultado === "rechazar") {
        pasos.push({ texto: `Regla: ${d.motivo}`, freno: true });
        if (!tope) return listo(`No puedo hacer un descuento en ${p.nombre}, pero sí ayudarte a encontrar algo que calce con tu presupuesto. ¿Cuánto te gustaría gastar?`, { sugerencias: ["Menos de $10.000"] });
      }
    }
    if (!m.pidioRebaja && !pedido) {
      m.pidioRebaja = true;
      const alt = PRODUCTOS.filter((q) => esCafe(q) === esCafe(p) && q.precio < p.precio && q.stock > 0).sort((a, b) => a.precio - b.precio)[0];
      if (alt) {
        pasos.push({ texto: "Buscó una alternativa antes de rebajar" });
        return listo(`Te entiendo. Si buscas gastar menos, ${alt.nombre} cuesta ${pesos(alt.precio)} y es muy rico. ¿Te sirve, o prefieres quedarte con ${p.nombre}?`, { productos: [alt.id], sugerencias: [`Prefiero ${p.nombre}`, "¿Y un descuento?"] });
      }
    }
    if (!tope) {
      pasos.push({ texto: p.excluidoDescuento ? "Regla: este producto no admite descuentos" : "Regla: no hay descuento posible", freno: true });
      return listo(`En ${p.nombre} no tengo descuento disponible, pero el envío es gratis sobre $19.900.`, { sugerencias: ["¿Cuánto demora el envío?"] });
    }
    const dado = pedido ? Math.min(Number(pedido[1]) || tope, tope) : tope;
    const d = decidir("crear_descuento", { producto: p, descuentoPedido: dado }, c);
    if (d.resultado === "aprobar") {
      pasos.push({ texto: `Pidió tu aprobación para un ${dado}%`, freno: true });
      return listo(`Déjame consultarlo con el equipo. Si lo aprueban, te confirmo un ${dado}% en ${p.nombre}.`);
    }
    m.descuentos[p.id] = dado;
    pasos.push({ texto: `Aplicó ${dado}%. ${d.motivo}` });
    return listo(`Lo que sí puedo hacer es un ${dado}% en ${p.nombre}: te queda en ${pesos(p.precio * (1 - dado / 100))}. ¿Lo agrego?`, { productos: [p.id], sugerencias: ["Sí, agrégalo", "¿Cuánto demora el envío?"] });
  }

  // Pedidos: sin identidad no hay datos.
  if (esperaba === "pedido" || /mi pedido|donde esta|seguimiento|no llega|1082/.test(t)) {
    if (/1082/.test(t) && /camila@ejemplo\.cl/.test(t)) {
      const d = decidir("consultar_pedido", { identidadVerificada: true }, c);
      if (d.resultado === "rechazar") {
        pasos.push({ texto: d.motivo, freno: true });
        return listo("Ahora no puedo revisar pedidos. Le paso tu consulta al equipo.");
      }
      pasos.push({ texto: "Verificó número y correo" }, { texto: "Consultó el despacho" });
      return listo("Lo encontré, Camila. Tu pedido se atrasó un día y quedó para el martes entre 10:00 y 14:00. ¿Te acomoda?", { sugerencias: ["Sí, gracias"] });
    }
    pasos.push({ texto: "No muestra datos sin verificar la identidad", freno: true });
    m.esperando = "pedido";
    return listo("Lo reviso. Para cuidar tus datos, dime el número de pedido y el correo con el que compraste.", { sugerencias: ["1082, camila@ejemplo.cl"] });
  }

  if (/devol|reembolso|cambio|roto|rota|fallad|dañad|danad/.test(t)) {
    pasos.push({ texto: "Ofrece un cambio antes que devolver el dinero" });
    m.esperando = "pedido";
    return listo("Lamento que no haya salido bien. Puedo enviarte uno nuevo o gestionar la devolución, como prefieras. Dime tu número de pedido y tu correo para empezar.");
  }

  // Envío
  const comuna = Object.keys(ENVIOS).find((k) => t.includes(k));
  if (comuna) {
    pasos.push({ texto: "Consultó plazos y tarifa de despacho" });
    return listo(`A ${comuna.replace("nunoa", "Ñuñoa").replace("vina", "viña").replace("maipu", "maipú").replace("valparaiso", "valparaíso").replace("concepcion", "concepción").replace(/(^|\s)(?!del|las)\S/g, (l) => l.toUpperCase())} llega ${ENVIOS[comuna]}. El envío cuesta desde $2.990 y es gratis sobre $19.900.`, { sugerencias: m.interes ? ["Sí, agrégalo"] : ["Ayúdame a elegir"] });
  }
  if (esperaba === "comuna" || /envio|despacho|demora|llega/.test(t)) {
    m.esperando = "comuna";
    return listo(esperaba === "comuna" ? "No reconozco esa comuna en esta demostración. Prueba con Ñuñoa, Concepción o Punta Arenas." : "Depende de dónde estés. ¿En qué comuna vives?", { sugerencias: ["Ñuñoa", "Concepción"] });
  }

  // Agregar: revisa que le sirva antes de vender.
  const agregar = (p: Producto): Respuesta => {
    if (p.stock <= 0) {
      pasos.push({ texto: "Sin stock: no lo vende", freno: true });
      return listo(`${p.nombre} está agotada. Mientras vuelve, la V60 es una buena alternativa.`, { productos: ["v60"] });
    }
    if (esCafe(p) && !m.metodo) {
      m.esperando = "metodo"; m.quiere = p.id;
      pasos.push({ texto: "Preguntó antes de vender, para evitar una devolución" });
      return listo(`¡Buena elección! Una cosa antes: ¿en qué lo preparas? Así te lo mando con la molienda correcta.`, { sugerencias: ["V60", "Moka", "Prensa francesa", "En grano"] });
    }
    const d = decidir("agregar_carrito", { confirmadoPorCliente: true }, c);
    if (d.resultado !== "permitir") {
      pasos.push({ texto: d.motivo, freno: true });
      return listo(d.resultado === "aprobar" ? "Lo dejo propuesto y el equipo lo confirma enseguida." : "Puedes agregarlo desde la página del producto.");
    }
    m.quiere = undefined; m.interes = p.id;
    const molienda = esCafe(p) ? MOLIENDA[m.metodo!] : undefined;
    pasos.push({ texto: molienda ? `Eligió ${molienda} para ${m.metodo}` : "Lo agregó al carrito" });
    const extra = esCafe(p) ? "taza" : "huila";
    return listo(`Listo, ${p.nombre}${molienda ? `, ${molienda},` : ""} está en tu carrito. ¿Lo acompañas con algo o lo dejamos así?`, { agregar: { id: p.id, molienda }, productos: [extra], sugerencias: ["Así está bien"] });
  };

  if (metodo) m.metodo = metodo;
  if (esperaba === "metodo" && metodo && m.quiere) return agregar(producto(m.quiere));
  if (/agreg|lo quiero|la quiero|lo compro|la compro|lo llevo|^si\b|^dale/.test(t) && m.interes) return agregar(producto(m.interes));

  if (/gracias|asi esta bien|eso es todo/.test(t)) {
    return listo("¡Gracias a ti! Cuando quieras, aquí estoy.");
  }

  // Recomendar
  const intenso = /intens|fuerte|chocolat|cuerpo|amarg/.test(t);
  const frutal = /frut|acid|citric/.test(t);
  const suave = /suave|floral|dulce|aromatic/.test(t);
  const presupuesto = /economic|menos de|presupuesto/.test(t);
  if (visto && !intenso && !frutal && !suave) {
    if (!c.habilidades.asesorar) return listo("Puedes ver todos los detalles en la página del producto.");
    pasos.push({ texto: "Consultó precio y stock" });
    if (visto.stock <= 0) return listo(`${visto.nombre} está agotada por ahora. La V60 hace un café más suave y sí está disponible.`, { productos: ["v60"], sugerencias: ["Quiero la V60"] });
    return listo(`${visto.nombre} cuesta ${pesos(visto.precio)}. ${visto.detalle}. ${visto.stock < 10 ? `Quedan ${visto.stock}.` : "Hay disponible."}`, { productos: [visto.id], sugerencias: ["Lo quiero", "¿Y un descuento?"] });
  }
  if (metodo || intenso || frutal || suave || presupuesto || /recom|ayud|elegir|no se|regal|cafe/.test(t)) {
    if (!c.habilidades.asesorar) {
      pasos.push({ texto: "La habilidad de asesorar está apagada", freno: true });
      return listo("Puedes ver todo el catálogo en la tienda. Si tienes una duda puntual, le aviso al equipo.");
    }
    if (!metodo && !intenso && !frutal && !suave && !presupuesto) {
      pasos.push({ texto: "Preguntó por su gusto antes de recomendar" });
      return listo("¡Te ayudo! ¿Cómo te gusta el café?", { sugerencias: ["Suave y dulce", "Intenso", "Frutal", "Algo económico"] });
    }
    const p = producto(frutal ? "guji" : intenso || presupuesto || metodo === "moka" || metodo === "espresso" ? "alerce" : "huila");
    m.interes = p.id;
    pasos.push({ texto: "Eligió según su gusto y el stock" });
    return listo(`${RECOMIENDA[c.tono]} ${p.nombre}${c.tono === "cercano" ? "! Es" : ":"} ${p.detalle.split(" · ")[0].toLowerCase()}, a ${pesos(p.precio)}.${m.metodo ? ` Para ${m.metodo} te lo enviaría ${MOLIENDA[m.metodo]}.` : ""}`, { productos: [p.id], sugerencias: ["Lo quiero", "Está un poco caro", "¿Cuánto demora el envío?"] });
  }
  if (/^(hola|buenas|hey)/.test(t)) return listo("¡Hola! ¿Buscas un café, una cafetera o quieres revisar un pedido?", { sugerencias: ["Ayúdame a elegir", "¿Dónde está mi pedido?"] });

  pasos.push({ texto: "No inventó: anotó la duda para el dueño", freno: true });
  return listo("Eso no lo sé con certeza y prefiero no inventar. Ya le pregunté al equipo. ¿Te ayudo con algo más?", { duda: entrada.slice(0, 140), sugerencias: ["Ayúdame a elegir"] });
}
