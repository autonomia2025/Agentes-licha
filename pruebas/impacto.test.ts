import test from "node:test";
import assert from "node:assert/strict";
import { enGrupoControl, medirImpacto } from "../lib/impacto.ts";

test("cada persona queda siempre en el mismo grupo y la proporción se cumple", () => {
  let n = 0;
  for (let i = 0; i < 20000; i++) {
    const id = `cliente-${i}`;
    if (enGrupoControl(id, 20)) n++;
    assert.equal(enGrupoControl(id, 20), enGrupoControl(id, 20));
  }
  assert.ok(n / 20000 > 0.185 && n / 20000 < 0.215, `proporción ${n / 20000}`);
  assert.equal(enGrupoControl("a", 0), false);
  assert.equal(enGrupoControl("a", 100), true);
});

test("cuenta solo los pedidos extra, no todos los atribuidos", () => {
  const r = medirImpacto({ personas: 1000, compras: 200 }, { personas: 500, compras: 50 }, { margenPorPedido: 1000, costos: 20000 });
  assert.equal(r.pedidosExtra, 100);
  assert.equal(r.beneficio, 80000);
  assert.equal(r.concluyente, true);
});

test("con pocos datos avisa que no es concluyente", () => {
  const r = medirImpacto({ personas: 40, compras: 7 }, { personas: 10, compras: 1 }, { margenPorPedido: 1000, costos: 0 });
  assert.equal(r.concluyente, false);
});

test("un grupo vacío es un error, no un resultado", () => {
  assert.throws(() => medirImpacto({ personas: 0, compras: 0 }, { personas: 1, compras: 0 }, { margenPorPedido: 1, costos: 0 }));
});
