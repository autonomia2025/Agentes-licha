// Todo lo que el agente puede hacer. Cada herramienta revisa los datos y pasa por lib/politicas.ts:
// da lo mismo qué diga el cliente o qué invente la IA, aquí se decide con hechos.
import type { Conversacion, Efecto, Ficha, Freno, Mundo, NuevaSolicitud, PasoAgente } from "./agente.ts";
import { hay, pesos, producto, PRODUCTOS } from "./datos.ts";
import { consultar, limpiar, nombrados } from "./negocio.ts";
import { decidir, descuentoPosible } from "./politicas.ts";
import type { Decision, Producto } from "./tipos.ts";

export interface Mesa { conv: Conversacion; mundo: Mundo; entrada: string; pasos: PasoAgente[]; efectos: Efecto[] }
/** `texto` es lo único que ve la IA: nunca lleva costos, márgenes ni datos de otra persona. */
export interface Resultado { ok: boolean; texto: string; productos?: string[]; falta?: "opcion" | "confirmar" | "identidad" | "alternativa" | "aprobacion"; ficha?: Ficha; monto?: number }
interface Herramienta { para: string; campos: Record<string, boolean>; usar: (m: Mesa, d: Record<string, string>) => Resultado | Promise<Resultado> }

const MAX_INTENTOS = 4;
const no = (texto: string, x: Partial<Resultado> = {}): Resultado => ({ ok: false, texto, ...x });
const si = (texto: string, x: Partial<Resultado> = {}): Resultado => ({ ok: true, texto, ...x });
const paso = (m: Mesa, texto: string, freno?: boolean) => { if (!m.pasos.some((p) => p.texto === texto)) m.pasos.push({ texto, ...(freno && { freno }) }); };
const hallar = (x: string): Producto | undefined => PRODUCTOS.find((p) => p.id === limpiar(x)) ?? nombrados(x)[0];
export const precioCon = (p: Producto, descuento = 0) => Math.round(p.precio * (1 - descuento / 100));
/** Lo que escribió el cliente. Por correo, su dirección también vale: la respuesta solo le llega a esa casilla. */
const dichoPorCliente = (m: Mesa) => [...m.conv.mensajes.filter((x) => x.de === "cliente").map((x) => x.texto.toLowerCase()), m.conv.canal === "correo" ? m.conv.contacto.correo ?? "" : ""].join("\n");

const AFIRMA = new Set("si dale ok okey ya claro confirmo confirmado correcto perfecto bueno obvio acepto listo adelante hazlo cancelalo cancela cancelar cambiala cambialo quiero puedes por favor gracias esta bien de acuerdo una eso es asi lo la el pedido escribeme agregalo agregala devolucion porfa sipo".split(" "));
const PARTE = /^(si|dale|ok|okey|ya|claro|confirm|correcto|perfecto|bueno|obvio|acepto|listo|adelante|hazlo|de acuerdo|esta bien|sipo)/;
/** Un "sí" claro y sin condiciones. "Si no llega mañana, cancela" no es un sí. */
export function afirma(t: string): boolean {
  const palabras = limpiar(t).split(/[^a-z0-9]+/).filter(Boolean);
  return palabras.length > 0 && palabras.length <= 8 && PARTE.test(palabras.join(" ")) && palabras.every((p) => AFIRMA.has(p));
}

/** Lo delicado se hace en dos pasos: el agente pregunta y el cliente responde que sí en su mensaje siguiente. La IA no puede confirmar por él. */
function confirmado(m: Mesa, accion: string, clave: string): boolean {
  const p = m.conv.porConfirmar;
  if (p?.accion === accion && p.clave === clave && p.turno === m.conv.turno - 1 && afirma(m.entrada)) { m.conv.porConfirmar = undefined; return true; }
  m.conv.porConfirmar = { accion, clave, turno: m.conv.turno };
  return false;
}

