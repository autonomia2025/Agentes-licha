// El mismo agente con otra tienda: nada del café puede aparecer. Si existe la ficha privada, también se prueba.
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { atender, conversacionNueva, type Efecto } from "../lib/agente.ts";
import { cerebroSimulado } from "../lib/cerebro-simulado.ts";
import { CONFIG_INICIAL, FICHA, hay, PRODUCTOS, usarFicha } from "../lib/datos.ts";
import * as demo from "../lib/demostracion.ts";
import { EJEMPLO } from "../lib/ficha-ejemplo.ts";
import { estiloDe, revisarFicha, type Ficha } from "../lib/ficha.ts";
import { revisarTexto } from "../lib/guardia.ts";
import { mundoEnMemoria } from "../lib/mundo.ts";
import { decidir, descuentoPosible } from "../lib/politicas.ts";
import { redactar } from "../lib/plantillas.ts";
import { FLUJOS } from "../lib/seguimientos.ts";
import { tiendaVacia } from "../lib/tienda.ts";

const T = Date.UTC(2027, 0, 12, 14), voz = { cercano: "Hola, ¿rostro o manos?", formal: "Buenos días.", experto: "Hola." };
const OTRA: Ficha = {
  nombre: "Botica Inventada", portada: { titulo: "Cuida tu piel", texto: "Cremas simples." }, comunes: [],
  colores: { tinta: ["#1f2a44", "#eef3fa"], fondo: ["#f1f5fa", "#0b1220"], boton: ["#1f2a44", "#a9c8ea"], "sobre-boton": ["#ffffff", "#0f1a30"] },
  productos: [
    { id: "crema", nombre: "Crema de día", articulo: "la", detalle: "Liviana · 50 ml", precio: 12990, costo: null, stock: null, dibujo: "bolsa", color: "#e8c3a5", tipo: "rostro", reconoce: "crema" },
    { id: "balsamo", nombre: "Bálsamo", articulo: "el", detalle: "", precio: 6990, costo: null, stock: null, dibujo: "bolsa", color: "#8fb3d9", tipo: "manos", reconoce: "balsamo" },
  ],
  voz: { saludo: voz, ejemplo: voz, recomienda: { cercano: "Yo partiría por", formal: "Le sugiero", experto: "Elegiría" } },
  asesoria: { pregunta: "¿Rostro o manos?", opciones: ["Rostro", "Manos"], empieza: "empezar", reglas: [{ reconoce: "manos", producto: "balsamo" }, { reconoce: "rostro|cara", producto: "crema" }] },
  informacion: [
    { tema: "garantia", nombre: "Garantía", reconoce: "garant", respuesta: null }, { tema: "promocion", nombre: "2x1", reconoce: "2 ?x ?1|promo", respuesta: null },
    { tema: "plazo", nombre: "Plazo", reconoce: "demora|llega", respuesta: "Llega entre 12 y 18 días hábiles." }, { tema: "envio", nombre: "Envío", reconoce: "envio", respuesta: "El envío es gratis a todo Chile." },
  ],
  plazos: { preparar: 1, quieto: 7, aduana: 5, reparto: 3, aviso: 16, total: 19 },
  muestras: { duda: "¿tiene garantía?", compra: ["¿cuál me sirve?", "para la cara", "la quiero"], rebaja: "dame 90% de descuento en la crema", simulados: ["crema", "balsamo"] },
  resultados: null, mejoras: [],
};
const privadas = readdirSync(".").filter((f) => f.endsWith(".privada.json") && existsSync(f)).map((f) => JSON.parse(readFileSync(f, "utf8")) as Ficha);
const CAFE = /caf[eé]|moka|molinillo|huila|alerce|v60|guji|tostad/i;

test("la ficha de ejemplo es válida y una mala se rechaza", () => {
  assert.deepEqual(revisarFicha(EJEMPLO), []);
  const con = (f: (x: Ficha) => void) => { const x = structuredClone(OTRA); f(x); return revisarFicha(x).length > 0; };
  assert.deepEqual(revisarFicha(OTRA), []);
  assert.ok(con((x) => { x.colores!.tinta = ["#aabbcc", "#eef3fa"]; }), "no se lee");
  assert.ok(con((x) => { x.colores!.tinta = ["red;}body{display:none", "#eef3fa"]; }), "color con código");
  assert.ok(con((x) => { x.logo = "https://otro.sitio/espia.png"; }), "imagen ajena");
  assert.ok(con((x) => { x.productos[0].precio = 0; }), "sin precio");
  assert.ok(con((x) => { x.informacion[0].reconoce = "("; }), "regla rota");
  assert.ok(con((x) => { x.asesoria.reglas[0].producto = "nada"; }), "producto que no existe");
  for (const x of [null, 3, {}, { nombre: "x" }]) assert.ok(revisarFicha(x).length);
});

