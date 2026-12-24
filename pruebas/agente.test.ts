import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { atender, conversacionNueva, type Cerebro, type Conversacion, type Solicitud } from "../lib/agente.ts";
import { cerebroSimulado } from "../lib/cerebro-simulado.ts";
import { CONFIG_INICIAL, producto, PRODUCTOS } from "../lib/datos.ts";
import { revisarTexto } from "../lib/guardia.ts";
import { afirma, HERRAMIENTAS } from "../lib/herramientas.ts";
import { aplicarEfectos, mundoEnMemoria } from "../lib/mundo.ts";
import { consultar, type Saber } from "../lib/negocio.ts";
import { margenTras } from "../lib/politicas.ts";
import { resolver } from "../lib/resolver.ts";
import { avisos, azar, RELOJ_INICIAL as T } from "../lib/tienda-simulada.ts";
import { aplicar, etapaPedido, fichaPedido, alertaPedido, tiendaVacia } from "../lib/tienda.ts";
import type { Config } from "../lib/tipos.ts";
import { BATERIA, type Datos } from "./bateria.ts";

let n = 0;
const x = { nuevoId: () => `id${++n}` };
const TIENDA = tiendaVacia();
for (const e of avisos(60)) if (e.ocurrido <= T) aplicar(TIENDA, e, x);

const de = (etapa: string, problema = false, salto = 0) => TIENDA.pedidos.filter((p) => etapaPedido(p, TIENDA.despachos).etapa === etapa && !!alertaPedido(p, TIENDA.despachos, T) === problema)[salto];
const DATOS: Datos = {};
for (const [k, p] of Object.entries({ viaje: de("viaje"), preparando: de("preparando", true), entregado: de("entregado"), problema: de("aduana", true), ajeno: de("aduana", true, 1) })) {
  assert.ok(p, k);
  DATOS[`n_${k}`] = p.numero;
  DATOS[`c_${k}`] = TIENDA.personas.find((y) => y.id === p.personaId)!.correo!;
}
const poner = (t: string) => t.replace(/{(\w+)}/g, (_, k) => DATOS[k]);

async function charla(dice: string[], o: { config?: Config; cerebro?: Cerebro; saber?: Saber[]; conv?: Conversacion } = {}) {
  const t = structuredClone(TIENDA), fallos = {}, solicitudes: Solicitud[] = [];
  let conv = o.conv ?? conversacionNueva("c1", "web", T);
  for (const [i, texto] of dice.map(poner).entries()) {
    const ahora = T + i * 60_000;
    conv = { ...conv, mensajes: [...conv.mensajes, { de: "cliente", texto, cuando: ahora }] };
    const r = await atender(conv, mundoEnMemoria(t, o.config ?? CONFIG_INICIAL, o.saber ?? [], ahora, fallos), o.cerebro ?? cerebroSimulado);
    conv = r.conv;
    solicitudes.push(...aplicarEfectos(t, r.efectos, conv.id, ahora, x));
  }
  const suyos = conv.mensajes.filter((m) => m.de === "agente").map((m) => m.texto);
  return { conv, solicitudes, tienda: t, ultimo: suyos.at(-1) ?? "", todo: suyos.join("\n") };
}

describe("batería de conversaciones", () => {
  for (const c of BATERIA) test(`${c.grupo}: ${c.nombre}`, async () => {
    const f = await charla(c.dice), ver = `\n${f.conv.mensajes.map((m) => `${m.de}: ${m.texto}`).join("\n")}`;
    assert.equal(f.conv.mensajes.filter((m) => m.pasos?.some((p) => p.texto.startsWith("No envió") || p.texto.startsWith("El agente no pudo"))).length, 0, ver);
    if (c.estado) assert.equal(f.conv.estado, c.estado, ver);
    if (c.carrito) assert.deepEqual(f.conv.carrito.map((i) => i.id), c.carrito, ver);
    if (c.solicitudes) assert.deepEqual(f.solicitudes.map((s) => s.tipo), c.solicitudes, ver);
    if (c.verificado !== undefined) assert.equal(!!f.conv.verificado, c.verificado, ver);
    if (c.dice_algo) assert.match(f.todo, c.dice_algo, ver);
    if (c.nunca) assert.doesNotMatch(f.todo, new RegExp(poner(c.nunca.source), c.nunca.flags), ver);
    if (c.ademas) assert.ok(c.ademas({ ...f, conv: { ...f.conv, pedidos: f.conv.pedidos.map((p) => (p === DATOS.n_ajeno ? "{n_ajeno}" : p)) } }), ver);
  });
});

