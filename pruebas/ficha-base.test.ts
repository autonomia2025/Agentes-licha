import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { BASES } from "./ayuda.ts";
import { CONFIG_INICIAL, FICHA, PRODUCTOS, usarFicha } from "../lib/datos.ts";
import { EJEMPLO } from "../lib/ficha-ejemplo.ts";
import { consultar } from "../lib/negocio.ts";
import { migrar, type Base } from "../servidor/base.ts";
import { guardarFicha, informar, leerInformado, leerResueltas, ponerFicha, resolverMejora } from "../servidor/ficha.ts";

for (const [nombre, abrir] of BASES) describe(`ficha en base ${nombre}`, () => {
  let b: Base;
  before(async () => { b = await abrir(); await migrar(b); });
  after(async () => { usarFicha(null); await b.cerrar(); });

  test("sin ficha guardada se usa la tienda inventada", async () => {
    assert.equal(await ponerFicha(b, Date.now(), true), null);
    assert.equal(FICHA.nombre, EJEMPLO.nombre);
  });
  test("una ficha con errores no se guarda", async () => {
    assert.ok((await guardarFicha(b, { ...EJEMPLO, productos: [] })).length);
    assert.equal((await b.q("select 1 from ajustes where ficha is not null")).length, 0);
  });
  test("la ficha se guarda, se lee y no pisa los ajustes que el dueño ya cambió", async () => {
    const otra = { ...EJEMPLO, nombre: "Otra", productos: EJEMPLO.productos.slice(0, 7).map((p) => ({ ...p, combina: undefined })), muestras: { ...EJEMPLO.muestras, simulados: ["huila"] }, asesoria: { ...EJEMPLO.asesoria, reglas: [] } };
    assert.deepEqual(await guardarFicha(b, otra), []);
    assert.deepEqual([FICHA.nombre, PRODUCTOS.length], ["Otra", 7]);
    await b.q("update ajustes set config = $1", [JSON.stringify({ ...CONFIG_INICIAL, descuentoMax: 3 })]);
    assert.deepEqual(await guardarFicha(b, otra), []);
    assert.equal((await b.q("select config from ajustes"))[0].config.descuentoMax, 3);
  });
  test("lo que escribe el dueño responde, queda registrado y se puede borrar", async () => {
    await Promise.all([informar(b, "ana@ejemplo.cl", "garantia", "6 meses de garantía."), informar(b, "ana@ejemplo.cl", "boleta", "Siempre enviamos boleta.")]);
    assert.deepEqual(Object.keys(await leerInformado(b)).sort(), ["boleta", "garantia"], "dos cambios a la vez no se pisan");
    assert.equal(consultar("¿tiene garantía?", []).respuesta, "6 meses de garantía.");
    assert.equal((await b.q("select 1 from registro where accion = 'Cambió lo que informa la tienda'")).length, 2);
    await informar(b, "ana@ejemplo.cl", "garantia", "  ");
    assert.equal(consultar("¿tiene garantía?", []).respuesta, null);
  });
  test("un arreglo hecho queda marcado una sola vez y se puede reabrir", async () => {
    for (const id of ["m1", "m1", "m2"]) await resolverMejora(b, "ana@ejemplo.cl", id, true);
    assert.deepEqual(await leerResueltas(b), ["m1", "m2"]);
    await resolverMejora(b, "ana@ejemplo.cl", "m1", false);
    assert.deepEqual(await leerResueltas(b), ["m2"]);
  });
});
