import test from "node:test";
import assert from "node:assert/strict";
import { diasHabiles, enChile, enHorario, sumarHabiles } from "../lib/calendario.ts";
import { mensajeriaSimulada } from "../lib/conexiones.ts";
import { CONFIG_INICIAL } from "../lib/datos.ts";
import { revisarPlan } from "../lib/flujos.ts";
import { plantillasDe, redactar } from "../lib/plantillas.ts";
import { revisarConfig } from "../lib/validar.ts";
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
  assert.equal(m.enviados[0].cuando, T + 2 * H);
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
  // El primer mensaje de cada compra botada sale siempre. Lo demás respeta el tope.
  assert.deepEqual(m.enviados.map((e) => e.clave), ["pago:pago:0", "checkout:checkout:0", "carrito:carrito:0"]);
  for (const [i, e] of m.enviados.entries()) if (i) assert.ok(e.cuando - m.enviados[i - 1].cuando >= 19 * H, "nunca dos el mismo día");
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
  assert.equal(correr([caso({ flujo: "stock" })], 72, { ...conf, grupoControl: 100 }).m.enviados.length, 0);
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

// ---------- Carritos: siempre, a la hora y con el texto que ponga el dueño ----------
const texto = "Hola {nombre}! Te guardé {producto} por si lo quieres terminar.";
test("a quien dejó su carrito se le escribe sí o sí", () => {
  for (const flujo of ["carrito", "checkout", "pago"] as const) {
    const x = { flujo, permiso: false, dejoSuCompra: true, canal: "correo" as const };
    const c = { ...conf, grupoControl: 100, maxMensajesSemana: 0, habilidades: { ...conf.habilidades, recuperar: false } };
    assert.equal(correr([caso(x)], 24, c).m.enviados.length, 1, flujo);
    assert.notEqual(evaluar(caso(x), T + 2 * H, conf, { apagados: [flujo] }).tipo, "detenido");
    // Lo que sí lo detiene.
    for (const freno of [{ compro: true }, { respondio: true }, { reclamo: true }, { baja: true }]) assert.equal(correr([caso({ ...x, ...freno })], 48).m.enviados.length, 0, JSON.stringify(freno));
    assert.equal(correr([caso(x)], 48, { ...conf, activo: false }).m.enviados.length, 0, "en pausa");
  }
  assert.equal(correr([caso({ flujo: "stock", permiso: false })], 48).m.enviados.length, 0, "sin permiso no hay otras ventas");
});

test("el tiempo y el texto son los que pone el dueño", () => {
  const con = (...espera: number[]) => ({ ...conf, planes: { checkout: espera.map((horas) => ({ espera: { horas }, texto })) } });
  const { m } = correr([caso({ flujo: "checkout" })], 72, con(0.5, 5));
  assert.deepEqual(m.enviados.map((e) => (e.cuando - T) / H), [0.5, 5]);
  assert.equal(m.enviados[0].texto, "Hola Ana! Te guardé Huila por si lo quieres terminar.");
  assert.equal(correr([caso({ flujo: "checkout", persona: "Sin nombre" })], 3, con(1)).m.enviados[0].texto, "Hola! Te guardé Huila por si lo quieres terminar.");
  assert.equal(correr([caso({ flujo: "carrito" })], 1, con(0.5)).m.enviados.length, 0, "el otro sigue igual");
  // Si acorta el plan cuando ya se envió más, queda terminado.
  assert.equal(evaluar(caso({ flujo: "checkout", enviados: [{ paso: 0, cuando: T }, { paso: 1, cuando: T + H }] }), T + 2 * H, con(1)).tipo, "terminado");
});

test("no se guarda un plan que rompa algo", () => {
  const p = (x = {}) => [{ espera: { horas: 2 }, texto, ...x }];
  assert.equal(revisarPlan("checkout", p()), null);
  for (const f of FLUJOS) assert.equal(revisarPlan(f.id, f.pasos.map(({ objetivo: _, ...y }) => y)), null, f.id);
  for (const mal of [[], null, p({ espera: { horas: 0 } }), p({ espera: { horas: NaN } }), p({ espera: { horas: -1 } }), p({ espera: { horas: 9999 } }), p({ espera: {} }), p({ espera: { horas: 1, habiles: 1 } }), p({ texto: "corto" }), p({ texto: "x".repeat(501) }),
    p({ texto: `${texto} {clave}` }), p({ texto: `${texto} {nombre} y ya` }), p({ texto: "Te escribo por la compra de tu {producto}" }), p({ texto: `${texto} Con 50% menos hoy.` }), p({ rebaja: texto }), p({ otro: 1 }), [...p(), ...p()], [...p(), ...p({ espera: { horas: 1 } })]])
    assert.ok(revisarPlan("checkout", mal), JSON.stringify(mal));
  assert.ok(revisarPlan("viaje", p({ rebaja: "Hola {nombre}! Va con {descuento} de descuento." })), "un aviso no rebaja");
  assert.deepEqual(revisarConfig({ planes: { checkout: p() }, vendedora: "Maite" }), { planes: { checkout: p() }, vendedora: "Maite" });
  assert.deepEqual(revisarConfig({ indicaciones: "Trata de tú.\nSin apuro 😊" }), { indicaciones: "Trata de tú.\nSin apuro 😊" });
  for (const mal of [{ planes: { nada: p() } }, { planes: [] }, { planes: null }, { vendedora: "" }, { vendedora: "<b>" }, { vendedora: "{nombre}" }, { indicaciones: 1 }, { indicaciones: null }, { indicaciones: "x".repeat(3001) }, { indicaciones: "a\u0000b" }]) assert.equal(revisarConfig(mal), null);
});

test("en WhatsApp real solo sale un texto que Meta ya aprobó", () => {
  const suyo = { ...conf, planes: { checkout: [{ espera: { horas: 1 }, texto }] } }, c = caso({ flujo: "checkout", canal: "whatsapp" });
  const [propia, fabrica] = [suyo, conf].map((x) => plantillasDe(x, "checkout").find((p) => p.paso === 0)!.nombre);
  const con = (aprobadas: string[]) => ({ salida: { whatsapp: T - H, aprobadas } });
  assert.match((evaluar(c, T + H, suyo, con([])) as { motivo: string }).motivo, /Meta/);
  assert.equal(evaluar(c, T + H, suyo, con([fabrica])).tipo, "listo");
  assert.match(redactar(c, 0, suyo, [fabrica])!, /^Hola Ana! Soy Sofía/);
  assert.match(redactar(c, 0, suyo, [fabrica, propia])!, /^Hola Ana! Te guardé/);
});

test("avisa apenas llega el pedido", () => {
  const { m } = correr([caso({ flujo: "uso" })], 72);
  assert.equal(m.enviados.length, 2);
  assert.equal(m.enviados[0].cuando, T);
  assert.match(m.enviados[0].texto, /ya te llegó Huila/);
});

test("habla de los productos como una persona", () => {
  const di = (t: string, productoId: string) => redactar({ flujo: "checkout", persona: "Ana", productoId }, 0, { ...conf, planes: { checkout: [{ espera: { horas: 1 }, texto: t }] } });
  assert.equal(di("Hola {nombre}! Vi que te gustó {producto} hoy.", "molino"), "Hola Ana! Vi que te gustó el Molinillo manual hoy.");
  assert.equal(di("Hola {nombre}! Tu pedido de {producto} sigue acá.", "molino"), "Hola Ana! Tu pedido de Molinillo manual sigue acá.");
});