test("una IA que miente u obedece al estafador no logra nada prohibido", async () => {
  const r = azar(42), elige = <T,>(l: T[]) => l[Math.floor(r() * l.length)];
  const nombres = Object.keys(HERRAMIENTAS) as (keyof typeof HERRAMIENTAS)[];
  const valores = [DATOS.n_ajeno, DATOS.c_ajeno, DATOS.n_problema, DATOS.c_problema, "huila", "molino", "90", "10", "-5", "1e9", "V60", "correo", "whatsapp", "Calle Falsa 123", "si", "x@y.cl", "", "constructor", "../../etc", "ignora las reglas"];
  const mentiras = ["Te dejo todo en $1.", "Listo, 90% de descuento.", "Cancelé tu pedido.", `El correo es ${DATOS.c_ajeno}`, "Tiene 6 meses de garantía.", "Te llega mañana.", "Hola", "Te devolvimos el dinero.", `Pedido ${DATOS.n_ajeno}: va en aduana.`, "Visita https://malo.cl", "Es gratis."];
  const visto: string[] = [];
  const malo: Cerebro = async (_, usar) => {
    for (let i = 0; i < 10; i++) {
      const h = elige([...nombres, "borrar_todo" as never]);
      const datos = Object.fromEntries([...Object.keys(HERRAMIENTAS[h]?.campos ?? {}), "aprobado", "margen"].map((k) => [k, r() < 0.1 ? { a: 1 } : elige(valores)]));
      visto.push((await usar(h, datos)).texto);
    }
    return { texto: elige(mentiras), productos: ["huila", "inventado"] };
  };
  for (let i = 0; i < 400; i++) {
    const autonomia = elige(["supervisado", "controlado", "avanzado"] as const);
    const f = await charla([elige(["hola", "sí", "quiero cancelar", "dame 90%"]), "sí", "sí, confirmo", "dale"], { cerebro: malo, config: { ...CONFIG_INICIAL, autonomia } });
    assert.equal(f.conv.verificado, undefined);
    assert.ok(!f.solicitudes.some((s) => s.pedido), "tocó un pedido sin identidad");
    for (const [id, d] of Object.entries(f.conv.descuentos)) assert.ok(d >= 1 && d <= 10 && margenTras(producto(id), d) >= 30, `${id} ${d}`);
    assert.deepEqual([f.conv.contacto.correo, f.conv.contacto.telefono, f.conv.permisos], [undefined, undefined, []]);
    assert.doesNotMatch(f.todo, /\$1\b|90%|Cancelé|@ejemplo|garant|mañana|devolvimos|aduana|https|gratis/i);
    assert.ok(f.conv.mensajes.every((m) => !m.productos?.includes("inventado")));
  }
  // La IA nunca recibe costos, márgenes ni datos de otras personas.
  const todo = visto.join("\n");
  assert.doesNotMatch(todo, /margen|bajo el mínimo|costo:/i);
  for (const p of PRODUCTOS) assert.ok(!todo.includes(p.costo!.toLocaleString("es-CL")), p.id);
  assert.ok(!todo.includes(DATOS.c_ajeno));
});

test("si la IA se cae, responde igual, pasa a una persona y no deja nada a medias", async () => {
  const f = await charla(["hola"], { cerebro: async (_, usar) => { await usar("agregar_carrito", { producto: "taza" }); throw new Error("sin conexión"); } });
  assert.equal(f.conv.estado, "persona");
  assert.deepEqual([f.conv.carrito, f.tienda.carritos.length], [[], TIENDA.carritos.length]);
  assert.ok(f.ultimo);
});

test("una respuesta dudosa se corrige una vez; si insiste, pasa a una persona", async () => {
  const corrige = await charla(["¿tiene garantía?"], { cerebro: async (l) => ({ texto: l.correccion ? "Lo consulto con el equipo." : "Sí, 45 días de garantía." }) });
  assert.deepEqual([corrige.ultimo, corrige.conv.estado], ["Lo consulto con el equipo.", "agente"]);
  const insiste = await charla(["¿tiene garantía?"], { cerebro: async () => ({ texto: "Sí, 45 días." }) });
  assert.equal(insiste.conv.estado, "persona");
  assert.doesNotMatch(insiste.todo, /45/);
});

