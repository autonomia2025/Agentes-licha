import test from "node:test";
import assert from "node:assert/strict";
import { diasHabiles, enChile, enHorario, sumarHabiles } from "../lib/calendario.ts";
import { mensajeriaSimulada } from "../lib/conexiones.ts";
import { CONFIG_INICIAL } from "../lib/datos.ts";
import { enviarAhora, evaluar, FLUJOS, procesar, type Caso } from "../lib/seguimientos.ts";

const H = 3_600_000;
const T = Date.UTC(2027, 0, 12, 14); // martes 12 de enero, 11:00 en Chile
const conf = { ...CONFIG_INICIAL, grupoControl: 0 };
const caso = (x: Partial<Caso> = {}): Caso => ({ id: "a", persona: "Ana P.", flujo: "carrito", productoId: "huila", inicio: T, enviados: [], permiso: true, ...x });
function correr(casos: Caso[], horas: number, c = conf, paso = 0.25) {
  const m = mensajeriaSimulada();
  for (let h = 0; h <= horas; h += paso) casos = procesar(casos, T + h * H, c, m);
  return { casos, m };
}

test("un carrito recibe dos mensajes y después se le deja en paz", () => {
  const { m, casos } = correr([caso()], 24 * 10);
  assert.equal(m.enviados.length, 2);
  assert.equal(m.enviados[0].cuando, T + H);
  assert.equal(evaluar(casos[0], T + 240 * H, conf).tipo, "terminado");
});

test("comprar, responder, reclamar o darse de baja corta la venta", () => {
  for (const x of [{ compro: true }, { respondio: true }, { reclamo: true }, { baja: true }, { permiso: false }, { pausado: true }]) {
    assert.equal(correr([caso(x)], 72).m.enviados.length, 0, JSON.stringify(x));
  }
});

test("un reclamo en un pedido también frena las ventas de la misma persona", () => {
  const { m } = correr([caso(), caso({ id: "b", flujo: "viaje", reclamo: true })], 48);
  assert.ok(m.enviados.length > 0);
  assert.ok(m.enviados.every((e) => e.clave.startsWith("b:")));
});

test("quien se dio de baja de ventas igual recibe avisos de su pedido", () => {
  assert.equal(correr([caso({ flujo: "confirmacion", baja: true, permiso: false })], 1).m.enviados.length, 1);
});

test("responder un aviso de envío no cancela los avisos siguientes", () => {
  assert.equal(correr([caso({ flujo: "viaje", respondio: true })], 24 * 30, conf, 1).m.enviados.length, 3);
});

test("en feriado no vende, pero sí avisa sobre el propio pedido", () => {
  const navidad = Date.UTC(2026, 11, 25, 15);
  assert.equal(enChile(enHorario(navidad, true)).fecha, "2026-12-26");
  assert.equal(enChile(enHorario(navidad, true)).hora, 9);
  assert.equal(enHorario(navidad), navidad);
  for (const [flujo, tipo] of [["carrito", "espera"], ["confirmacion", "listo"]] as const) {
    assert.equal(evaluar(caso({ flujo, inicio: navidad - 24 * 3_600_000 }), navidad, conf).tipo, tipo);
  }
});

test("nunca escribe de noche", () => {
  const casos = FLUJOS.map((f, i) => caso({ id: `n${i}`, persona: `P${i} X.`, flujo: f.id, inicio: T + 11 * H }));
  const { m } = correr(casos, 24 * 30, conf, 1);
  assert.ok(m.enviados.length >= FLUJOS.length);
  for (const e of m.enviados) { const { hora } = enChile(e.cuando); assert.ok(hora >= 9 && hora < 21, `${e.clave} ${hora}`); }
});

test("una persona con varios seguimientos no pasa el máximo semanal", () => {
  const casos = (["pago", "checkout", "carrito", "stock", "dormido"] as const).map((f) => caso({ id: f, flujo: f }));
  const { m } = correr(casos, 24 * 7 - 1);
  assert.equal(m.enviados.length, conf.maxMensajesSemana);
  assert.ok(m.enviados[0].clave.startsWith("pago"));
});

test("no repite un envío aunque el sistema procese dos veces lo mismo", () => {
  const m = mensajeriaSimulada();
  procesar([caso()], T + 2 * H, conf, m);
  procesar([caso()], T + 2 * H, conf, m);
  assert.equal(m.enviados.length, 1);
});

test("si el sistema estuvo caído, no manda una venta vieja ni todo junto", () => {
  assert.equal(evaluar(caso(), T + 100 * H, conf).tipo, "detenido");
  const m = mensajeriaSimulada();
  let c = [caso()];
  c = procesar(c, T + 30 * H, conf, m); c = procesar(c, T + 30.25 * H, conf, m);
  assert.equal(m.enviados.length, 1);
});

test("el grupo de comparación no recibe ventas", () => {
  assert.equal(correr([caso()], 72, { ...conf, grupoControl: 100 }).m.enviados.length, 0);
});

test("en supervisado espera aprobación y enviar a mano respeta las reglas", () => {
  const sup = { ...conf, autonomia: "supervisado" as const };
  assert.equal(correr([caso()], 24, sup).m.enviados.length, 0);
  assert.equal(evaluar(caso(), T + 2 * H, sup).tipo, "aprobar");
  const m = mensajeriaSimulada();
  assert.equal(enviarAhora(caso(), [caso()], T, sup, m).caso.enviados.length, 1);
  assert.ok(enviarAhora(caso({ permiso: false }), [], T, conf, m).motivo);
  assert.ok(enviarAhora(caso(), [caso()], T + 12 * H, conf, m).motivo, "a las 23:00 no");
  assert.equal(m.enviados.length, 1);
});

test("días hábiles saltan fines de semana y feriados", () => {
  const viernes = Date.UTC(2027, 0, 15, 14);
  assert.equal(enChile(sumarHabiles(viernes, 1)).fecha, "2027-01-18");
  assert.equal(enChile(sumarHabiles(Date.UTC(2026, 11, 31, 14), 1)).fecha, "2027-01-04");
  assert.equal(diasHabiles(viernes, sumarHabiles(viernes, 16)), 16);
  assert.equal(enChile(sumarHabiles(Date.UTC(2027, 2, 30, 14), 10)).hora, 11, "conserva la hora al cambiar el horario");
  assert.equal(enChile(enHorario(Date.UTC(2027, 0, 13, 2, 40))).hora, 9);
});
