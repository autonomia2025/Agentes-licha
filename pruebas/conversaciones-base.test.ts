import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { BASES } from "./ayuda.ts";
import type { Cerebro } from "../lib/agente.ts";
import { avisos, RELOJ_INICIAL as T } from "../lib/tienda-simulada.ts";
import { migrar, type Base } from "../servidor/base.ts";
import { atenderPendientes, cambiarEstado, hablar, leerConversaciones, leerSaber, limpiarConversaciones, resolverSolicitud, responderPersona, sembrarConversaciones } from "../servidor/conversaciones.ts";
import { leerCasos } from "../servidor/seguimientos.ts";
import { leerTienda, recibir } from "../servidor/tienda.ts";

const D = "duena@ejemplo.cl", MIN = 60_000;
for (const [nombre, abrir] of BASES) describe(`conversaciones en base ${nombre}`, () => {
  let b: Base;
  before(async () => { b = await abrir(); await migrar(b); for (const e of avisos(24)) if (e.ocurrido <= T) await recibir(b, e); });
  after(() => b.cerrar());
  const charla = async (dice: string[], x: { ahora?: number; cerebro?: Cerebro; canal?: "web" | "whatsapp"; personaId?: string } = {}) => {
    const id = randomUUID();
    for (const [i, texto] of dice.entries()) await hablar(b, { id, canal: x.canal ?? "web", texto, personaId: x.personaId }, (x.ahora ?? T) + i * MIN, x.cerebro);
    return id;
  };
  const ver = async (id: string) => { const { chats, solicitudes } = await leerConversaciones(b.q, T); return { conv: chats.find((c) => c.id === id)!, solicitudes: solicitudes.filter((s) => s.conversacionId === id) }; };
  const pedido = async (etapa: string) => { const r = (await leerTienda(b.q, T)).recorridos.find((y) => y.etapa === etapa && y.numero)!; const [p] = await b.q("select * from personas where id = $1", [r.personaId]); return { n: r.numero!, correo: p.correo as string, persona: p.id as string }; };

  test("dejar el contacto une el carrito y crea el seguimiento con su permiso", async () => {
    const id = await charla(["Agrega la cafetera moka", "¿tienes descuento?", "soy Paula, paula@ejemplo.cl", "Sí, acepto"]);
    const { conv } = await ver(id);
    const [p] = await b.q("select * from personas where correo = 'paula@ejemplo.cl'");
    assert.deepEqual([conv.personaId, conv.verificado, p.nombre, p.permiso_correo], [p.id, undefined, "Paula", true]);
    const caso = (await leerCasos(b.q, T)).find((c) => c.personaId === p.id)!;
    assert.deepEqual([caso.flujo, caso.productoId, caso.permiso, caso.buscaPrecio], ["carrito", "moka", true, true]);
  });

  test("un pedido se cancela solo con identidad, confirmación y aprobación, y una sola vez", async () => {
    const p = await pedido("preparando");
    const id = await charla(["quiero cancelar mi pedido", `${p.n}, ${p.correo}`, "Sí, confirmo"]);
    const { solicitudes: [s], conv } = await ver(id);
    assert.deepEqual([s.tipo, s.estado, conv.verificado], ["cancelacion", "espera", p.persona]);
    const r = await Promise.all([1, 2, 3].map(() => resolverSolicitud(b, D, s.id, true, "", false, T + 5 * MIN)));
    assert.equal(r.filter((x) => x === null).length, 1);
    const fin = await ver(id);
    assert.equal(fin.solicitudes[0].estado, "aprobada");
    assert.equal(fin.conv.mensajes.filter((m) => m.de === "persona").length, 1);
  });

  test("lo que se responde a una duda le llega al cliente y queda aprendido", async () => {
    const id = await charla(["¿El molinillo tiene garantía?"]);
    const s = (await ver(id)).solicitudes[0];
    assert.ok(await resolverSolicitud(b, D, s.id, true, "  ", true, T));
    assert.equal(await resolverSolicitud(b, D, s.id, true, "El molinillo tiene garantía de 6 meses.", true, T + MIN), null);
    assert.equal((await ver(id)).conv.mensajes.at(-1)!.texto, "El molinillo tiene garantía de 6 meses.");
    assert.equal((await leerSaber(b.q)).length, 1);
    const otra = await ver(await charla(["¿tiene garantía el molinillo?"]));
    assert.match(otra.conv.mensajes.at(-1)!.texto, /6 meses/);
  });

  test("cuando responde una persona, el agente se calla hasta que se la devuelvan", async () => {
    const id = await charla(["hola"]);
    await responderPersona(b, D, id, "Hola, soy del equipo", T + MIN);
    await hablar(b, { id, canal: "web", texto: "¿cuánto cuesta el envío?" }, T + 2 * MIN);
    assert.equal((await ver(id)).conv.mensajes.at(-1)!.de, "cliente");
    assert.equal(await cambiarEstado(b, D, id, "agente", T + 3 * MIN), null);
    await atenderPendientes(b, T + 10 * MIN);
    assert.match((await ver(id)).conv.mensajes.at(-1)!.texto, /2\.990/);
  });

  test("si una persona toma el caso mientras la IA piensa, la respuesta de la IA no sale", async () => {
    const id = randomUUID();
    const lento: Cerebro = async (_, usar) => { await usar("agregar_carrito", { producto: "taza" }); await responderPersona(b, D, id, "Yo sigo", T); return { texto: "Tarde" }; };
    await hablar(b, { id, canal: "web", texto: "hola" }, T, lento);
    const { conv } = await ver(id);
    assert.deepEqual([conv.mensajes.map((m) => m.de), conv.carrito, conv.estado], [["cliente", "persona"], [], "persona"]);
    assert.equal((await b.q("select 1 from carritos where externo = $1", [`chat-${id}`])).length, 0);
  });

  test("el mismo mensaje recibido dos veces se responde una vez", async () => {
    const id = randomUUID(), m = { id, canal: "whatsapp" as const, texto: "hola", externo: `wa-${id}` };
    await Promise.all([hablar(b, m, T), hablar(b, m, T), hablar(b, m, T)]);
    assert.deepEqual((await ver(id)).conv.mensajes.map((x) => x.de), ["cliente", "agente"]);
  });

  test("por WhatsApp ya se sabe quién es, y responder detiene la insistencia", async () => {
    const p = await pedido("viaje");
    const [caso] = await b.q("insert into casos (persona_id, flujo, producto, inicio) values ($1, 'resena', 'huila', $2) returning id", [p.persona, new Date(T)]);
    await b.q("insert into mensajes (clave, caso_id, paso, canal, texto, cuando, estado) values ($1, $2, 0, 'whatsapp', 'hola', $3, 'enviado')", [`k-${caso.id}`, caso.id, new Date(T)]);
    const id = await charla(["hola, dónde va mi pedido?"], { canal: "whatsapp", personaId: p.persona });
    const { conv } = await ver(id);
    assert.match(conv.mensajes.at(-1)!.texto, new RegExp(p.n));
    assert.equal((await b.q("select respondio from casos where id = $1", [caso.id]))[0].respondio, true);
  });

  test("adivinar pedidos con el correo de alguien se bloquea aunque abran muchas conversaciones a la vez", async () => {
    const p = await pedido("aduana");
    await Promise.all(Array.from({ length: 8 }, (_, i) => charla([`pedido ${9000 + i}, ${p.correo}`])));
    const { conv } = await ver(await charla([`mi pedido ${p.n}, ${p.correo}`]));
    assert.equal(conv.verificado, undefined);
    const manana = await ver(await charla([`mi pedido ${p.n}, ${p.correo}`], { ahora: T + 25 * 60 * MIN }));
    assert.equal(manana.conv.verificado, p.persona);
  });

  test("un reclamo frena las ventas y se levanta al resolverlo", async () => {
    const p = await pedido("entregado"), reclamo = async () => (await b.q("select reclamo from personas where id = $1", [p.persona]))[0].reclamo;
    const id = await charla(["me llegó roto", `${p.n}, ${p.correo}`]);
    assert.equal(await reclamo(), true);
    await cambiarEstado(b, D, id, "cerrada", T + MIN * 9);
    assert.equal(await reclamo(), false);
  });

  test("al borrar a una persona se borran sus conversaciones; las visitas anónimas vencen", async () => {
    const p = await pedido("viaje"), id = await charla([`mi pedido ${p.n}, ${p.correo}`]), anonima = await charla(["hola"]);
    await recibir(b, { id: `borrar-${id}`, tema: "customers/redact", ocurrido: T, datos: { customer: { email: p.correo } } });
    assert.equal((await b.q("select 1 from conversaciones where id = $1", [id])).length, 0);
    assert.equal((await b.q("select 1 from dichos where conversacion_id = $1", [id])).length, 0);
    await limpiarConversaciones(b, T + 91 * 24 * 60 * MIN);
    assert.equal((await b.q("select 1 from conversaciones where id = $1", [anonima])).length, 0);
  });

  test("las conversaciones de muestra quedan listas y no se repiten", async () => {
    await b.q("delete from conversaciones");
    await sembrarConversaciones(b, T);
    const n = (await b.q("select count(*)::int as n from conversaciones"))[0].n;
    assert.ok(n >= 6);
    await sembrarConversaciones(b, T);
    assert.equal((await b.q("select count(*)::int as n from conversaciones"))[0].n, n);
    assert.deepEqual(await b.q("select externo, error from eventos where procesado is null or error is not null"), []);
  });
});