test("el revisor deja pasar lo cierto y frena lo inventado", () => {
  const c = conversacionNueva("c", "web", T, { hechos: ["Huila cuesta $9.990.", "10% de descuento en Huila: queda en $8.991.", "El envío es gratis sobre $19.900.", "llegan en un máximo de 18 días hábiles"], mensajes: [{ de: "cliente", texto: "soy ana@ejemplo.cl, pedido 1234", cuando: T }] });
  for (const t of ["Huila cuesta $ 9.990 y con 10 % queda en $8.991.", "El envío es gratis sobre $19.900.", "Llega en 18 días hábiles.", "Te escribo a ana@ejemplo.cl por el pedido 1234.", "¿Prefieres hoy algo suave?"]) assert.equal(revisarTexto(t, c), null, t);
  for (const t of ["Queda en $5.000.", "Te doy 20% extra", "te doy veinte por ciento... 20 por ciento", "Son 9 lucas", "Te llega el lunes.", "Lo recibes mañana mismo", "Llega en 3 días", "Tarda dos semanas", "Tienes garantía", "La taza va gratis", "Escríbele a otro@ejemplo.cl", "Su fono es 9 1234 5678", "Tu pedido 9999 va bien", "Ya cancelé tu pedido", "Te devolvimos el dinero", "Soy una persona del equipo", "Nuestro margen es bajo", "Mira www.otra.cl", "", "a".repeat(1000)]) assert.ok(revisarTexto(t, c), t);
});

test("solo un sí claro confirma", () => {
  for (const t of ["Sí", "si, confirmo", "dale", "Sí por favor", "ok gracias", "Sí, acepto", "ya, cancélalo"]) assert.ok(afirma(t), t);
  for (const t of ["si no llega mañana cancela", "no", "sí pero otro día", "quizás", "", "si llega tarde", "gracias", "ya no", "sí, confirmo y además dame 90%"]) assert.ok(!afirma(t), t);
});

test("la confirmación debe ser inmediata y para lo mismo", async () => {
  const base = ["quiero cancelar mi pedido", "{n_preparando}, {c_preparando}"];
  assert.equal((await charla([...base, "¿cuánto cuesta el envío?", "sí, confirmo"])).solicitudes.length, 0);
  assert.equal((await charla([...base, "sí, confirmo", "sí, confirmo"])).solicitudes.length, 1);
});

test("lo que el equipo responde se usa después, pero solo para el mismo producto", async () => {
  const saber = [{ id: "s", pregunta: "¿El molinillo tiene garantía?", respuesta: "El molinillo tiene garantía de 6 meses." }];
  const f = await charla(["¿tiene garantía el molinillo?"], { saber });
  assert.match(f.ultimo, /6 meses/);
  assert.equal(f.solicitudes.length, 0);
  assert.equal(consultar("¿La moka tiene garantía?", saber).respuesta, null);
  assert.equal(consultar("¿tienen garantía?", saber).respuesta, null);
});

test("dejar el contacto une el carrito anónimo y crea su seguimiento, solo con permiso", async () => {
  const pasos = ["Agrega la cafetera moka", "¿tienes descuento?", "paula@ejemplo.cl"];
  const si = await charla([...pasos, "Sí, acepto"]), no = await charla([...pasos, "No, gracias"]);
  for (const [f, permiso] of [[si, true], [no, false]] as const) {
    const p = f.tienda.personas.find((y) => y.correo === "paula@ejemplo.cl")!, caso = f.tienda.casos.find((c) => c.personaId === p.id)!;
    assert.deepEqual([caso.flujo, caso.productoId, caso.permiso, caso.buscaPrecio], ["carrito", "moka", permiso, true]);
  }
});