function pedir(m: Mesa, s: NuevaSolicitud, d: Decision) {
  m.efectos.push({ tipo: "solicitud", solicitud: s });
  paso(m, d.resultado === "permitir" ? s.detalle : `Te lo consultó: ${d.motivo.charAt(0).toLowerCase()}${d.motivo.slice(1)}`, d.resultado !== "permitir");
}

/** Le cuenta a la tienda lo que hay en el carrito. Con la tienda real lo informará Shopify. */
export function avisarCarrito(c: Conversacion, ahora: number): Efecto {
  return { tipo: "evento", tema: "carts/update", datos: { token: `chat-${c.id}`, updated_at: new Date(ahora).toISOString(), line_items: c.carrito.map((i) => { const p = producto(i.id); return { sku: p.id, title: p.nombre, quantity: i.n, price: String(precioCon(p, c.descuentos[i.id])) }; }) } };
}
function avisarContacto(m: Mesa) {
  const c = m.conv;
  if (!c.contacto.correo && !c.contacto.telefono && !c.verificado) return;
  m.efectos.push({ tipo: "evento", tema: "chat/contacto", datos: {
    email: c.contacto.correo, phone: c.contacto.telefono, nombre: c.contacto.nombre, persona: c.verificado, cart_token: c.carrito.length ? `chat-${c.id}` : undefined,
    permisos: c.permisos, busca_precio: !!c.buscaPrecio, updated_at: new Date(m.mundo.ahora).toISOString(),
  } });
}
const reclamar = (m: Mesa) => {
  if (!m.conv.verificado || m.conv.reclamo) return;
  m.conv.reclamo = true;
  m.efectos.push({ tipo: "evento", tema: "chat/reclamo", datos: { persona: m.conv.verificado } });
  paso(m, "Detuvo los mensajes de venta mientras se resuelve");
};

/** El pedido, solo si esta conversación ya comprobó de quién es. */
async function suyo(m: Mesa, numero?: string): Promise<Ficha | Resultado> {
  const d = decidir("consultar_pedido", { identidadVerificada: !!m.conv.verificado }, m.mundo.config);
  if (d.resultado === "rechazar") {
    paso(m, m.conv.verificado ? d.motivo : "No muestra datos sin comprobar la identidad", true);
    return no(m.conv.verificado ? "Ahora no puedes revisar pedidos. Pasa la conversación a una persona." : "Pide el número de pedido y el correo de la compra, y comprueba la identidad.", m.conv.verificado ? {} : { falta: "identidad" });
  }
  const suyos = await m.mundo.pedidos(m.conv.verificado!);
  const n = numero?.replace(/\D/g, "");
  const f = n ? suyos.find((x) => x.numero === n) : suyos.find((x) => m.conv.pedidos.includes(x.numero)) ?? suyos[0];
  if (!f) return no("Ese pedido no es de esta persona o no existe.");
  if (!m.conv.pedidos.includes(f.numero)) m.conv.pedidos.push(f.numero);
  return f;
}
/** Qué hacer con cada freno. Es el método de venta: va aquí para que se cumpla igual con cualquier modelo de IA. */
const COMO_RESPONDER: Record<Freno, string> = {
  precio: "Primero cuenta por qué vale la pena, solo con lo que dice buscar_productos. Si igual le pesa el precio, usa ofrecer_descuento.",
  envio: "Usa consultar_tienda y dile el costo y el plazo reales, sin achicarlos. Después cuéntale que le avisas en cada paso.",
  confianza: "Dile que es normal dudar de una tienda nueva. Usa consultar_tienda para contarle lo que de verdad la respalda. No inventes reseñas, clientas ni garantías.",
  pago: "Pregunta qué le pasó al pagar y usa consultar_tienda para las formas de pago. Si está lista, mándale el enlace con enlace_pago.",
  producto: "Pregunta para qué lo quiere y responde con buscar_productos. Si otro le sirve más, díselo aunque sea más barato.",
  tiempo: "No la apures. Pregunta una sola vez qué le falta para decidirse y ofrécele dejarle el enlace.",
  otro: "Pregunta un poco más, una sola vez, y ayúdala con lo que cuente.",
};
const esFicha = (x: Ficha | Resultado): x is Ficha => "resumen" in x;

