import test from "node:test";
import assert from "node:assert/strict";
import { decidir, descuentoPosible, margenTras } from "../lib/politicas.ts";
import { CONFIG_INICIAL, PRODUCTOS } from "../lib/datos.ts";
import type { Producto } from "../lib/tipos.ts";

const c = CONFIG_INICIAL;
const p: Producto = { ...PRODUCTOS[0], precio: 10000, costo: 6000, excluidoDescuento: false };

test("un descuento nunca rompe el margen mínimo", () => {
  const conf = { ...c, descuentoMax: 30, margenMinimo: 30 };
  const d = descuentoPosible(p, conf);
  assert.equal(d, 14);
  assert.ok(margenTras(p, d) >= 30);
  assert.ok(margenTras(p, d + 1) < 30);
  assert.equal(decidir("crear_descuento", { producto: p, descuentoPedido: 15 }, conf).resultado, "rechazar");
  assert.equal(decidir("crear_descuento", { producto: p, descuentoPedido: 14 }, conf).resultado, "permitir");
});

test("el tope manda aunque sobre margen, y no hay descuentos negativos", () => {
  const conf = { ...c, descuentoMax: 5, margenMinimo: 10 };
  assert.equal(descuentoPosible(p, conf), 5);
  assert.equal(decidir("crear_descuento", { producto: p, descuentoPedido: 6 }, conf).resultado, "rechazar");
  assert.equal(decidir("crear_descuento", { producto: p, descuentoPedido: -5 }, conf).resultado, "rechazar");
});

test("los productos excluidos no se rebajan", () => {
  assert.equal(descuentoPosible({ ...p, excluidoDescuento: true }, c), 0);
});

test("no se vende a quien tiene un reclamo abierto, ni sin permiso, ni de noche", () => {
  const ok = { consentimiento: true, hora: 12, mensajesEstaSemana: 0 };
  const r = (x: object) => decidir("mensaje_comercial", { ...ok, ...x }, c).resultado;
  assert.equal(r({}), "permitir");
  assert.equal(r({ reclamoAbierto: true }), "rechazar");
  assert.equal(r({ consentimiento: false }), "rechazar");
  assert.equal(r({ hora: 23 }), "rechazar");
  assert.equal(r({ hora: 21 }), "rechazar");
  assert.equal(r({ yaCompro: true }), "rechazar");
  assert.equal(r({ enGrupoControl: true }), "rechazar");
  assert.equal(r({ mensajesEstaSemana: c.maxMensajesSemana }), "rechazar");
});

test("los pedidos exigen identidad, y lo despachado no se cancela", () => {
  assert.equal(decidir("consultar_pedido", {}, c).resultado, "rechazar");
  const x = { identidadVerificada: true, confirmadoPorCliente: true };
  assert.equal(decidir("cancelar_pedido", x, c).resultado, "aprobar"); // hay que avisarle al proveedor
  assert.equal(decidir("cancelar_pedido", x, { ...c, autonomia: "avanzado" }).resultado, "permitir");
  assert.equal(decidir("cambiar_direccion", { ...x, confirmadoPorCliente: false }, c).resultado, "rechazar");
  assert.equal(decidir("cancelar_pedido", { ...x, pedidoDespachado: true }, c).resultado, "rechazar");
});

test("reembolsar pide aprobación, salvo autonomía avanzada y en plazo", () => {
  const x = { identidadVerificada: true, dentroDePlazo: true };
  assert.equal(decidir("reembolsar", x, c).resultado, "aprobar");
  const av = { ...c, autonomia: "avanzado" as const };
  assert.equal(decidir("reembolsar", x, av).resultado, "permitir");
  assert.equal(decidir("reembolsar", { ...x, dentroDePlazo: false }, av).resultado, "aprobar");
});

test("supervisado propone, pero puede leer; en pausa solo deriva", () => {
  const sup = { ...c, autonomia: "supervisado" as const };
  assert.equal(decidir("agregar_carrito", { confirmadoPorCliente: true }, sup).resultado, "aprobar");
  assert.equal(decidir("consultar_stock", {}, sup).resultado, "permitir");
  assert.equal(decidir("crear_descuento", { producto: p, descuentoPedido: 99 }, sup).resultado, "rechazar");
  const off = { ...c, activo: false };
  assert.equal(decidir("consultar_stock", {}, off).resultado, "rechazar");
  assert.equal(decidir("derivar_humano", {}, off).resultado, "permitir");
});