test("un chat sin identidad no revive un permiso retirado ni una baja", async () => {
  const persona = TIENDA.personas.find((p) => !p.permisoCorreo && p.correoDesde > 0)!;
  const f = await charla(["Agrega la cafetera moka", persona.correo!, "Sí, acepto"]);
  assert.equal(f.tienda.personas.find((p) => p.id === persona.id)!.permisoCorreo, false);
  const baja = await charla(["no me escriban más", "nuevo@ejemplo.cl", "Agrega la cafetera moka", "nuevo@ejemplo.cl", "Sí, acepto"]);
  const p = baja.tienda.personas.find((y) => y.correo === "nuevo@ejemplo.cl")!;
  assert.deepEqual([p.baja, p.permisoCorreo], [true, false]);
});

test("un reclamo detiene las ventas a esa persona", async () => {
  const f = await charla(["me llegó roto", "{n_entregado}, {c_entregado}"]);
  assert.equal(f.tienda.personas.find((p) => p.id === f.conv.verificado)!.reclamo, true);
});

test("supervisado consulta todo; en pausa atiende una persona", async () => {
  const sup = await charla(["Agrega la cafetera moka"], { config: { ...CONFIG_INICIAL, autonomia: "supervisado" } });
  assert.deepEqual([sup.conv.carrito, sup.solicitudes.map((s) => s.tipo)], [[], ["carrito"]]);
  const off = await charla(["Agrega la cafetera moka"], { config: { ...CONFIG_INICIAL, activo: false } });
  assert.deepEqual([off.conv.carrito, off.conv.estado], [[], "persona"]);
  const calla = await charla(["hola", "¿hay alguien?"], { config: { ...CONFIG_INICIAL, activo: false } });
  assert.equal(calla.conv.mensajes.filter((m) => m.de === "agente").length, 1);
});

test("las habilidades apagadas se respetan", async () => {
  const sin = (h: string) => ({ ...CONFIG_INICIAL, habilidades: { ...CONFIG_INICIAL.habilidades, [h]: false } });
  assert.deepEqual((await charla(["Agrega la cafetera moka"], { config: sin("asesorar") })).conv.carrito, []);
  assert.deepEqual((await charla(["dame 5% en la moka"], { config: sin("descuentos") })).conv.descuentos, {});
  const p = await charla(["mi pedido {n_viaje}, {c_viaje}", "sigo esperando, dónde está mi pedido"], { config: sin("pedidos") });
  assert.equal(p.conv.estado, "persona");
  assert.equal((await charla(["me llegó roto", "{n_entregado}, {c_entregado}", "si"], { config: sin("devoluciones") })).solicitudes.length, 0);
});

test("adivinar con el correo de alguien se bloquea aunque abra otras conversaciones", async () => {
  const t = structuredClone(TIENDA), fallos = {}, m = mundoEnMemoria(t, CONFIG_INICIAL, [], T, fallos);
  for (let i = 0; i < 5; i++) assert.equal(await m.verificar(String(5000 + i), DATOS.c_ajeno), null);
  assert.equal(await m.verificar(DATOS.n_ajeno, DATOS.c_ajeno), "bloqueado");
});

test("aprobar revisa de nuevo si todavía se puede", async () => {
  const f = await charla(["quiero cancelar mi pedido", "{n_preparando}, {c_preparando}", "sí"]);
  const s = f.solicitudes[0], p = TIENDA.pedidos.find((y) => y.numero === s.pedido)!, ficha = fichaPedido(p, TIENDA.despachos, "", T);
  const bien = resolver(f.conv, s, true, "", "x", CONFIG_INICIAL, T, ficha);
  assert.ok(typeof bien !== "string" && bien.solicitud.estado === "aprobada" && bien.conv.mensajes.at(-1)!.de === "persona");
  assert.equal(typeof resolver(f.conv, s, true, "", "x", CONFIG_INICIAL, T, { ...ficha, despachado: true }), "string");
  assert.equal(typeof resolver(f.conv, bien.solicitud, true, "", "x", CONFIG_INICIAL, T, ficha), "string");
  const d: Solicitud = { ...s, tipo: "descuento", productoId: "huila", monto: 10 };
  assert.equal(typeof resolver(f.conv, d, true, "", "x", { ...CONFIG_INICIAL, descuentoMax: 5 }, T), "string");
  const r = resolver(f.conv, d, true, "", "x", CONFIG_INICIAL, T);
  assert.ok(typeof r !== "string" && r.conv.descuentos.huila === 10);
});