export const HERRAMIENTAS = {
  buscar_productos: {
    para: "Buscar en el catálogo por nombre, gusto o presupuesto. Devuelve precio y disponibilidad.", campos: { texto: false, maximo: false },
    usar(m, d) {
      const x = decidir("buscar_producto", {}, m.mundo.config);
      if (x.resultado === "rechazar") { paso(m, "La habilidad de asesorar está apagada", true); return no("No puedes recomendar productos. Invita a ver el catálogo en la tienda."); }
      const tope = Number(d.maximo) || Infinity, t = limpiar(d.texto ?? "");
      const palabras = t.split(/[^a-z0-9]+/).filter((w) => w.length > 3);
      const exactos = d.texto ? nombrados(d.texto) : [];
      const lista = (exactos.length ? exactos : PRODUCTOS.filter((p) => !palabras.length || palabras.some((w) => limpiar(`${p.nombre} ${p.detalle}`).includes(w.slice(0, 6)))))
        .filter((p) => p.precio <= tope).sort((a, b) => Number(hay(b)) - Number(hay(a))).slice(0, 5);
      if (!lista.length) return no("No hay productos así en el catálogo.");
      paso(m, "Consultó precio y stock");
      return si(lista.map((p) => `${p.nombre} (${p.id}): ${p.detalle || "sin más información: no describas para qué sirve"}. ${p.vende ? `Por qué conviene: ${p.vende.replace(/\.$/, "")}. ` : ""}${pesos(p.precio)}. ${!hay(p) ? "Agotado" : p.stock !== null && p.stock < 10 ? `Quedan ${p.stock}` : "Disponible"}.`).join("\n"), { productos: lista.map((p) => p.id) });
    },
  },
  consultar_tienda: {
    para: "Responder sobre envíos, plazos, garantía, pagos y cualquier otra duda de la tienda. Si no hay respuesta, usa anotar_duda.", campos: { pregunta: true },
    usar(m, d) {
      const r = consultar(d.pregunta, m.mundo.saber);
      if (!r.respuesta) return no("La tienda no tiene definida esa respuesta. No la inventes: usa anotar_duda.");
      paso(m, "Consultó la información de la tienda");
      return si(r.respuesta);
    },
  },
  agregar_carrito: {
    para: "Agregar un producto cuando el cliente lo pide.", campos: { producto: true, opcion: false, cantidad: false },
    usar(m, d) {
      const p = hallar(d.producto);
      if (!p) return no("Ese producto no existe.");
      if (!hay(p)) { paso(m, "Sin stock: no lo vende", true); return no(`${p.nombre} está agotado.`); }
      const op = p.antes?.opciones.find((o) => new RegExp(o.reconoce).test(limpiar(d.opcion ?? "")));
      if (p.antes && !op) {
        paso(m, "Preguntó antes de vender, para evitar una devolución");
        return no(`Antes de agregarlo pregunta: ${p.antes.pregunta} Opciones: ${p.antes.opciones.map((o) => o.nombre).join(", ")}.`, { falta: "opcion" });
      }
      const x = decidir("agregar_carrito", { confirmadoPorCliente: true }, m.mundo.config);
      if (x.resultado === "rechazar") { paso(m, x.motivo, true); return no("No puedes agregar productos. Dile que lo haga desde la página del producto."); }
      if (x.resultado === "aprobar") {
        pedir(m, { tipo: "carrito", estado: "espera", productoId: p.id, opcion: op?.detalle, detalle: `${p.nombre}${op ? `, ${op.detalle}` : ""}`, motivo: x.motivo }, x);
        return no("Quedó propuesto: una persona lo confirma.", { falta: "aprobacion" });
      }
      const n = Math.min(10, Math.max(1, Math.floor(Number(d.cantidad)) || 1));
      if (p.stock !== null && n > p.stock) return no(`Solo quedan ${p.stock} de ${p.nombre}.`);
      poner(m.conv, p.id, op?.detalle, n);
      paso(m, op ? `Eligió ${op.detalle} para ${op.nombre}` : `Agregó ${p.nombre} al carrito`);
      m.efectos.push(avisarCarrito(m.conv, m.mundo.ahora));
      avisarContacto(m);
      return si(`Agregado: ${p.nombre}${op ? `, ${op.detalle}` : ""}, a ${pesos(precioCon(p, m.conv.descuentos[p.id]))}.`, { productos: [p.id] });
    },
  },
  enlace_producto: {
    para: "Mandar el enlace de la página de un producto, cuando quiere verlo, ver fotos o leer más.", campos: { producto: true },
    usar(m, d) {
      const p = hallar(d.producto);
      if (!p) return no("Ese producto no existe.");
      const url = m.mundo.enlaceProducto?.(p.id);
      if (!url) return no("No hay enlace de ese producto. Dile que lo busque por su nombre en la tienda.");
      paso(m, `Mandó el enlace de ${p.nombre}`);
      return si(`${p.nombre}: ${url}`, { productos: [p.id] });
    },
  },
  anotar_freno: {
    para: "Apenas notes por qué no se decide a comprar: precio, envio, confianza, pago, producto, tiempo u otro. Te dice cómo ayudarla.", campos: { motivo: true, detalle: false },
    usar(m, d) {
      const motivo = (Object.hasOwn(COMO_RESPONDER, limpiar(d.motivo)) ? limpiar(d.motivo) : "otro") as Freno;
      m.conv.freno = { motivo, ...(d.detalle && { detalle: d.detalle.slice(0, 90) }) };
      if (motivo === "precio" && !m.conv.buscaPrecio) { m.conv.buscaPrecio = true; if (m.conv.carrito.length) avisarContacto(m); }
      paso(m, `Entendió qué la frena: ${{ precio: "el precio", envio: "el envío", confianza: "no conoce la tienda", pago: "el pago", producto: "no sabe si le sirve", tiempo: "lo quiere pensar", otro: "otro motivo" }[motivo]}`);
      return si(COMO_RESPONDER[motivo]);
    },
  },
  sugerir_complemento: {
    para: "Cuando ya decidió qué llevar: dice qué otra cosa combina con su carrito. Ofrécela una sola vez.", campos: {},
    usar(m) {
      const c = m.conv, x = decidir("buscar_producto", {}, m.mundo.config);
      if (x.resultado === "rechazar" || c.reclamo) return no("Ahora no ofrezcas nada más.");
      const ids = c.carrito.map((i) => i.id);
      const p = ids.map((id) => producto(id).combina).filter((id): id is string => !!id).map(producto).find((q) => q.precio > 0 && hay(q) && !ids.includes(q.id) && !c.sugeridos?.includes(q.id));
      if (!p) return no("No hay nada que ofrecer además. Sigue con el pago.");
      c.sugeridos = [...(c.sugeridos ?? []), p.id];
      paso(m, `Propuso algo que combina: ${p.nombre}`);
      return si(`Con lo que lleva combina ${p.nombre} (${p.id}), a ${pesos(p.precio)}.`, { productos: [p.id] });
    },
  },
  enlace_pago: {
    para: "Mandar el enlace para pagar: lo que hay en el carrito, o la compra que dejó a medias.", campos: {},
    async usar(m) {
      const p = m.conv.pendiente;
      // Si se le ofreció una rebaja, su enlace antiguo no la trae: se arma uno nuevo con el descuento.
      if (!m.conv.carrito.length && p?.lineas.some((l) => m.conv.descuentos[l.id])) {
        const pide = p.lineas.map((l) => producto(l.id)).find((q) => q.antes);
        if (pide) return no(`Para aplicar la rebaja, agrega ${pide.nombre} al carrito y pregunta su opción.`);
        for (const l of p.lineas) poner(m.conv, l.id, undefined, l.n);
        m.efectos.push(avisarCarrito(m.conv, m.mundo.ahora));
      }
      if (!m.conv.carrito.length && m.conv.pendiente?.enlace) { paso(m, "Mandó el enlace para retomar su compra"); return si(`Enlace para pagar lo que dejó a medias: ${m.conv.pendiente.enlace}`); }
      if (!m.conv.carrito.length) return no("El carrito está vacío. Primero agrega lo que quiere.");
      const url = await m.mundo.enlacePago?.(m.conv);
      if (!url) return no("No hay enlace para pagar. Dile que termine su compra en la página del producto.");
      paso(m, "Entregó el enlace para pagar");
      return si(`Enlace para pagar: ${url}`);
    },
  },
  ofrecer_descuento: {
    para: "Pedir un descuento para un producto. Sin porcentaje, entrega el mayor permitido.", campos: { producto: true, porcentaje: false },
    usar(m, d) {
      const p = hallar(d.producto), c = m.mundo.config;
      if (!p) return no("Ese producto no existe.");
      if (!m.conv.buscaPrecio) { m.conv.buscaPrecio = true; if (m.conv.carrito.length) avisarContacto(m); }
      const tope = descuentoPosible(p, c), pide = Number(d.porcentaje?.replace(",", "."));
      if (d.porcentaje && pide > tope) {
        const x = decidir("crear_descuento", { producto: p, descuentoPedido: pide }, c);
        paso(m, `Regla: ${x.motivo}`, true);
      }
      if (!tope) { paso(m, p.excluidoDescuento ? "Regla: este producto no admite descuentos" : p.costo === null ? "Regla: falta el costo del producto, así que no se rebaja" : "Regla: no hay descuento posible", true); return no(`${p.nombre} no tiene descuento disponible.`); }
      // Antes de rebajar, algo más barato que sirva. Lo exige la regla, no el criterio de la IA.
      const alt = PRODUCTOS.filter((q) => (q.tipo ?? !!q.antes) === (p.tipo ?? !!p.antes) && q.precio < p.precio && hay(q)).sort((a, b) => a.precio - b.precio)[0];
      if (alt && !d.porcentaje && !m.conv.alternativas.includes(p.id)) {
        m.conv.alternativas.push(p.id);
        paso(m, "Buscó una alternativa antes de rebajar");
        m.conv.hechos.push(`${alt.nombre} cuesta ${pesos(alt.precio)}.`);
        return no(`Antes de rebajar, ofrece ${alt.nombre} a ${pesos(alt.precio)}.`, { falta: "alternativa", productos: [alt.id] });
      }
      const dado = pide > 0 && pide <= tope ? Math.max(1, Math.floor(pide)) : tope;
      const x = decidir("crear_descuento", { producto: p, descuentoPedido: dado }, c);
      if (x.resultado === "rechazar") { paso(m, `Regla: ${x.motivo}`, true); return no("Ese descuento no se puede dar."); }
      if (x.resultado === "aprobar") {
        pedir(m, { tipo: "descuento", estado: "espera", productoId: p.id, monto: dado, detalle: `${dado}% en ${p.nombre}`, motivo: x.motivo }, x);
        return no("El descuento quedó consultado con el equipo. No lo prometas.", { falta: "aprobacion" });
      }
      m.conv.descuentos[p.id] = dado;
      paso(m, `Aplicó ${dado}%. ${x.motivo}`);
      if (m.conv.carrito.some((i) => i.id === p.id)) m.efectos.push(avisarCarrito(m.conv, m.mundo.ahora));
      return si(`${dado}% de descuento en ${p.nombre}: queda en ${pesos(precioCon(p, dado))}.`, { productos: [p.id], monto: dado });
    },
  },
  verificar_pedido: {
    para: "Comprobar la identidad con el número de pedido y el correo que escribió el cliente.", campos: { numero: true, correo: true },
    async usar(m, d) {
      const numero = d.numero.replace(/\D/g, ""), correo = d.correo.toLowerCase(), dicho = dichoPorCliente(m);
      // Los datos deben venir del cliente, no de la imaginación de la IA.
      if (!numero || !new RegExp(`(^|\\D)${numero}(\\D|$)`).test(dicho) || !dicho.includes(correo)) return no("El cliente todavía no ha escrito ese número y ese correo. Pídeselos.", { falta: "identidad" });
      if (m.conv.intentos >= MAX_INTENTOS) { paso(m, "Demasiados intentos: ya no revisa pedidos en esta conversación", true); return no("Demasiados intentos. Pasa la conversación a una persona.", { falta: "identidad" }); }
      const f = await m.mundo.verificar(numero, correo);
      if (!f || f === "bloqueado") {
        m.conv.intentos++;
        paso(m, "El número y el correo no calzan: no entrega datos", true);
        return no("No calzan. No digas cuál de los dos está mal ni si el pedido existe.", { falta: "identidad" });
      }
      m.conv.verificado = f.personaId; m.conv.personaId = f.personaId; m.conv.nombre = f.nombre;
      if (!m.conv.pedidos.includes(f.numero)) m.conv.pedidos.push(f.numero);
      paso(m, "Comprobó el número y el correo");
      return si(f.resumen, { ficha: f });
    },
  },
  ver_pedido: {
    para: "Ver el estado de un pedido de la persona ya verificada.", campos: { numero: false },
    async usar(m, d) {
      const f = await suyo(m, d.numero);
      if (!esFicha(f)) return f;
      paso(m, "Consultó el estado del pedido");
      return si(f.resumen, { ficha: f });
    },
  },
  pedir_cancelacion: {
    para: "Cancelar un pedido que aún no se despacha. Primero pide confirmación al cliente.", campos: { numero: false },
    async usar(m, d) {
      const f = await suyo(m, d.numero);
      if (!esFicha(f)) return f;
      if (f.etapa === "cancelado") return no(`El pedido ${f.numero} ya estaba cancelado.`);
      const x = decidir("cancelar_pedido", { identidadVerificada: true, pedidoDespachado: f.despachado, confirmadoPorCliente: true }, m.mundo.config);
      if (x.resultado === "rechazar") { paso(m, x.motivo, true); return no(f.despachado ? `El pedido ${f.numero} ya se despachó: no se puede cancelar. Cuando llegue puede pedir la devolución.` : "No puedes cancelar pedidos. Pasa la conversación a una persona."); }
      if (!confirmado(m, "cancelar", f.numero)) return no(`Pregunta si confirma cancelar el pedido ${f.numero} de ${f.productos}.`, { falta: "confirmar", ficha: f });
      pedir(m, { tipo: "cancelacion", estado: x.resultado === "permitir" ? "aprobada" : "espera", pedido: f.numero, monto: f.pagado ? f.total : undefined, detalle: `Cancelar el pedido ${f.numero}: ${f.productos}`, motivo: x.motivo }, x);
      return x.resultado === "permitir" ? si(`El pedido ${f.numero} quedó cancelado.`) : si(`La cancelación del pedido ${f.numero} quedó pedida. La confirma una persona.`, { falta: "aprobacion" });
    },
  },
  pedir_cambio_direccion: {
    para: "Cambiar la dirección de un pedido que aún no se despacha. Primero pide confirmación.", campos: { numero: false, direccion: true },
    async usar(m, d) {
      const f = await suyo(m, d.numero);
      if (!esFicha(f)) return f;
      if (!dichoPorCliente(m).includes(d.direccion.toLowerCase())) return no("Usa la dirección tal como la escribió el cliente.");
      const x = decidir("cambiar_direccion", { identidadVerificada: true, pedidoDespachado: f.despachado || f.etapa === "cancelado", confirmadoPorCliente: true }, m.mundo.config);
      if (x.resultado === "rechazar") { paso(m, x.motivo, true); return no(`El pedido ${f.numero} ya se despachó: la dirección no se puede cambiar desde aquí. Pasa la conversación a una persona.`); }
      if (!confirmado(m, "direccion", `${f.numero}:${d.direccion}`)) return no(`Repite la dirección "${d.direccion}" y pregunta si está correcta para el pedido ${f.numero}.`, { falta: "confirmar", ficha: f });
      pedir(m, { tipo: "direccion", estado: x.resultado === "permitir" ? "aprobada" : "espera", pedido: f.numero, detalle: `Enviar el pedido ${f.numero} a: ${d.direccion}`, motivo: x.motivo }, x);
      return x.resultado === "permitir" ? si(`Dirección actualizada en el pedido ${f.numero}.`) : si(`El cambio de dirección del pedido ${f.numero} quedó pedido. Lo confirma una persona.`, { falta: "aprobacion" });
    },
  },
  anotar_reclamo: {
    para: "Cuando la persona cuenta un problema con su compra: detiene los mensajes de venta mientras se resuelve.", campos: {},
    usar(m) {
      if (!m.conv.verificado) return no("Primero comprueba la identidad.", { falta: "identidad" });
      reclamar(m);
      return si("Reclamo anotado.");
    },
  },
  pedir_devolucion: {
    para: "Pedir un cambio o la devolución del dinero por un pedido. Primero pide confirmación.", campos: { numero: false, motivo: true, prefiere: false },
    async usar(m, d) {
      const f = await suyo(m, d.numero);
      if (!esFicha(f)) return f;
      reclamar(m);
      if (!f.pagado || f.etapa === "cancelado") return no(`El pedido ${f.numero} no tiene un pago que devolver.`);
      const cambio = /cambi|nuev|otro/.test(limpiar(d.prefiere ?? ""));
      const c = m.mundo.config, contexto = { identidadVerificada: true, confirmadoPorCliente: true, dentroDePlazo: undefined };
      const una = decidir("crear_devolucion", contexto, c), dos = cambio ? una : decidir("reembolsar", contexto, c);
      const x = una.resultado === "permitir" ? dos : una;
      if (x.resultado === "rechazar" || dos.resultado === "rechazar") { paso(m, x.motivo, true); return no("No puedes gestionar devoluciones. Pasa la conversación a una persona."); }
      const que = cambio ? "el cambio" : "la devolución del dinero";
      if (!confirmado(m, "devolucion", `${f.numero}:${cambio}`)) return no(`Pregunta si confirma pedir ${que} del pedido ${f.numero}.`, { falta: "confirmar", ficha: f });
      pedir(m, { tipo: "devolucion", estado: x.resultado === "permitir" ? "aprobada" : "espera", pedido: f.numero, monto: cambio ? undefined : f.total, detalle: `${cambio ? "Cambio" : "Devolución"} del pedido ${f.numero} (${f.productos}). Motivo: ${d.motivo}`, motivo: x.motivo }, x);
      return si(`${cambio ? "Quedó pedido" : "Quedó pedida"} ${que} del pedido ${f.numero}. Lo revisa una persona.`, { falta: "aprobacion" });
    },
  },
  guardar_contacto: {
    para: "Guardar el correo o teléfono que escribió el cliente, para poder responderle. No es permiso para enviarle ofertas.", campos: { correo: false, telefono: false, nombre: false },
    usar(m, d) {
      const dicho = dichoPorCliente(m), n = d.telefono?.replace(/\D/g, "");
      const correo = d.correo && /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(d.correo) && dicho.includes(d.correo.toLowerCase()) ? d.correo.toLowerCase() : undefined;
      const tel = n && n.length >= 8 && n.length <= 15 && dicho.replace(/[^\da-z\n]/g, "").includes(n) ? n : undefined;
      if (!correo && !tel) return no("El cliente no ha escrito ese correo o teléfono.");
      const c = m.conv.contacto;
      if (correo) c.correo = correo;
      if (tel) c.telefono = tel;
      if (d.nombre && dicho.includes(d.nombre.toLowerCase())) { c.nombre = d.nombre.slice(0, 60); if (!m.conv.verificado) m.conv.nombre = c.nombre; }
      paso(m, "Guardó su contacto para responderle");
      avisarContacto(m);
      return si(`Contacto guardado: ${[correo, d.telefono && tel ? d.telefono : ""].filter(Boolean).join(" y ")}.`);
    },
  },
  dar_permiso: {
    para: "Registrar que el cliente acepta que le escriban para recordarle su compra. Primero pregúntale.", campos: { canal: true },
    usar(m, d) {
      const canal = /whats/.test(limpiar(d.canal)) ? "whatsapp" as const : "correo" as const;
      if (canal === "whatsapp" ? !m.conv.contacto.telefono : !m.conv.contacto.correo) return no(`Primero pide su ${canal === "whatsapp" ? "teléfono" : "correo"}.`);
      if (!confirmado(m, "permiso", canal)) return no(`Pregunta si acepta que le escribas por ${canal === "whatsapp" ? "WhatsApp" : "correo"} para recordarle su compra.`, { falta: "confirmar" });
      if (!m.conv.permisos.includes(canal)) m.conv.permisos.push(canal);
      paso(m, `Aceptó que le escribas por ${canal === "whatsapp" ? "WhatsApp" : "correo"}`);
      avisarContacto(m);
      return si("Permiso anotado.");
    },
  },
  no_escribir_mas: {
    para: "Registrar que la persona no quiere más mensajes de venta.", campos: { correo: false },
    usar(m, d) {
      const correo = d.correo && dichoPorCliente(m).includes(d.correo.toLowerCase()) ? d.correo.toLowerCase() : m.conv.contacto.correo;
      if (!correo && !m.conv.contacto.telefono && !m.conv.verificado) return no("Pide el correo o teléfono al que le llegan los mensajes.");
      m.conv.permisos = [];
      m.efectos.push({ tipo: "evento", tema: "chat/baja", datos: { email: m.conv.verificado ? undefined : correo, phone: m.conv.verificado || correo ? undefined : m.conv.contacto.telefono, persona: m.conv.verificado } });
      paso(m, "Anotó que no quiere mensajes de venta");
      return si("Anotado: no recibirá más mensajes de venta. Los avisos de sus pedidos siguen.");
    },
  },
  anotar_duda: {
    para: "Preguntarle al equipo algo que no sabes. La conversación sigue contigo.", campos: { pregunta: true },
    usar(m, d) {
      m.efectos.push({ tipo: "solicitud", solicitud: { tipo: "duda", estado: "espera", detalle: d.pregunta, motivo: "No aparece en la información de la tienda." } });
      paso(m, "No inventó: te preguntó a ti", true);
      return si("Duda anotada: el equipo la va a responder en esta conversación.");
    },
  },
  pasar_a_persona: {
    para: "Entregar la conversación a una persona: si la piden, si hay un reclamo grave o si no puedes ayudar.", campos: { motivo: true, reclamo: false },
    usar(m, d) {
      if (d.reclamo) reclamar(m);
      m.conv.estado = "persona"; m.conv.motivo = d.motivo.replace(/\.$/, "").slice(0, 120);
      paso(m, "Pasó la conversación a una persona, con el resumen");
      return si("La conversación quedó con una persona del equipo.");
    },
  },
} satisfies Record<string, Herramienta>;
export type NombreHerramienta = keyof typeof HERRAMIENTAS;

export function poner(c: Conversacion, id: string, opcion?: string, n = 1) {
  const ya = c.carrito.find((i) => i.id === id && i.opcion === opcion);
  if (ya) ya.n = Math.min(ya.n + n, 20); else c.carrito.push({ id, opcion, n });
}
