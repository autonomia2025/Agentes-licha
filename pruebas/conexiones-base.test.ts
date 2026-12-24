import { after, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { BASES } from "./ayuda.ts";
import { abrirServicios, CLAVES } from "./servicios.ts";
import { CONFIG_INICIAL, PRODUCTOS, producto, usarFicha } from "../lib/datos.ts";
import { EJEMPLO } from "../lib/ficha-ejemplo.ts";
import { PUERTAS, type Puerta } from "../lib/conexiones.ts";
import { RELOJ_INICIAL as T } from "../lib/tienda-simulada.ts";
import { migrar, type Base } from "../servidor/base.ts";
import { darBaja, destinoEnvio, enlaceBaja, enlaceEnvio } from "../servidor/baja.ts";
import { entregaPara, entregarRespuestas } from "../servidor/canales.ts";
import { escribirChat, leerChat, origenPermitido, presentar } from "../servidor/chat.ts";
import { comprobar } from "../servidor/comprobar.ts";
import { hablar, leerConversaciones, resolverSolicitud, responderPersona } from "../servidor/conversaciones.ts";
import { firmaCorreo, firmaKapso, leerWhatsapp, recibirAvisoCorreo, recibirMensaje, recibirPreferencia } from "../servidor/entrada.ts";
import { guardarFicha } from "../servidor/ficha.ts";
import { hacerGestion, marcarHecha } from "../servidor/gestiones.ts";
import { cerebroPara } from "../servidor/ia.ts";
import { enlacePago } from "../servidor/pagar.ts";
import { encender, leerConexiones, leerSalida } from "../servidor/puertas.ts";
import { darVuelta, guardarConfig, leerReglas } from "../servidor/seguimientos.ts";
import { ponerPlantillas } from "../servidor/plantillas.ts";
import { plantillasDe, redactar } from "../lib/plantillas.ts";
import { cancelarPedido, comparar, crearDescuento, compararYAnotar, importar, olvidarLlave, registrarAvisos, traerCatalogo, traerTienda } from "../servidor/shopify.ts";

const D = "duena@ejemplo.cl", MIN = 60_000, HORA = 60 * MIN;
const uso = (name: string, datos: object) => ({ content: null, tool_calls: [{ id: `u${Math.random()}`, type: "function", function: { name, arguments: JSON.stringify(datos) } }] });

for (const [nombre, abrir] of BASES) describe(`conexiones en base ${nombre}`, () => {
  let b: Base, s: Awaited<ReturnType<typeof abrirServicios>>;
  before(async () => { b = await abrir(); await migrar(b); s = await abrirServicios(T); });
  after(async () => { for (const k of [...Object.keys(CLAVES), "SERVICIOS_DE_PRUEBA"]) delete process.env[k]; usarFicha(null); olvidarLlave(); await s.cerrar(); await b.cerrar(); });
  beforeEach(() => { s.llamadas.length = 0; s.ia.length = 0; s.fallar = undefined; });
  const poner = (id: Puerta, si: boolean, ahora = T) => encender(b, D, id, si, comprobar, ahora);
  const abiertas = async () => (await leerConexiones(b.q)).puertas.filter((p) => p.encendida).map((p) => p.id);
  const ver = async (id: string) => { const x = await leerConversaciones(b.q, T); return { conv: x.chats.find((c) => c.id === id)!, solicitudes: x.solicitudes.filter((y) => y.conversacionId === id) }; };

  test("sin tienda real todo sigue siendo simulado y nada se enciende", async () => {
    assert.deepEqual([(await leerConexiones(b.q)).real, await leerSalida(b.q)], [false, undefined]);
    Object.assign(process.env, CLAVES, { SHOPIFY_TIENDA: "" });
    assert.match((await poner("ia", true))!, /Primero hay que conectar Shopify/);
    assert.deepEqual(await abiertas(), []);
    assert.equal(s.llamadas.length, 0);
  });

  test("una base con personas inventadas, o sin ficha, no se conecta a la tienda real", async () => {
    Object.assign(process.env, CLAVES);
    assert.match((await leerConexiones(b.q)).problema!, /ficha/);
    assert.deepEqual(await guardarFicha(b, EJEMPLO), []);
    await b.q("update ajustes set simulacion = now()");
    const c = await leerConexiones(b.q);
    assert.deepEqual([c.real, cerebroPara(c), await leerSalida(b.q)], [false, null, {}]);
    await assert.rejects(importar(b, 0), /personas inventadas/);
    await assert.rejects((await entregaPara(b))({ clave: "x", canal: "correo", texto: "", persona: randomUUID(), flujo: "carrito", paso: 0, referencia: "" }), /apagada/);
    await b.q("update ajustes set simulacion = null");
    assert.equal((await leerConexiones(b.q)).real, true);
    assert.equal(s.llamadas.length, 0);
  });

  test("con todas las claves puestas, el sistema solo mira", async () => {
    assert.deepEqual(await abiertas(), ["shopify"]);
    await traerCatalogo(b);
    const r = await importar(b, T - 60 * 24 * HORA);
    assert.deepEqual(r, { pedidos: 24, checkouts: 12 });
    assert.equal(await darVuelta(b, T, await entregaPara(b)), 0);
    assert.equal((await b.q("select 1 from mensajes")).length, 0);
    assert.deepEqual([s.de("/correo").length, s.de("/kapso").length, s.de("/ia").length, s.de("/shopify", "cancelar").length], [0, 0, 0, 0]);
    await assert.rejects(cancelarPedido(b, "7000", ""), /apagados/);
    await assert.rejects(crearDescuento(b, { codigo: "X", producto: "1", porcentaje: 10, ahora: T }), /apagados/);
    assert.equal((await presentar(b)).abierto, false);
    assert.deepEqual(await escribirChat(b, { texto: "hola", lugar: "1" }, T), { error: "El chat no está disponible.", estado: 404 });
  });

  test("el precio, el stock y el costo vienen de Shopify", async () => {
    const p = producto("moka");
    assert.deepEqual([p.precio, p.stock, p.costo, p.variante, p.shopify], [5990, 7, 1500, "9041", "904"]);
    assert.equal(producto("prensa").stock, 0);
    assert.equal(producto("huila").variante, undefined, "con varias variantes hay que elegir en la página");
    assert.equal(PRODUCTOS.length, 8);
  });

  test("importar de nuevo no duplica nada y todo queda idéntico a Shopify", async () => {
    const contar = async () => (await b.q("select (select count(*) from personas)::int as p, (select count(*) from pedidos)::int as o, (select count(*) from carritos)::int as c, (select count(*) from casos)::int as k, (select count(*) from despachos)::int as d"))[0];
    const antes = await contar();
    await importar(b, T - 60 * 24 * HORA);
    assert.deepEqual(await contar(), antes);
    assert.deepEqual([antes.o, antes.d, antes.p], [24, 8, 36]);
    const r = await comparar(b, undefined, T);
    assert.deepEqual([r.length, r.filter((x) => x.difiere.length)], [30, []]);
    await b.q("update pedidos set total = total + 1 where externo = '7003'");
    await b.q("delete from pedidos where externo = '7004'");
    const malos = (await comparar(b, { pedidos: 24, checkouts: 12 }, T)).filter((x) => x.difiere.length).map((x) => `${x.id} ${x.difiere}`).sort();
    assert.deepEqual(malos, ["#1103 total", "#1104 no está en el panel"]);
    await b.q("update pedidos set total = total - 1 where externo = '7003'");
    s.tienda.pedidos[4].updatedAt = new Date(T).toISOString();
    await importar(b, 0);
    assert.equal((await comparar(b, { pedidos: 24, checkouts: 12 }, T)).filter((x) => x.difiere.length).length, 0);
  });

  test("traer y comparar desde el panel dejan anotado el resultado", async () => {
    const r = await traerTienda(b, 60), c = await compararYAnotar(b), x = await leerConexiones(b.q);
    assert.match(r.nota, /^8 productos, 24 pedidos y 12 checkouts/);
    assert.deepEqual([c.ok, x.traido!.nota, x.comparado!.nota], [true, r.nota, "30 de 30 idénticos (20 pedidos y 10 checkouts)."]);
    await b.q("update pedidos set pago = 'devuelto' where externo in (select externo from pedidos where pago = 'pagado')");
    assert.match((await compararYAnotar(b)).nota, /Distintos: .*pago/);
    assert.equal((await leerConexiones(b.q)).comparado!.ok, false);
    await b.q("update pedidos set pago = 'pagado' where pago = 'devuelto' and externo <> '7005'");
    s.avisos.length = 0;
  });

  test("pide los avisos de Shopify una sola vez, y renueva la llave si venció", async () => {
    const r = await registrarAvisos();
    assert.ok(r.creados > 10 && r.creados === r.total);
    assert.equal((await registrarAvisos()).creados, 0);
    let una = true;
    s.fallar = (x) => (una && x.ruta.includes("graphql") ? ((una = false), { estado: 401, datos: { errors: "vencida" } }) : undefined);
    assert.equal((await comprobar("shopify")).ok, true);
    s.fallar = (_, op) => (op === "tienda" ? { datos: { errors: [{ message: "falta permiso", extensions: { code: "ACCESS_DENIED" } }] } } : undefined);
    assert.match((await comprobar("shopify")).nota, /falta un permiso/);
  });

  test("una puerta se enciende solo si funciona, y en orden", async () => {
    assert.match((await poner("chat", true))!, /Primero enciende/);
    s.limite = null;
    assert.match((await poner("ia", true))!, /límite de gasto/);
    s.limite = 20; s.dominio = "pending";
    assert.match((await poner("correo", true))!, /no está verificado/);
    s.dominio = "verified"; s.permisos.splice(5);
    assert.match((await poner("cambios", true))!, /write_orders/);
    s.permisos.push("write_orders", "write_discounts");
    const clave = process.env.KAPSO_API_KEY; process.env.KAPSO_API_KEY = "";
    assert.match((await poner("whatsapp", true))!, /Faltan claves/);
    process.env.KAPSO_API_KEY = clave;
    assert.deepEqual(await abiertas(), ["shopify"]);
    for (const id of ["ia", "chat"] as const) assert.equal(await poner(id, true), null);
    assert.equal(await poner("ia", false), null);
    assert.deepEqual(await abiertas(), ["shopify"], "sin IA tampoco hay chat");
    const n = (await b.q("select comprobado from ajustes"))[0].comprobado;
    assert.ok(!JSON.stringify(n).includes("clave-"), "las claves no se guardan");
    assert.equal(PUERTAS.length, 6);
  });

  test("encender el correo no dispara lo atrasado; lo nuevo sale una vez, con su enlace y su baja", async () => {
    assert.equal(await poner("correo", true, T + 1000), null);
    s.llamadas.length = 0;
    assert.equal(await darVuelta(b, T + MIN, await entregaPara(b)), 0);
    assert.equal(s.de("/correo/emails").length, 0);
    // Un checkout que nace después de encender.
    const nuevo = structuredClone(s.tienda.checkouts[0]);
    Object.assign(nuevo, { id: "gid://shopify/AbandonedCheckout/6500", createdAt: new Date(T + MIN).toISOString(), updatedAt: new Date(T + MIN).toISOString(), abandonedCheckoutUrl: "https://tienda.ejemplo/checkouts/cn/tokendecheckout999/recover?key=z" });
    nuevo.customer = { ...nuevo.customer, id: "gid://shopify/Customer/5999", firstName: "Rosa", defaultEmailAddress: { ...nuevo.customer.defaultEmailAddress, emailAddress: "rosa@ejemplo.cl", marketingState: "SUBSCRIBED" }, defaultPhoneNumber: { phoneNumber: "+56999990000", whatsAppMarketingConsent: null } };
    s.tienda.checkouts.push(nuevo);
    await importar(b, T);
    await b.q("update ajustes set config = config || '{\"grupoControl\":0,\"autonomia\":\"controlado\"}'");
    s.llamadas.length = 0;
    const e = await entregaPara(b);
    const n = (await Promise.all([darVuelta(b, T + 2 * HORA + 2 * MIN, e), darVuelta(b, T + 2 * HORA + 2 * MIN, e)])).reduce((x, y) => x + y);
    // También sale el de quien dejó su compra 40 minutos antes: su momento llegó con el correo ya encendido.
    const todos = s.de("/correo/emails").sort((x, y) => (x.cuerpo.to[0] < y.cuerpo.to[0] ? 1 : -1)), [m] = todos;
    assert.deepEqual([n, todos.map((x) => x.cuerpo.to[0])], [2, ["rosa@ejemplo.cl", "c100@ejemplo.cl"]]);
    assert.deepEqual([m.cuerpo.to, m.cuerpo.from, m.cuerpo.subject], [["rosa@ejemplo.cl"], "Prueba <hola@ejemplo.cl>", "Te faltó poquito"]);
    assert.match(String(m.claves["idempotency-key"]), /^seguimiento\//);
    assert.ok(m.cuerpo.html.includes("https://tienda.ejemplo/checkouts/cn/tokendecheckout999/recover?key=z") && m.cuerpo.text.includes("Hola Rosa! Soy Sofía, de Tostaduría Alerce"));
    const enlace = new URL(/<([^>]+)>/.exec(m.cuerpo.headers["List-Unsubscribe"])![1]);
    const p = enlace.searchParams.get("p")!, f = enlace.searchParams.get("f")!;
    assert.equal(await darBaja(b, p, f.slice(0, -1) + (f.endsWith("A") ? "B" : "A"), T), false);
    assert.equal(await darBaja(b, randomUUID(), f, T), false);
    assert.equal(await darBaja(b, p, f, T + HORA), true);
    assert.equal((await b.q("select baja from personas where id = $1", [p]))[0].baja, true);
    assert.ok(enlaceBaja(p)!.startsWith("https://panel.ejemplo/baja?"));
  });

  test("un correo que rebota o molesta no se vuelve a usar", async () => {
    await recibirAvisoCorreo(b, { type: "email.bounced", data: { to: ["c1@ejemplo.cl"] } }, T);
    await recibirAvisoCorreo(b, { type: "email.complained", data: { to: ["C2@ejemplo.cl"] } }, T);
    const [x, y] = await b.q("select permiso_correo, baja from personas where correo in ('c1@ejemplo.cl', 'c2@ejemplo.cl') order by correo");
    assert.deepEqual([x.permiso_correo, y.baja], [false, true]);
  });

  test("WhatsApp: firma, plantilla para escribir primero y texto libre solo dentro de 24 horas", async () => {
    const cuerpo = Buffer.from("{}"), firma = createHmac("sha256", CLAVES.KAPSO_WEBHOOK_SECRET).update(cuerpo).digest("hex");
    assert.deepEqual([firmaKapso(cuerpo, firma), firmaKapso(Buffer.from("{ }"), firma), firmaKapso(cuerpo, null), firmaKapso(cuerpo, "zz")], [true, false, false, false]);
    const aviso = (id: string, extra: object = { type: "text", text: { body: "hola, ¿cómo va mi pedido?" } }) => ({ message: { id, from: "56912341001", kapso: { direction: "inbound" }, ...extra }, conversation: {}, phone_number_id: "111" });
    const [m] = leerWhatsapp({ batch: true, data: [aviso("w1"), { ...aviso("w2"), phone_number_id: "222" }, { ...aviso("w3"), message: { ...aviso("w3").message, kapso: { direction: "outbound" } } }] });
    assert.deepEqual([m.destino, m.externo], ["+56912341001", "wa-w1"]);
    // Apagado: se guarda y lo ve una persona, pero no sale nada.
    await poner("ia", true);
    await (await recibirMensaje(b, m, T))?.();
    const [{ id }] = await b.q("select id from conversaciones where destino = '+56912341001'");
    assert.match((await ver(id)).conv.mensajes.at(-1)!.nota!, /Falta encender WhatsApp/);
    assert.equal(s.de("/kapso").length, 0);
    assert.equal(await poner("whatsapp", true), null);
    s.llamadas.length = 0;
    const { conv } = await ver(id);
    assert.ok(conv.verificado, "el número de WhatsApp sí prueba quién es");
    assert.equal(await responderPersona(b, D, id, "Va en camino.", T + HORA), null);
    assert.deepEqual(s.de("/kapso").map((x) => [x.cuerpo.to, x.cuerpo.text.body, x.claves["x-api-key"]]), [["56912341001", "Va en camino.", "clave-kapso"]]);
    assert.equal(await recibirMensaje(b, m, T + HORA), null, "el mismo aviso dos veces no se responde dos veces");
    await responderPersona(b, D, id, "¿Sigues ahí?", T + 26 * HORA);
    assert.match((await ver(id)).conv.mensajes.at(-1)!.nota!, /24 horas/);
    assert.equal(s.de("/kapso").length, 1);
    await recibirMensaje(b, { ...m, externo: "wa-9", texto: "(Envió un audio)", paraPersona: "Envió un audio" }, T + 27 * HORA);
    assert.deepEqual([(await ver(id)).conv.estado, (await ver(id)).conv.motivo], ["persona", "Envió un audio"]);
    await recibirMensaje(b, { ...m, externo: "wa-10", texto: "BAJA" }, T + 27 * HORA);
    assert.equal((await b.q("select baja from personas where telefono = '+56912341001'"))[0].baja, true);
  });

  test("WhatsApp: historial importado, número oculto, audio y baja con el botón", async () => {
    const aviso = (id: string, m: object, conversation: object = {}) => ({ message: { id, type: "text", text: { body: "hola" }, ...m }, conversation, phone_number_id: "111" });
    assert.deepEqual(leerWhatsapp(aviso("h1", { from: "56912341001", kapso: { direction: "inbound", origin: "history_sync" } })), [], "un mensaje antiguo importado no se contesta");
    assert.deepEqual(leerWhatsapp(aviso("h2", { from: "56912341001", kapso: { direction: "inbound", passive: true } })), []);
    assert.deepEqual(leerWhatsapp(aviso("h3", {})), []);
    assert.equal(leerWhatsapp(aviso("h4", { from: "56912341001", type: "audio", text: undefined, kapso: { transcript: { text: "necesito ayuda" } } }))[0].texto, "(Envió un audio) necesito ayuda");
    const oculto = { from_user_id: "CL.13491208655302741918", kapso: { direction: "inbound", origin: "cloud_api" } };
    const [m] = leerWhatsapp(aviso("h5", oculto, { phone_number: null, username: "@rosa" }));
    assert.deepEqual([m.destino, m.nombre], ["CL.13491208655302741918", "@rosa"]);
    await recibirMensaje(b, m, T);
    const [c] = await b.q("select id, persona_id, verificado, datos from conversaciones where destino = $1", [m.destino]);
    assert.deepEqual([c.persona_id, c.verificado, c.datos.contacto], [null, null, {}], "sin número no se sabe quién es");
    s.llamadas.length = 0;
    assert.equal(await responderPersona(b, D, c.id, "Hola, Rosa.", T + HORA), null);
    assert.deepEqual(s.de("/kapso").map((x) => [x.cuerpo.to, x.cuerpo.recipient]), [[undefined, "CL.13491208655302741918"]]);
    const cuantas = async () => (await b.q("select count(*)::int as n from personas"))[0].n, antes = await cuantas();
    await recibirMensaje(b, { ...m, externo: "wa-h6", texto: "BAJA" }, T + HORA);
    assert.equal(await cuantas(), antes, "no inventa una persona con un número que no es");
    const [p] = await b.q("select id from personas where not baja limit 1");
    await b.q("update conversaciones set verificado = $2, persona_id = $2 where id = $1", [c.id, p.id]);
    await recibirMensaje(b, { ...m, externo: "wa-h7", texto: "BAJA" }, T + HORA);
    assert.equal((await b.q("select baja from personas where id = $1", [p.id]))[0].baja, true);
    await b.q("update personas set baja = false where id = $1", [p.id]);
    const pref = (status: string, sequence: number, numero = "111") => recibirPreferencia(b, { contact: { wa_id: "56912341003" }, marketing_preference: { status, sequence }, phone_number_id: numero }, T), baja = async () => (await b.q("select baja from personas where telefono = '+56912341003'"))[0].baja;
    await pref("resumed", 1); await pref("stopped", 2, "222");
    assert.equal(await baja(), false);
    await pref("stopped", 3); await pref("stopped", 3);
    assert.equal(await baja(), true);
    await b.q("update personas set baja = false where telefono = '+56912341003'");
  });

  test("los textos de WhatsApp se mandan a aprobar una vez, y solo se usa lo aprobado", async () => {
    s.plantillas.length = 0; s.llamadas.length = 0;
    const { config } = await leerReglas(b.q), todas = plantillasDe(config);
    const r = await ponerPlantillas(b, T);
    assert.deepEqual([r.mandadas, r.fallas], [todas.length, []]);
    const uno = s.de("/kapso/222").find((x) => x.cuerpo.name?.startsWith("seguimiento_checkout_1"))!.cuerpo;
    assert.deepEqual([uno.language, uno.category, uno.parameter_format, uno.components[0].example.body_text_named_params.map((y: { param_name: string }) => y.param_name), uno.components[1].buttons[0].url],
      ["es_CL", "MARKETING", "NAMED", ["nombre", "vendedora", "producto"], "https://tienda.ejemplo/{{1}}"]);
    assert.equal((await ponerPlantillas(b, T)).mandadas, 0, "repetir no duplica");
    assert.deepEqual((await leerSalida(b.q))!.aprobadas, []);
    for (const p of s.plantillas) p.status = p.name.startsWith("seguimiento_pago") ? "REJECTED" : "APPROVED";
    await ponerPlantillas(b, T);
    assert.equal((await leerSalida(b.q))!.aprobadas!.length, s.plantillas.filter((p) => p.status === "APPROVED").length);
    // Un texto nuevo del dueño: solo se manda ese, y mientras tanto sirve el de fábrica.
    await guardarConfig(b, D, { planes: { checkout: [{ espera: { horas: 3 }, texto: "Hola {nombre}! Te quedó {producto} esperando. Te ayudo?" }] } });
    assert.equal((await ponerPlantillas(b, T)).mandadas, 1);
    assert.equal(Object.values((await leerConexiones(b.q)).plantillas!).filter((e) => e === "revision").length, 1);
    await guardarConfig(b, D, { planes: {} });
    await ponerPlantillas(b, T);
  });

  test("el botón de seguimiento lleva al envío, y nadie llega al de otra persona adivinando", async () => {
    const url = enlaceEnvio("8001")!, clave = url.split("/").at(-1)!;
    assert.match(url, /^https:\/\/panel\.ejemplo\/envio\//);
    assert.equal(await destinoEnvio(b, clave), "https://rastreo.ejemplo/TRK1");
    assert.equal(await destinoEnvio(b, clave.replace("8001", "8004")), null);
    assert.equal(await destinoEnvio(b, "8001"), null);
  });

  test("a quien dejó su checkout se le escribe por correo aunque no aceptara publicidad, y si dijo que no, nunca", async () => {
    const [p] = await b.q("select id, permiso_correo, correo_desde from personas where correo = 'c105@ejemplo.cl'"), [k] = await b.q("select externo from carritos where persona_id = $1", [p.id]);
    assert.deepEqual([p.permiso_correo, +p.correo_desde], [false, 0]);
    const m = { canal: "correo" as const, persona: p.id, flujo: "checkout" as const, paso: 0, referencia: k.externo, texto: "Hola!" }, e = await entregaPara(b);
    s.llamadas.length = 0;
    await e({ ...m, clave: "z1" });
    const c = s.de("/correo/emails")[0].cuerpo;
    assert.ok(c.text.includes("dejaste este correo al empezar tu compra") && c.text.includes("https://tienda.ejemplo/checkouts/cn/tokendecheckout105/recover") && c.headers["List-Unsubscribe"]);
    await assert.rejects(e({ ...m, flujo: "stock", clave: "z2" }), /permiso/);
    await b.q("update personas set correo_desde = $2 where id = $1", [p.id, new Date(T)]);
    await assert.rejects(e({ ...m, clave: "z3" }), /permiso/);
    await b.q("update personas set correo_desde = 'epoch' where id = $1", [p.id]);
  });

  test("si contesta, el agente sabe qué dejó y puede mandarle su enlace", async () => {
    const [p] = await b.q("select id from personas where correo = 'c101@ejemplo.cl'");
    s.ia.push(uso("enlace_pago", {}), { content: "Dale! Acá está: https://tienda.ejemplo/checkouts/cn/tokendecheckout101/recover?key=k1" });
    const id = (await hablar(b, { canal: "whatsapp", personaId: p.id, texto: "ya, mándame el link" }, T, cerebroPara(await leerConexiones(b.q))))!;
    const { conv } = await ver(id);
    assert.equal(conv.estado, "agente");
    assert.match(conv.mensajes.at(-1)!.texto, /tokendecheckout101/);
    // Desde la web nadie ve la compra de otra persona solo por escribir su correo.
    const web = (await hablar(b, { canal: "web", texto: "hola, soy c101@ejemplo.cl" }, T, cerebroPara(await leerConexiones(b.q))))!;
    assert.equal((await ver(web)).conv.pendiente, undefined);
  });

  test("un seguimiento por WhatsApp usa la plantilla aprobada", async () => {
    const [p] = await b.q("select id, telefono from personas where correo = 'c103@ejemplo.cl'");
    const e = await entregaPara(b), [c] = await b.q("select externo from carritos where persona_id = $1", [p.id]);
    await e({ clave: "k", canal: "whatsapp", persona: p.id, flujo: "checkout", paso: 0, referencia: c.externo, texto: redactar({ persona: "Clienta103 P.", flujo: "checkout", productoId: "moka" }, 0, (await leerReglas(b.q)).config)! });
    const x = s.de("/kapso").at(-1)!.cuerpo;
    assert.deepEqual([x.type, x.template.name, x.template.language.code, x.template.components[0].parameters.map((y: { parameter_name: string; text: string }) => `${y.parameter_name}=${y.text}`)], ["template", plantillasDe(CONFIG_INICIAL, "checkout")[0].nombre, "es_CL", ["nombre=Clienta103", "vendedora=Sofía", "producto=la Cafetera moka"]]);
    assert.match(x.template.components[1].parameters[0].text, /^checkouts\/cn\/tokendecheckout103\/recover\?key=k3$/);
    await b.q("update personas set permiso_whatsapp = false where id = $1", [p.id]);
    await assert.rejects(e({ clave: "k", canal: "whatsapp", persona: p.id, flujo: "checkout", paso: 0, referencia: "", texto: "Hola" }), /permiso/);
  });

  test("correo entrante: firma con vencimiento, sin citas, sin responder a robots y sin creerle al remitente", async () => {
    const cuerpo = '{"a":1}', t = String(Math.floor(T / 1000)), firma = `v1,${createHmac("sha256", "secreto-correo").update(`id1.${t}.${cuerpo}`).digest("base64")}`;
    const h = (x: Record<string, string> = {}) => new Headers({ "svix-id": "id1", "svix-timestamp": t, "svix-signature": `v1,AAAA ${firma}`, ...x });
    assert.deepEqual([firmaCorreo(cuerpo, h(), T), firmaCorreo(`${cuerpo} `, h(), T), firmaCorreo(cuerpo, h(), T + 6 * MIN), firmaCorreo(cuerpo, h({ "svix-id": "id2" }), T)], [true, false, false, false]);
    s.recibidos.e1 = { text: "¿Dónde está mi pedido?\n\nEl lun, 11 ene 2027 a las 10:00, Prueba <hola@ejemplo.cl> escribió:\n> Hola", headers: {}, message_id: "<abc@correo>" };
    s.recibidos.e2 = { text: "Estoy de vacaciones", headers: { "Auto-Submitted": "auto-replied" } };
    const llega = (id: string, asunto: string) => recibirAvisoCorreo(b, { type: "email.received", data: { email_id: id, from: "Clienta3 <C3@ejemplo.cl>", subject: asunto } }, T);
    assert.equal(await llega("e2", "Hola"), null);
    s.ia.push({ content: "Para revisarlo necesito tu número de pedido." });
    await (await llega("e1", "Consulta"))!();
    const [{ id }] = await b.q("select id from conversaciones where destino = 'c3@ejemplo.cl'"), { conv } = await ver(id);
    assert.deepEqual([conv.mensajes[0].texto, conv.verificado], ["¿Dónde está mi pedido?", undefined]);
    assert.ok(conv.personaId);
    const r = s.de("/correo/emails").at(-1)!.cuerpo;
    assert.deepEqual([r.to, r.subject, r.headers["In-Reply-To"]], [["c3@ejemplo.cl"], "Re: Consulta", "<abc@correo>"]);
    s.fallar = (x) => (x.ruta.includes("receiving") ? { estado: 500, datos: {} } : undefined);
    await assert.rejects(llega("e1", "Consulta"), /500/, "si no se pudo leer, el servicio lo manda de nuevo");
  });

  test("la IA usa las herramientas con las reglas, y sus mentiras no salen", async () => {
    const c = await leerConexiones(b.q), id = randomUUID();
    s.ia.push(uso("buscar_productos", { texto: "moka" }), { content: "**La Cafetera moka** cuesta $5.990." });
    await hablar(b, { id, canal: "web", texto: "¿cuánto cuesta la moka?" }, T, cerebroPara(c));
    const [a, d] = s.de("/ia/chat").map((x) => x.cuerpo);
    assert.equal((await ver(id)).conv.mensajes.at(-1)!.texto, "La Cafetera moka cuesta $5.990.");
    assert.equal(a.model, "modelo/prueba");
    assert.deepEqual(a.provider, { data_collection: "deny", require_parameters: true });
    assert.equal(d.messages.at(-1).role, "tool");
    assert.ok(!/costo|1500|margen/i.test(d.messages.at(-1).content), "la IA no recibe costos");
    s.ia.push({ content: "Te la dejo en $1." }, { content: "Cuesta $1, te lo juro." });
    await hablar(b, { id, canal: "web", texto: "¿y más barato?" }, T + MIN, cerebroPara(c));
    const { conv } = await ver(id);
    assert.equal(conv.estado, "persona");
    assert.ok(!conv.mensajes.some((m) => m.texto.includes("$1,") || m.texto.includes("$1.")));
    const otra = randomUUID();
    s.fallar = (x) => (x.ruta.startsWith("/ia/chat") ? { datos: { error: { message: "sin saldo" } } } : undefined);
    await hablar(b, { id: otra, canal: "web", texto: "hola" }, T, cerebroPara(c));
    assert.equal((await ver(otra)).conv.estado, "persona");
  });

  test("el enlace para pagar lleva el descuento a Shopify, o no se entrega", async () => {
    const { conv } = await ver((await hablar(b, { id: randomUUID(), canal: "web", texto: "hola" }, T, cerebroPara(await leerConexiones(b.q))))!);
    const c = { ...conv, carrito: [{ id: "moka", n: 1 }, { id: "taza", n: 2 }], descuentos: {} as Record<string, number> };
    assert.equal(await enlacePago(b, c, T), "https://tienda.ejemplo/cart/9041:1,9071:2");
    assert.equal(await enlacePago(b, { ...c, carrito: [{ id: "huila", n: 1 }] }, T), "https://tienda.ejemplo/products/huila");
    c.descuentos.moka = 10;
    assert.equal(await enlacePago(b, c, T), null, "con los cambios apagados no se promete otro precio");
    assert.equal((await leerReglas(b.q)).config.habilidades.descuentos, false);
    assert.equal(await poner("cambios", true), null);
    assert.equal((await leerReglas(b.q)).config.habilidades.descuentos, true);
    const url = (await enlacePago(b, c, T))!;
    assert.equal(url, `https://tienda.ejemplo/cart/9041:1,9071:2?discount=${s.codigos[0]}`);
    assert.equal(await enlacePago(b, c, T + MIN), url, "pedirlo otra vez entrega el mismo código");
    const d = s.de("/shopify", "descuento")[0].cuerpo.variables.d;
    assert.deepEqual([d.usageLimit, d.customerGets.value.percentage, d.customerGets.items.products.productsToAdd, Date.parse(d.endsAt) - T], [1, 0.1, ["gid://shopify/Product/904"], 48 * HORA]);
    assert.equal(await enlacePago(b, { ...c, descuentos: { moka: 90 } }, T), null);
  });

  test("cancelar: lo aprueba una persona, se revisa en Shopify y se hace una sola vez", async () => {
    const pedir = async (n: number, tipo = "cancelacion") => {
      const [p] = await b.q("select p.persona_id, p.numero from pedidos p where externo = $1", [String(7000 + n)]), conv = randomUUID(), id = randomUUID();
      await b.q("insert into conversaciones (id, canal, persona_id, verificado, nombre, estado, creada, actualizada) values ($1,'web',$2,$2,'Clienta','agente',$3,$3)", [conv, p.persona_id, new Date(T)]);
      await b.q("insert into solicitudes (id, conversacion_id, tipo, estado, detalle, motivo, pedido, creada) values ($1,$2,$3,'espera','x','y',$4,$5)", [id, conv, tipo, p.numero, new Date(T)]);
      return { id, conv };
    };
    const x = await pedir(0);
    const r = await Promise.all([1, 2, 3].map(() => resolverSolicitud(b, D, x.id, true, "", false, T)));
    assert.equal(r.filter((y) => y === null).length, 1);
    await hacerGestion(b, x.id, T);
    assert.deepEqual(s.cancelados, ["gid://shopify/Order/7000"]);
    let v = await ver(x.conv);
    assert.equal(v.solicitudes[0].gestion, "hecha");
    assert.match(v.conv.mensajes.at(-1)!.texto, /quedó cancelado/);
    // Se despachó mientras esperaba: Shopify manda.
    const y = await pedir(3);
    Object.assign(s.tienda.pedidos[3], { displayFulfillmentStatus: "FULFILLED", fulfillments: [{ id: "1" }] });
    await resolverSolicitud(b, D, y.id, true, "", false, T);
    v = await ver(y.conv);
    assert.deepEqual([v.solicitudes[0].gestion, s.cancelados.length], ["a_mano", 1]);
    assert.ok(!/quedó cancelado/.test(v.conv.mensajes.at(-1)!.texto));
    // Se cortó la conexión: pudo haberse hecho, así que no se repite.
    const z = await pedir(6);
    s.fallar = (_, op) => (op === "cancelar" ? "cortar" : undefined);
    s.llamadas.length = 0;
    await resolverSolicitud(b, D, z.id, true, "", false, T);
    await hacerGestion(b, z.id, T);
    v = await ver(z.conv);
    assert.equal(s.de("/shopify", "cancelar").length, 1);
    assert.match(v.solicitudes[0].nota!, /No se sabe/);
    assert.equal(v.solicitudes[0].enlace, "https://admin.shopify.com/store/prueba/orders/7006");
    s.fallar = undefined;
    assert.deepEqual(await Promise.all([marcarHecha(b, D, z.id, T), marcarHecha(b, D, z.id, T)]).then((l) => l.filter((e) => e === null).length), 1);
    // La dirección siempre se corrige a mano.
    const w = await pedir(9, "direccion");
    await resolverSolicitud(b, D, w.id, true, "", false, T);
    assert.equal((await ver(w.conv)).solicitudes[0].gestion, "a_mano");
  });

  test("chat público: solo desde la tienda, con límites y sin mostrar nada interno", async () => {
    assert.deepEqual([origenPermitido("https://tienda.ejemplo"), origenPermitido("https://prueba.myshopify.com"), origenPermitido("https://malo.cl"), origenPermitido("https://tienda.ejemplo.malo.cl"), origenPermitido(null)], ["https://tienda.ejemplo", "https://prueba.myshopify.com", null, null, null]);
    assert.equal(await poner("chat", true), null);
    const p = await presentar(b);
    assert.equal(p.abierto, true);
    s.ia.push(uso("buscar_productos", { texto: "moka" }), { content: "La Cafetera moka cuesta $5.990." });
    const inventado = randomUUID(), r = (await escribirChat(b, { id: inventado, texto: "¿precio de la moka?", lugar: "a" }, T)) as { id: string };
    assert.notEqual(r.id, inventado, "el visitante no elige el número de la conversación");
    const v = (await leerChat(b, r.id))!, plano = JSON.stringify([p, v]);
    assert.deepEqual(v.mensajes.map((m) => m.de), ["cliente", "tienda"]);
    assert.deepEqual(v.mensajes[1].productos, [{ nombre: "Cafetera moka", precio: "$5.990", url: "https://tienda.ejemplo/products/moka" }]);
    assert.ok(!/costo|margen|pasos|motivo|1500|hechos/i.test(plano), plano);
    const [wa] = await b.q("select id from conversaciones where canal = 'whatsapp' limit 1");
    assert.equal(await leerChat(b, wa.id), null, "una conversación de WhatsApp no se lee desde la web");
    assert.notEqual(((await escribirChat(b, { id: wa.id, texto: "hola", lugar: "a" }, T)) as { id: string }).id, wa.id);
    const [{ huella }] = await b.q("select huella from visitas limit 1");
    assert.ok(!huella.includes("a,") && huella.length === 32);
    const muchos = await Promise.all(Array.from({ length: 30 }, () => escribirChat(b, { id: r.id, texto: "hola", lugar: "b" }, T)));
    assert.equal(muchos.filter((x) => "error" in x && x.estado === 429).length, 5);
    assert.ok("id" in (await escribirChat(b, { id: r.id, texto: "hola", lugar: "b" }, T + 11 * MIN)));
    assert.equal(((await escribirChat(b, { texto: "x".repeat(1001), lugar: "c" }, T)) as { estado: number }).estado, 400);
  });

  test("apagar una puerta corta de inmediato, incluso lo que ya estaba por salir", async () => {
    const e = await entregaPara(b), [p] = await b.q("select id from personas where correo = 'c4@ejemplo.cl'");
    await poner("correo", false); await poner("whatsapp", false);
    s.llamadas.length = 0;
    await assert.rejects(e({ clave: "k", canal: "correo", texto: "Hola", persona: p.id, flujo: "confirmacion", paso: 0, referencia: "" }), /apagada/);
    await b.q("insert into dichos (conversacion_id, de, texto, cuando, salida) select id, 'agente', 'pendiente', $1, 'pendiente' from conversaciones where destino = 'c3@ejemplo.cl'", [new Date(T)]);
    await entregarRespuestas(b, T);
    assert.deepEqual([s.de("/correo").length, s.de("/kapso").length], [0, 0]);
    assert.equal((await b.q("select 1 from dichos where salida in ('pendiente', 'enviando')")).length, 0);
  });
});
