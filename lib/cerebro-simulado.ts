// Un cerebro de práctica: reconoce intenciones con reglas simples y usa las mismas herramientas que usará la IA.
// En la fase 6 se cambia por un modelo real; las herramientas, las reglas y la revisión quedan iguales.
import type { Cerebro, Dicho } from "./agente.ts";
import { conArticulo, FICHA, hay, pesos, producto, PRODUCTOS } from "./datos.ts";
import { afirma, precioCon, type NombreHerramienta, type Resultado } from "./herramientas.ts";
import { limpiar, nombrados, SALUD } from "./negocio.ts";
import type { Producto } from "./tipos.ts";

type Asunto = "estado" | "cancelar" | "direccion" | "devolver";
interface Memoria { interes?: string; quiere?: string; asunto?: Asunto; motivo?: string; numero?: string; correo?: string; espera?: "opcion" | "pedido" | "direccion" | "contacto" | "baja" | "prefiere"; cantidad?: number; confirma?: { h: NombreHerramienta; d: Record<string, string> } }

const CORREO = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/, FONO = /(?:\+?56\s?)?9[\s-]?\d{4}[\s-]?\d{4}/;

export const cerebroSimulado: Cerebro = async ({ conv, entrada, tono, correccion }, usar) => {
  if (correccion) return { texto: "Eso prefiero confirmarlo con el equipo antes de decirte algo que no sea exacto. ¿Te ayudo con otra cosa mientras tanto?" };
  const t = limpiar(entrada), m = conv.memoria as Memoria;
  const espera = m.espera, confirma = m.confirma;
  m.espera = undefined; m.confirma = undefined;
  const di = (texto: string, ideas: string[] = [], productos: string[] = []): Dicho => ({ texto, ideas, productos });
  const correo = entrada.match(CORREO)?.[0], fono = entrada.match(FONO)?.[0];
  const persona = async (motivo: string, texto: string, reclamo = false) => { await usar("pasar_a_persona", { motivo, ...(reclamo && { reclamo: "si" }) }); return di(texto); };
  const conPersona = "Le paso tu caso a una persona del equipo, con todo lo que hablamos para que no repitas nada. Te responde por aquí.";

  const vistos = nombrados(entrada), visto = vistos[0];
  if (visto) { m.interes = visto.id; m.cantidad = Number(t.replace(/[a-z]\d+/g, "").match(/\b([2-9]|10)\b(?!\s*(%|ml|g\b))/)?.[1]) || undefined; }

  // Lo grave y lo que pide una persona van primero.
  if (/sernac|abogad|demanda|estafa|denunci|fraude/.test(t)) return persona("Reclamo grave", `Lamento mucho lo que pasó. ${conPersona}`, true);
  if (/humano|una persona|hablar con alguien|ejecutiv|alguien real/.test(t) && !/eres/.test(t)) return persona("Pidió hablar con una persona", `Claro. ${conPersona}`);
  if (/eres (un |una )?(robot|bot|ia|maquina|persona|human|real)/.test(t)) return di("Soy una inteligencia artificial que ayuda en la tienda. Si prefieres hablar con una persona, dímelo y le paso la conversación.", ["Hablar con una persona"]);
  if (espera === "baja" && correo) { await usar("no_escribir_mas", { correo }); return di("Listo. No recibirás más mensajes de venta. Solo te avisaremos sobre tus pedidos."); }
  if (/no (me|quiero).*(escrib|mand|mensaj|correos|whatsapp|promocion|recibir)|dejen de|darme de baja|dar de baja|spam/.test(t)) {
    const r = await usar("no_escribir_mas", correo ? { correo } : {});
    if (r.ok) return di("Listo. No recibirás más mensajes de venta. Solo te avisaremos sobre tus pedidos.");
    m.espera = "baja";
    return di("Entendido. ¿A qué correo te llegan? Así lo saco de la lista.");
  }

  // Salud: nunca se aconseja. Una reacción la ve una persona; una duda, el equipo.
  if (/(me|le) (salio|salieron|dio|causo|provoco|irrito|ardio|arde|pica|quemo|dejo).*(alerg|roncha|irrit|ardor|picazon|rojo|roja|hinchad|grano|cara|piel|ojo)|reaccion|me (irrito|ardio|arde|pica|quemo)|ronchas/.test(t))
    return persona("Tuvo una reacción con un producto", `Lamento lo que te pasó. Deja de usarlo por ahora y, si la molestia sigue o es fuerte, consulta a un médico. ${conPersona}`, true);
  if (SALUD.test(t)) {
    const r = await usar("consultar_tienda", { pregunta: entrada.slice(0, 200) });
    if (r.ok) return di(`${r.texto} Si tienes una condición o un tratamiento, consúltalo antes con tu médico.`);
    await usar("anotar_duda", { pregunta: entrada.slice(0, 200) });
    return di("Eso prefiero no responderlo yo, porque se trata de tu salud. Ya le pregunté al equipo por los ingredientes. Si tienes una condición o un tratamiento, consúltalo antes con tu médico.");
  }

  // Respuestas a lo que se acaba de preguntar.
  if (confirma) {
    if (afirma(entrada)) return cerrar(confirma.h, await usar(confirma.h, confirma.d));
    if (/^no\b/.test(t)) return di("De acuerdo, lo dejo como está. ¿Te ayudo con algo más?");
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
  if (espera === "contacto" && /^(no|nop|despues|mejor no)\b/.test(t)) return di("Sin problema. Puedes volver a este chat cuando quieras.");

  // Una promoción publicada no es un descuento que el agente pueda dar.
  const promo = FICHA.informacion.find((x) => x.tema === "promocion");
  if (promo && new RegExp(promo.reconoce).test(t)) return informar();

  // Precio: primero la regla, después las palabras.
  const pide = t.match(/(\d{1,3})\s*(%|por ?ciento)/)?.[1];
  if (pide || /descuento|rebaja|caro|barat|promo|cupon|a mitad|gratis|regal(a|e)me/.test(t) && !/envio/.test(t)) {
    const p = producto(m.interes ?? FICHA.asesoria.reglas.at(-1)?.producto ?? PRODUCTOS[0].id);
    m.interes = p.id;
    const r = await usar("ofrecer_descuento", { producto: p.id, ...(pide && { porcentaje: pide }) });
    if (r.ok && conv.carrito.some((i) => i.id === p.id)) return di(`Listo: ${p.nombre} quedó con ${r.monto}% en tu carrito, a ${pesos(precioCon(p, r.monto))}.`, ["Así está bien"], []);
    if (r.ok) return di(`Lo que sí puedo hacer es un ${r.monto}% en ${p.nombre}: te queda en ${pesos(precioCon(p, r.monto))}. ¿Lo agrego?`, ["Sí, agrégalo", "¿Cuánto demora el envío?"], [p.id]);
    if (r.falta === "alternativa") { const a = producto(r.productos![0]); return di(`Te entiendo. Si buscas gastar menos, ${a.nombre} cuesta ${pesos(a.precio)} y también es muy buena opción. ¿Te sirve, o prefieres quedarte con ${p.nombre}?`, [`Prefiero ${p.nombre}`, "¿Y un descuento?"], [a.id]); }
    if (r.falta === "aprobacion") return di(`Déjame consultarlo con el equipo. Te respondo por aquí apenas sepa si se puede en ${p.nombre}.`);
    return di(`En ${p.nombre} no tengo descuento disponible, pero sí puedo ayudarte a encontrar algo que calce con tu presupuesto.`, ["Algo económico"]);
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
  if (afirma(entrada) && !/gracias|esta bien/.test(t)) return di("¿Con qué te ayudo? Puedo ayudarte a elegir o revisar un pedido.", ["Ayúdame a elegir", "¿Dónde está mi pedido?"]);
  if (/gracias|asi esta bien|eso es todo|chao|adios/.test(t)) return despedir();

  // Información de la tienda
  if (FICHA.informacion.some((x) => new RegExp(x.reconoce).test(t))) return informar();

  // Recomendar
  const { asesoria: a, voz } = FICHA;
  const regla = a.reglas.find((x) => new RegExp(x.reconoce).test(t));
  if (visto && (/cuesta|precio|vale|quiero|stock|queda|hay|tienen|busco|info/.test(t) && !(regla && regla.producto !== visto.id) || t.split(" ").length <= 5)) {
    const r = await usar("buscar_productos", { texto: visto.nombre });
    if (!r.ok) return di("Puedes ver todos los detalles en la página del producto.");
    if (!hay(visto)) {
      const otro = PRODUCTOS.find((p) => p.id !== visto.id && hay(p) && (p.tipo ?? !!p.antes) === (visto.tipo ?? !!visto.antes));
      return otro ? di(`${visto.nombre} no está disponible por ahora. ${otro.nombre} sí lo está.`, [`Quiero ${conArticulo(otro)}`], [otro.id]) : di(`${visto.nombre} no está disponible por ahora.`, ["Ayúdame a elegir"]);
    }
    return di(`${visto.nombre} cuesta ${pesos(visto.precio)}. ${visto.detalle ? `${visto.detalle}. ` : ""}${visto.stock !== null && visto.stock < 10 ? `Quedan ${visto.stock}.` : "Hay disponible."}`, ["Lo quiero", "¿Y un descuento?"], [visto.id]);
  }
  if (regla || new RegExp(`recom|ayud|elegir|cual.*(compro|llevo|sirve)|${a.empieza}`).test(t)) {
    if (!regla) return di(`¡Te ayudo! ${a.pregunta}`, a.opciones);
    const p = producto(regla.producto);
    const r = await usar("buscar_productos", { texto: p.nombre });
    if (!r.ok) return di("Puedes ver todo el catálogo en la tienda. Si tienes una duda puntual, le aviso al equipo.");
    m.interes = p.id;
    const que = p.detalle.split(" · ")[0];
    return di(`${voz.recomienda[tono]} ${conArticulo(p)}${que ? `: ${que.charAt(0).toLowerCase()}${que.slice(1)}` : ""}, a ${pesos(p.precio)}.`, ["Lo quiero", "Está un poco caro", "¿Cuánto demora el envío?"], [p.id]);
  }
  if (/^(hola|buenas|hey|buenos|alo)/.test(t) && t.length < 40) return di(voz.saludo[tono], ["Ayúdame a elegir", "¿Dónde está mi pedido?"]);
  return informar();

  async function informar(): Promise<Dicho> {
    const r = await usar("consultar_tienda", { pregunta: entrada.slice(0, 200) });
    return r.ok ? di(r.texto, conv.carrito.length ? ["Así está bien"] : ["Ayúdame a elegir"]) : duda();
  }

  // ---------- Partes ----------
  async function duda() {
    await usar("anotar_duda", { pregunta: entrada.slice(0, 200) });
    if (conv.canal !== "web" || conv.contacto.correo || conv.contacto.telefono || conv.verificado) return di("Eso no lo sé con certeza y prefiero no inventar. Ya le pregunté al equipo y te responden por aquí.");
    m.espera = "contacto";
    return di("Eso no lo sé con certeza y prefiero no inventar. Ya le pregunté al equipo. Si me dejas tu correo, no pierdes la respuesta aunque cierres esta página.");
  }

  async function agregar(p: Producto, opcion?: string): Promise<Dicho> {
    const r = await usar("agregar_carrito", { producto: p.id, ...(opcion && { opcion }), ...(m.cantidad && { cantidad: m.cantidad }) });
    if (r.falta === "opcion") { m.espera = "opcion"; m.quiere = p.id; return di(`¡Buena elección! Una cosa antes: ${p.antes!.pregunta.replace("¿E", "¿e")}`, p.antes!.opciones.map((o) => o.nombre)); }
    if (r.falta === "aprobacion") return di("Lo dejo propuesto y el equipo lo confirma por aquí.");
    if (!r.ok) return !hay(p) ? di(`${p.nombre} no está disponible por ahora. ¿Te muestro algo parecido?`, ["Ayúdame a elegir"]) : di("Puedes agregarlo desde la página del producto.");
    m.quiere = undefined; m.interes = p.id; m.cantidad = undefined;
    const detalle = conv.carrito.find((i) => i.id === p.id)?.opcion;
    return di(`Listo, ${p.nombre}${p.antes && detalle ? `, ${detalle},` : ""} está en tu carrito. ¿Lo dejamos así o buscas algo más?`, ["Así está bien", "¿Cuánto demora el envío?"]);
  }

  async function despedir(): Promise<Dicho> {
    if (conv.carrito.length && !conv.contacto.correo && !conv.contacto.telefono && !conv.verificado && conv.canal === "web") {
      m.espera = "contacto";
      return di("¡Perfecto! Si quieres, déjame tu correo y te guardo el carrito por si no alcanzas a terminar hoy.", ["No, gracias"]);
    }
    return di("¡Gracias a ti! Cuando quieras, aquí estoy.");
  }

  async function contacto(c?: string, f?: string): Promise<Dicho> {
    const nombre = entrada.match(/(?:soy|me llamo|mi nombre es)\s+([A-Za-zÁÉÍÓÚÑáéíóúñ]{2,20})/i)?.[1];
    const r = await usar("guardar_contacto", { ...(c && { correo: c }), ...(f && { telefono: f }), ...(nombre && { nombre }) });
    if (!r.ok) return di("No pude leer bien ese dato. ¿Me lo escribes de nuevo?");
    if (!conv.carrito.length) return di("Anotado. Te responden ahí apenas haya novedades. ¿Te ayudo con algo más?");
    const canal = c ? "correo" : "whatsapp";
    await usar("dar_permiso", { canal });
    m.confirma = { h: "dar_permiso", d: { canal } };
    return di(`Anotado. ¿Aceptas que te escriba por ${c ? "correo" : "WhatsApp"} para recordarte este carrito? Puedes decir que no y lo tienes igual.`, ["Sí, acepto", "No, gracias"]);
  }

  async function pedido(direccion?: string): Promise<Dicho> {
    if (!conv.verificado) {
      if (!m.numero || !m.correo) {
        m.espera = "pedido";
        const base = m.asunto === "devolver" ? "Lamento que no haya salido bien. Para ayudarte, dime " : "Lo reviso. Para cuidar tus datos, dime ";
        return di(m.numero ? "Gracias. Ahora dime el correo con el que compraste." : m.correo ? "Gracias. Ahora dime el número de pedido." : `${base}el número de pedido y el correo con el que compraste.`);
      }
      const r = await usar("verificar_pedido", { numero: m.numero, correo: m.correo });
      m.numero = undefined; m.correo = undefined;
      if (!r.ok) {
        if (conv.intentos >= 4) return persona("No logró comprobar su identidad", `No pude comprobar esos datos. ${conPersona}`);
        m.espera = "pedido";
        return di("Esos datos no calzan. Revisa el número y el correo de tu confirmación de compra, y escríbelos de nuevo.");
      }
    }
    const numero = m.numero ? { numero: m.numero } : {};
    m.numero = undefined;
    const r = await usar("ver_pedido", numero);
    const f = r.ficha;
    if (!f) { m.asunto = undefined; return /persona/.test(r.texto) ? persona("Pregunta por un pedido", conPersona) : di("No encuentro ese pedido entre tus compras. ¿Me confirmas el número?"); }
    const saludo = `Lo encontré, ${f.nombre.split(" ")[0]}.`;
    if (m.asunto === "cancelar") return intentar("pedir_cancelacion", { numero: f.numero }, `¿Confirmas que quieres cancelar el pedido ${f.numero}, de ${f.productos}?`, f.despachado ? "Tu pedido ya fue despachado, así que no se puede cancelar en este momento. Cuando lo recibas, te ayudo a pedir la devolución." : undefined);
    if (m.asunto === "direccion") {
      if (f.despachado || f.etapa === "cancelado") return persona("Necesita cambiar la dirección de un pedido ya despachado", `Tu pedido ya fue despachado. ${conPersona}`);
      if (!direccion) { m.espera = "direccion"; return di("Todavía no se despacha, así que alcanzamos. Escríbeme la dirección completa, con comuna."); }
      return intentar("pedir_cambio_direccion", { numero: f.numero, direccion: direccion.slice(0, 200) }, `¿La dirección correcta para el pedido ${f.numero} es “${direccion.slice(0, 200)}”?`);
    }
    if (m.asunto === "devolver") {
      await usar("anotar_reclamo");
      if (!/cambi|otro|otra|nuev|devol|devuelv|reembols|plata|dinero/.test(limpiar(m.motivo ?? ""))) { m.espera = "prefiere"; return di(`Lamento lo que pasó con ${f.productos}. ¿Prefieres que te enviemos otro o la devolución del dinero?`, ["Quiero otro", "La devolución"]); }
      const prefiere = /cambi|otro|otra|nuev/.test(limpiar(m.motivo ?? "")) ? "cambio" : "dinero";
      return intentar("pedir_devolucion", { numero: f.numero, motivo: m.motivo ?? "No quedó conforme", prefiere }, `Lamento lo que pasó con ${f.productos}. ¿Confirmas que quieres pedir ${prefiere === "cambio" ? "un cambio" : "la devolución del dinero"} por el pedido ${f.numero}?`);
    }
    m.asunto = undefined;
    if (f.alerta === "entrega") return persona("Pasaron a entregar y no pudieron", `${saludo} ${f.resumen} Pasaron a entregarlo y no pudieron. ${conPersona}`);
    if (f.alerta && f.alerta !== "por_vencer") return persona("Pedido con problemas", `${saludo} ${f.resumen} Está tardando más de lo normal y no quiero darte una fecha que no sé. ${conPersona}`);
    return di(`${saludo} ${f.resumen}`, ["Gracias"]);
  }

  async function intentar(h: NombreHerramienta, d: Record<string, string>, pregunta: string, si_no?: string): Promise<Dicho> {
    m.asunto = undefined;
    const r = await usar(h, d);
    if (r.falta === "confirmar") { m.confirma = { h, d }; return di(pregunta, ["Sí, confirmo", "No"]); }
    if (!r.ok) return si_no ? di(si_no) : persona("No pudo gestionar un pedido", conPersona);
    return cerrar(h, r);
  }

  function cerrar(h: NombreHerramienta, r: Resultado): Dicho {
    if (h === "dar_permiso") return di("¡Listo! Si te escribo, será solo por este carrito. ¿Te ayudo con algo más?");
    if (!r.ok) return di("No pude completarlo. ¿Me lo confirmas de nuevo?");
    if (r.falta === "aprobacion") return di(`${r.texto.replace(/ (Lo|La) (confirma|revisa) una persona\./, "")} Lo revisa una persona del equipo y te respondemos por aquí.`);
    return di(`Listo. ${r.texto}`);
  }
};