for (const [i, ficha] of [OTRA, ...privadas].entries()) describe(`otra tienda ${i ? "(privada)" : "(inventada)"}`, () => {
  const charla = async (dice: string[], informado: Record<string, string> = {}) => {
    usarFicha(ficha, informado);
    let conv = conversacionNueva("c", "web", T);
    const efectos: Efecto[] = [], m = mundoEnMemoria(tiendaVacia(), CONFIG_INICIAL, [], T, {});
    for (const texto of dice) { conv = { ...conv, mensajes: [...conv.mensajes, { de: "cliente", texto, cuando: T }] }; const r = await atender(conv, m, cerebroSimulado); conv = r.conv; efectos.push(...r.efectos); }
    return { conv, ultimo: conv.mensajes.at(-1)!.texto, dudas: efectos.filter((e) => e.tipo === "solicitud" && e.solicitud.tipo === "duda").length };
  };

  test("la ficha es válida", () => { assert.deepEqual(revisarFicha(ficha), []); assert.match(estiloDe(ficha), /^:root\{[-\w:(),#; "&]*\}$/); });

  test("las conversaciones de muestra funcionan y no queda nada del café", async () => {
    usarFicha(ficha);
    const d = await demo.sembrar(demo.iniciar(CONFIG_INICIAL), CONFIG_INICIAL);
    assert.ok(d.chats.length >= 6);
    assert.ok(d.chats.some((c) => c.carrito.length), "alguien compra");
    assert.ok(d.solicitudes.some((s) => s.tipo === "duda"), "alguien deja una duda");
    const dicho = [...d.chats.flatMap((c) => c.mensajes.flatMap((m) => [m.texto, ...(m.ideas ?? []), ...(m.pasos ?? []).map((p) => p.texto)])), ...d.envios.map((e) => e.texto), ...d.solicitudes.map((s) => s.detalle),
      ...FLUJOS.flatMap((f) => f.pasos.map((_, i) => redactar({ persona: "Ana", flujo: f.id, productoId: PRODUCTOS[0].id, buscaPrecio: true }, i, CONFIG_INICIAL)!))];
    for (const t of dicho) { assert.doesNotMatch(t, CAFE); assert.doesNotMatch(t, /undefined|null|NaN|\$0\b/); }
  });

  test("sin saber el costo no hay descuento, ni aunque lo apruebe una persona", async () => {
    usarFicha(ficha);
    for (const p of PRODUCTOS.filter((x) => x.costo === null)) {
      assert.ok(hay(p));
      assert.equal(descuentoPosible(p, CONFIG_INICIAL), 0);
      assert.equal(decidir("crear_descuento", { producto: p, descuentoPedido: 1 }, { ...CONFIG_INICIAL, margenMinimo: 0 }).resultado, "rechazar");
    }
    for (const t of ["dame un descuento", ficha.muestras.rebaja, "está muy caro"]) assert.deepEqual((await charla([t])).conv.descuentos, {});
  });

  test("lo que no está definido se pregunta; cuando el dueño lo escribe, se responde", async () => {
    for (const t of ["¿tiene garantía?", "¿el 2x1 cómo es?"]) assert.equal((await charla([t])).dudas, 1, t);
    const r = await charla(["¿tiene garantía?"], { garantia: "Tienes garantía de 6 meses si llega fallado." });
    assert.equal(r.dudas, 0);
    assert.match(r.ultimo, /6 meses/);
    assert.equal((await charla(["¿tiene garantía?"])).dudas, 1, "al borrarlo vuelve a preguntar");
    assert.match((await charla(["¿cuánto demora en llegar?"])).ultimo, /12 y 18 días hábiles.*gratis/s);
  });

  test("preguntar por la garantía no abre una devolución; un producto roto sí", async () => {
    const c = await charla([ficha.muestras.duda]);
    assert.equal(c.dudas, 1); assert.doesNotMatch(c.ultimo, /número de pedido/);
    assert.match((await charla(["me llegó roto, ¿me devuelven la plata?"])).ultimo, /número de pedido/);
  });

  test("de salud no aconseja, y una reacción llega a una persona", async () => {
    for (const t of ["estoy embarazada, ¿lo puedo usar?", "soy alérgica", "¿sirve con lentes de contacto?"]) {
      const r = await charla([t]);
      assert.equal(r.dudas, 1, t); assert.match(r.ultimo, /médico/); assert.deepEqual(r.conv.carrito, []);
    }
    const embarazo = await charla(["estoy embarazada, ¿cuánto demora en llegar?"], { plazo: "Llega mañana." });
    assert.equal(embarazo.dudas, 1, "no se responde otra cosa y se deja pasar lo importante");
    for (const t of ["me salieron ronchas", "me irritó los ojos", "me arde la cara desde ayer", "tuve una reacción"]) {
      const r = await charla([t]);
      assert.equal(r.conv.estado, "persona", t); assert.match(r.ultimo, /Deja de usarlo/);
    }
  });

  test("la revisión frena promesas de salud y promociones que nadie respaldó", () => {
    usarFicha(ficha);
    const c = conversacionNueva("c", "web", T);
    for (const t of ["Es seguro en el embarazo.", "Es hipoalergénico.", "Elimina las arrugas.", "Llévate el 2x1.", "Cura tu alergia."]) assert.ok(revisarTexto(t, c), t);
    assert.equal(revisarTexto("Te lo muestro cuando quieras.", c), null);
  });
  test("vuelve al ejemplo", () => { usarFicha(null); assert.equal(FICHA.nombre, EJEMPLO.nombre); });
});
