// Un cerebro de práctica: reconoce intenciones con reglas simples y usa las mismas herramientas que usará la IA.
// En la fase 6 se cambia por un modelo real; las herramientas, las reglas y la revisión quedan iguales.
import type { Cerebro, Dicho } from "./agente.ts";
import { conArticulo, FICHA, hay, pesos, producto, PRODUCTOS, saludo as saludar } from "./datos.ts";
import { afirma, precioCon, type NombreHerramienta, type Resultado } from "./herramientas.ts";
import { limpiar, nombrados, SALUD } from "./negocio.ts";
import type { Producto } from "./tipos.ts";

type Asunto = "estado" | "cancelar" | "direccion" | "devolver";
interface Memoria { interes?: string; quiere?: string; asunto?: Asunto; motivo?: string; numero?: string; correo?: string; espera?: "opcion" | "pedido" | "direccion" | "contacto" | "baja" | "prefiere"; cantidad?: number; confirma?: { h: NombreHerramienta; d: Record<string, string> } }

const CORREO = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/, FONO = /(?:\+?56\s?)?9[\s-]?\d{4}[\s-]?\d{4}/;

export const cerebroSimulado: Cerebro = async ({ conv, entrada, tono, config, correccion }, usar) => {
  if (correccion) return { texto: "Eso prefiero confirmarlo con el equipo antes de decirte una cosa por otra. Te ayudo con algo más mientras?" };
  const t = limpiar(entrada), m = conv.memoria as Memoria;
  const espera = m.espera, confirma = m.confirma;
  m.espera = undefined; m.confirma = undefined;
  const di = (texto: string, ideas: string[] = [], productos: string[] = []): Dicho => ({ texto, ideas, productos });
  const correo = entrada.match(CORREO)?.[0], fono = entrada.match(FONO)?.[0];
  const persona = async (motivo: string, texto: string, reclamo = false) => { await usar("pasar_a_persona", { motivo, ...(reclamo && { reclamo: "si" }) }); return di(texto); };
  const conPersona = "Le paso esto a alguien del equipo, con todo lo que hablamos para que no repitas nada. Te responde por acá.";

  const vistos = nombrados(entrada), visto = vistos[0];
  if (visto) { m.interes = visto.id; m.cantidad = Number(t.replace(/[a-z]\d+/g, "").match(/\b([2-9]|10)\b(?!\s*(%|ml|g\b))/)?.[1]) || undefined; }

  // Lo grave y lo que pide una persona van primero.
  if (/sernac|abogad|demanda|estafa|denunci|fraude/.test(t)) return persona("Reclamo grave", `Uy, qué lata lo que te pasó, de verdad lo siento. ${conPersona}`, true);
  if (/humano|una persona|hablar con alguien|ejecutiv|alguien real/.test(t) && !/eres/.test(t)) return persona("Pidió hablar con una persona", `Dale, altiro. ${conPersona}`);
  if (/eres (un |una )?(robot|bot|ia|maquina|persona|human|real)/.test(t)) return di("La firme: soy una inteligencia artificial que atiende acá en la tienda 😊 Si prefieres, te paso altiro con alguien del equipo.", ["Hablar con una persona"]);
  if (espera === "baja" && correo) { await usar("no_escribir_mas", { correo }); return di("Listo, ya está. No recibirás más mensajes de venta, solo los avisos de tus pedidos."); }
  if (/no (me|quiero).*(escrib|mand|mensaj|correos|whatsapp|promocion|recibir)|dejen de|darme de baja|dar de baja|spam/.test(t)) {
    const r = await usar("no_escribir_mas", correo ? { correo } : {});
    if (r.ok) return di("Listo, ya está. No recibirás más mensajes de venta, solo los avisos de tus pedidos.");
    m.espera = "baja";
    return di("Ya, sin problema. A qué correo te llegan? Así lo saco altiro.");
  }

  // Salud: nunca se aconseja. Una reacción la ve una persona; una duda, el equipo.
  if (/(me|le) (salio|salieron|dio|causo|provoco|irrito|ardio|arde|pica|quemo|dejo).*(alerg|roncha|irrit|ardor|picazon|rojo|roja|hinchad|grano|cara|piel|ojo)|reaccion|me (irrito|ardio|arde|pica|quemo)|ronchas/.test(t))
    return persona("Tuvo una reacción con un producto", `Uy, qué lata, lo siento. Deja de usarlo por ahora y, si la molestia sigue o es fuerte, consulta a un médico. ${conPersona}`, true);
  if (SALUD.test(t)) {
    const r = await usar("consultar_tienda", { pregunta: entrada.slice(0, 200) });
    if (r.ok) return di(`${r.texto} Si tienes una condición o un tratamiento, consúltalo antes con tu médico.`);
    await usar("anotar_duda", { pregunta: entrada.slice(0, 200) });
    return di("Eso prefiero no responderlo yo, porque es tu salud. Ya le pregunté al equipo por los ingredientes. Si tienes una condición o un tratamiento, consúltalo antes con tu médico.");
  }

  // Viene de una compra que dejó a medias: se retoma desde ahí.
  const pend = conv.pendiente;
  if (pend?.lineas[0]) m.interes ??= pend.lineas[0].id;

  // Respuestas a lo que se acaba de preguntar.
  if (confirma) {
    if (afirma(entrada)) return cerrar(confirma.h, await usar(confirma.h, confirma.d));
    if (/^no\b/.test(t)) return di("Ya, lo dejo tal cual. Te ayudo con algo más?");
  }

  const asunto: Asunto | undefined = /cancel|anul/.test(t) ? "cancelar"
    : /cambi\w*.*(direccion|domicilio)|(direccion|domicilio).*(mal|equivoc|cambi|otra)|(mal|equivo\w+).*(direccion|domicilio)|me cambie de casa/.test(t) ? "direccion"
    : /devol|reembols|devuelv|roto|rota|fallad|danad|quebrad|no funciona|no sirve|mala? calidad/.test(t) && !/cuanto|plazo|politica|puedo devolver|se puede|\bsi (no|a los|despues)\b.*me (gust|sirv|qued|conven|funcion)/.test(t) ? "devolver"
    : /(mi|el|un) pedido|pedido (n\S* )?\d|mi compra|seguimiento|no (me )?(ha )?lleg|donde esta|mi paquete/.test(t) ? "estado" : undefined;
  const numero = entrada.replace(CORREO, " ").replace(FONO, " ").match(/\b\d{3,6}\b/)?.[0];
  if (asunto || espera === "pedido" || espera === "direccion") {
    m.asunto = asunto && (asunto !== "estado" || !m.asunto || espera !== "pedido") ? asunto : m.asunto ?? "estado";
    if (asunto === "devolver") m.motivo = m.motivo && espera === "prefiere" ? `${m.motivo}. ${entrada}`.slice(0, 200) : entrada.slice(0, 160);
    if (numero && espera !== "direccion") m.numero = numero;
    if (correo) m.correo = correo;
    return pedido(espera === "direccion" ? entrada.trim() : undefined);
  }

  if (espera === "prefiere") { m.asunto = "devolver"; m.motivo = `${m.motivo}. ${entrada.slice(0, 80)}`; return pedido(); }

  if ((correo || fono) && !asunto) return contacto(correo, fono);
  if (espera === "contacto" && /^(no|nop|despues|mejor no)\b/.test(t)) return di("Dale, tranqui. Vuelve a escribirme cuando quieras.");

  // Una promoción publicada no es un descuento que el agente pueda dar.
  const promo = FICHA.informacion.find((x) => x.tema === "promocion");
  if (promo && new RegExp(promo.reconoce).test(t)) return informar();

  // Qué la frena. El método de cómo responder vive en las herramientas.
  if (/confiable|confianza|desconfi|es segur[ao]|son segur[ao]s|son reales|es real/.test(t)) {
    await usar("anotar_freno", { motivo: "confianza", detalle: entrada.slice(0, 90) });
    return di("Súper entendible, comprar por primera vez en una tienda da cosita. Pregúntame lo que quieras antes de decidir y, si te acomoda más, te paso con alguien del equipo.", ["¿Cuánto demora el envío?", "Hablar con una persona"]);
  }
  if (/lo (voy a |tengo que )?pens|dejame pensar|despues veo|no se si (me|lo|la)|no estoy segur/.test(t)) {
    await usar("anotar_freno", { motivo: "tiempo", detalle: entrada.slice(0, 90) });
    return di("Dale, sin apuro. Te quedó dando vuelta algo en particular? Si quieres te mando el link y lo ves con calma.", ["Mándame el link", "Está un poco caro"]);
  }
  if (/\b(link|enlace|pagar|terminar|foto|fotos)\b/.test(t) || (pend && /\b(seguir|sigo|retomar|quiero|si|ya)\b/.test(t) && !visto)) {
    if (conv.carrito.length || pend) {
      const r = await usar("enlace_pago", {}), url = r.texto.match(/https:\/\/\S+/)?.[0];
      if (url) return di(`Dale! Acá te dejo el link con todo listo, solo falta el pago: ${url}`, ["Está un poco caro"]);
      if (!conv.carrito.length && pend?.lineas[0]) return agregar(producto(pend.lineas[0].id));
    }
    if (m.interes) {
      const r = await usar("enlace_producto", { producto: m.interes }), url = r.texto.match(/https:\/\/\S+/)?.[0];
      if (url) return di(`Míralo acá con calma: ${url}`, ["Lo quiero"]);
    }
  }

  // Precio: primero la regla, después las palabras.
  const pide = t.match(/(\d{1,3})\s*(%|por ?ciento)/)?.[1];
  if (pide || /descuento|rebaja|caro|barat|promo|cupon|a mitad|gratis|regal(a|e)me/.test(t) && !/envio/.test(t)) {
    const p = producto(m.interes ?? FICHA.asesoria.reglas.at(-1)?.producto ?? PRODUCTOS[0].id);
    m.interes = p.id;
    if (/caro/.test(t)) await usar("anotar_freno", { motivo: "precio", detalle: entrada.slice(0, 90) });
    const r = await usar("ofrecer_descuento", { producto: p.id, ...(pide && { porcentaje: pide }) });
    if (r.ok && conv.carrito.some((i) => i.id === p.id)) return di(`Listo! ${p.nombre} te quedó con ${r.monto}% menos en el carrito, a ${pesos(precioCon(p, r.monto))}.`, ["Así está bien"], []);
    if (r.ok) return di(`Mira, lo que sí puedo hacer es un ${r.monto}% en ${p.nombre}: te queda en ${pesos(precioCon(p, r.monto))}. Te lo agrego?`, ["Sí, agrégalo", "¿Cuánto demora el envío?"], [p.id]);
    if (r.falta === "alternativa") { const a = producto(r.productos![0]); return di(`Sí, te cacho. Si quieres gastar menos, ${a.nombre} está a ${pesos(a.precio)} y también es buena opción. Te tinca, o te quedas con ${p.nombre}?`, [`Prefiero ${p.nombre}`, "¿Y un descuento?"], [a.id]); }
    if (r.falta === "aprobacion") return di(`Déjame preguntarle al equipo si se puede en ${p.nombre}. Te cuento por acá apenas sepa.`);
    return di(`En ${p.nombre} no tengo descuento, pero te ayudo a buscar algo que calce con tu presupuesto.`, ["Algo económico"]);
  }

  // Comprar
  const op = (p: Producto) => p.antes?.opciones.find((o) => new RegExp(o.reconoce).test(t))?.nombre;
  if (espera === "opcion" && m.quiere) {
    const p = producto(m.quiere);
    if (op(p)) return agregar(p, op(p));
  }
  if (/agreg|lo quiero|la quiero|lo compro|la compro|lo llevo|la llevo|prefiero/.test(t) || (m.interes && afirma(entrada) && !/gracias/.test(t))) {
    if (m.interes) return agregar(producto(m.interes), op(producto(m.interes)));
  }
  if (afirma(entrada) && !/gracias|esta bien/.test(t)) return di("Ya po, cuéntame: te ayudo a elegir o vemos tu pedido?", ["Ayúdame a elegir", "¿Dónde está mi pedido?"]);
  if (/gracias|asi esta bien|eso es todo|chao|adios/.test(t)) return despedir();

  // Información de la tienda
  if (FICHA.informacion.some((x) => new RegExp(x.reconoce).test(t))) return informar();

  // Recomendar
  const { asesoria: a, voz } = FICHA;
  const regla = a.reglas.find((x) => new RegExp(x.reconoce).test(t));
  if (visto && (/cuesta|precio|vale|quiero|stock|queda|hay|tienen|busco|info/.test(t) && !(regla && regla.producto !== visto.id) || t.split(" ").length <= 5)) {
    const r = await usar("buscar_productos", { texto: visto.nombre });
    if (!r.ok) return di("Todos los detalles están en la página del producto.");
    if (!hay(visto)) {
      const otro = PRODUCTOS.find((p) => p.id !== visto.id && hay(p) && (p.tipo ?? !!p.antes) === (visto.tipo ?? !!visto.antes));
      return otro ? di(`Pucha, ${visto.nombre} no está disponible por ahora. ${otro.nombre} sí!`, [`Quiero ${conArticulo(otro)}`], [otro.id]) : di(`Pucha, ${visto.nombre} no está disponible por ahora.`, ["Ayúdame a elegir"]);
    }
    return di(`${visto.nombre} está a ${pesos(visto.precio)}. ${visto.vende ? `${visto.vende}. ` : visto.detalle ? `${visto.detalle}. ` : ""}${visto.stock !== null && visto.stock < 10 ? `Quedan ${visto.stock}.` : "Hay disponible, te tinca?"}`, ["Lo quiero", "¿Y un descuento?"], [visto.id]);
  }
  if (regla || new RegExp(`recom|ayud|elegir|cual.*(compro|llevo|sirve)|${a.empieza}`).test(t)) {
    if (!regla) return di(`Dale, te ayudo! ${a.pregunta}`, a.opciones);
    const p = producto(regla.producto);
    const r = await usar("buscar_productos", { texto: p.nombre });
    if (!r.ok) return di("Está todo en la tienda. Si tienes una duda puntual, me dices y le aviso al equipo.");
    m.interes = p.id;
    const que = p.detalle.split(" · ")[0];
    return di(`${voz.recomienda[tono]} ${conArticulo(p)}${que ? `: ${que.charAt(0).toLowerCase()}${que.slice(1)}` : ""}, a ${pesos(p.precio)}.`, ["Lo quiero", "Está un poco caro", "¿Cuánto demora el envío?"], [p.id]);
  }
  if (/^(hola|buenas|hey|buenos|alo)/.test(t) && t.length < 40) return di(pend ? `Hola! Te guardé ${pend.productos}, por ${pesos(pend.total)}. Te mando el link para terminar o te quedó alguna duda?` : saludar({ tono, vendedora: config.vendedora }), pend ? ["Mándame el link", "Está un poco caro"] : ["Ayúdame a elegir", "¿Dónde está mi pedido?"]);
  return informar();

  async function informar(): Promise<Dicho> {
    const r = await usar("consultar_tienda", { pregunta: entrada.slice(0, 200) });
    return r.ok ? di(r.texto, conv.carrito.length ? ["Así está bien"] : ["Ayúdame a elegir"]) : duda();
  }

  // ---------- Partes ----------
  async function duda() {
    await usar("anotar_duda", { pregunta: entrada.slice(0, 200) });
    if (conv.canal !== "web" || conv.contacto.correo || conv.contacto.telefono || conv.verificado) return di("Pucha, eso no lo sé y prefiero no inventarte. Ya le pregunté al equipo y te responden por acá.");
    m.espera = "contacto";
    return di("Pucha, eso no lo sé y prefiero no inventarte. Ya le pregunté al equipo. Si me dejas tu correo, te llega igual aunque cierres la página.");
  }

  async function agregar(p: Producto, opcion?: string): Promise<Dicho> {
    const r = await usar("agregar_carrito", { producto: p.id, ...(opcion && { opcion }), ...(m.cantidad && { cantidad: m.cantidad }) });
    if (r.falta === "opcion") { m.espera = "opcion"; m.quiere = p.id; return di(`Bacán! Una cosita antes: ${p.antes!.pregunta.replace("¿E", "e")}`, p.antes!.opciones.map((o) => o.nombre)); }
    if (r.falta === "aprobacion") return di("Lo dejo anotado y el equipo te lo confirma por acá.");
    if (!r.ok) return !hay(p) ? di(`Pucha, ${p.nombre} no está disponible por ahora. Te muestro algo parecido?`, ["Ayúdame a elegir"]) : di("Eso lo puedes agregar desde la página del producto.");
    m.quiere = undefined; m.interes = p.id; m.cantidad = undefined;
    const detalle = conv.carrito.find((i) => i.id === p.id)?.opcion;
    const listo = `Listo! ${p.nombre}${p.antes && detalle ? `, ${detalle},` : ""} ya está en tu carrito.`, mas = await usar("sugerir_complemento", {}), q = mas.ok ? producto(mas.productos![0]) : undefined;
    if (q) return di(`${listo} Con eso combina súper bien ${conArticulo(q)}, a ${pesos(q.precio)}. Lo sumamos o lo dejamos así?`, ["Así está bien", `Quiero ${conArticulo(q)}`], [q.id]);
    return di(`${listo} Lo dejamos así o buscas algo más?`, ["Así está bien", "¿Cuánto demora el envío?"]);
  }

  async function despedir(): Promise<Dicho> {
    if (conv.carrito.length && !conv.contacto.correo && !conv.contacto.telefono && !conv.verificado && conv.canal === "web") {
      m.espera = "contacto";
      return di("Buenísimo! Si quieres déjame tu correo y te guardo el carrito, por si no alcanzas a terminar hoy.", ["No, gracias"]);
    }
    return di("Gracias a ti! Cualquier cosita me escribes 😊");
  }

  async function contacto(c?: string, f?: string): Promise<Dicho> {
    const nombre = entrada.match(/(?:soy|me llamo|mi nombre es)\s+([A-Za-zÁÉÍÓÚÑáéíóúñ]{2,20})/i)?.[1];
    const r = await usar("guardar_contacto", { ...(c && { correo: c }), ...(f && { telefono: f }), ...(nombre && { nombre }) });
    if (!r.ok) return di("Uy, no te leí bien ese dato. Me lo escribes de nuevo porfa?");
    if (!conv.carrito.length) return di("Anotado! Te responden ahí apenas haya novedades. Te ayudo con algo más?");
    const canal = c ? "correo" : "whatsapp";
    await usar("dar_permiso", { canal });
    m.confirma = { h: "dar_permiso", d: { canal } };
    return di(`Anotado! Aceptas que te escriba por ${c ? "correo" : "WhatsApp"} para recordarte este carrito? Si no quieres, todo bien, lo tienes igual.`, ["Sí, acepto", "No, gracias"]);
  }

  async function pedido(direccion?: string): Promise<Dicho> {
    if (!conv.verificado) {
      if (!m.numero || !m.correo) {
        m.espera = "pedido";
        const base = m.asunto === "devolver" ? "Uy, qué lata, lo siento. Para ayudarte, dime " : "Lo reviso altiro. Para cuidar tus datos, dime ";
        return di(m.numero ? "Ya, gracias! Y con qué correo compraste?" : m.correo ? "Ya, gracias! Y el número de pedido?" : `${base}el número de pedido y el correo con el que compraste.`);
      }
      const r = await usar("verificar_pedido", { numero: m.numero, correo: m.correo });
      m.numero = undefined; m.correo = undefined;
      if (!r.ok) {
        if (conv.intentos >= 4) return persona("No logró comprobar su identidad", `No pude comprobar esos datos. ${conPersona}`);
        m.espera = "pedido";
        return di("Mmm, esos datos no me calzan. Me revisas el número y el correo en tu confirmación de compra y me los mandas de nuevo porfa?");
      }
    }
    const numero = m.numero ? { numero: m.numero } : {};
    m.numero = undefined;
    const r = await usar("ver_pedido", numero);
    const f = r.ficha;
    if (!f) { m.asunto = undefined; return /persona/.test(r.texto) ? persona("Pregunta por un pedido", conPersona) : di("No encuentro ese pedido entre tus compras. Me confirmas el número?"); }
    const saludo = `Lo encontré, ${f.nombre.split(" ")[0]}!`;
    if (m.asunto === "cancelar") return intentar("pedir_cancelacion", { numero: f.numero }, `Me confirmas que quieres cancelar el pedido ${f.numero}, de ${f.productos}?`, f.despachado ? "Pucha, tu pedido ya fue despachado, así que ahora no se puede cancelar. Cuando te llegue, te ayudo a pedir la devolución." : undefined);
    if (m.asunto === "direccion") {
      if (f.despachado || f.etapa === "cancelado") return persona("Necesita cambiar la dirección de un pedido ya despachado", `Tu pedido ya fue despachado. ${conPersona}`);
      if (!direccion) { m.espera = "direccion"; return di("Todavía no se despacha, así que alcanzamos! Mándame la dirección completa, con comuna."); }
      return intentar("pedir_cambio_direccion", { numero: f.numero, direccion: direccion.slice(0, 200) }, `La dirección correcta para el pedido ${f.numero} es “${direccion.slice(0, 200)}”?`);
    }
    if (m.asunto === "devolver") {
      await usar("anotar_reclamo");
      if (!/cambi|otro|otra|nuev|devol|devuelv|reembols|plata|dinero/.test(limpiar(m.motivo ?? ""))) { m.espera = "prefiere"; return di(`Qué lata lo que pasó con ${f.productos}, lo siento. Prefieres que te mandemos otro o la devolución de la plata?`, ["Quiero otro", "La devolución"]); }
      const prefiere = /cambi|otro|otra|nuev/.test(limpiar(m.motivo ?? "")) ? "cambio" : "dinero";
      return intentar("pedir_devolucion", { numero: f.numero, motivo: m.motivo ?? "No quedó conforme", prefiere }, `Qué lata lo que pasó con ${f.productos}, lo siento. Me confirmas que quieres pedir ${prefiere === "cambio" ? "un cambio" : "la devolución de la plata"} por el pedido ${f.numero}?`);
    }
    m.asunto = undefined;
    if (f.alerta === "entrega") return persona("Pasaron a entregar y no pudieron", `${saludo} ${f.resumen} Pasaron a entregarlo y no pudieron. ${conPersona}`);
    if (f.alerta && f.alerta !== "por_vencer") return persona("Pedido con problemas", `${saludo} ${f.resumen} Se está demorando más de lo normal y no quiero tirarte una fecha que no sé. ${conPersona}`);
    return di(`${saludo} ${f.resumen}${["viaje", "aduana", "reparto"].includes(f.etapa) ? " Te aviso cuando llegue." : ""}`, ["Gracias"]);
  }

  async function intentar(h: NombreHerramienta, d: Record<string, string>, pregunta: string, si_no?: string): Promise<Dicho> {
    m.asunto = undefined;
    const r = await usar(h, d);
    if (r.falta === "confirmar") { m.confirma = { h, d }; return di(pregunta, ["Sí, confirmo", "No"]); }
    if (!r.ok) return si_no ? di(si_no) : persona("No pudo gestionar un pedido", conPersona);
    return cerrar(h, r);
  }

  function cerrar(h: NombreHerramienta, r: Resultado): Dicho {
    if (h === "dar_permiso") return di("Listo! Si te escribo, será solo por este carrito. Te ayudo con algo más?");
    if (!r.ok) return di("No me resultó. Me lo confirmas de nuevo porfa?");
    if (r.falta === "aprobacion") return di(`${r.texto.replace(/ (Lo|La) (confirma|revisa) una persona\./, "")} Lo revisa alguien del equipo y te respondemos por acá.`);
    return di(`Listo. ${r.texto}`);
  }
};
