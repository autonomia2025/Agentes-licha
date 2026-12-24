import test from "node:test";
import assert from "node:assert/strict";
import { mensajeriaSimulada } from "../lib/conexiones.ts";
import { CONFIG_INICIAL } from "../lib/datos.ts";
import { evaluar, procesar } from "../lib/seguimientos.ts";
import { avisos, azar, daWhatsapp, etapaReal, RELOJ_INICIAL as T, seRetira, simular } from "../lib/tienda-simulada.ts";
import { alertaPedido, aplicar, contacto, ETAPAS, etapaPedido, tiendaVacia, verDespacho, verTienda, type Evento, type Tienda } from "../lib/tienda.ts";

const DIA = 86_400_000, HORA = 3_600_000;
const conf = { ...CONFIG_INICIAL, grupoControl: 0 };
const contador = () => { let n = 0; return { nuevoId: () => `n${++n}` }; };
function armar(evs: Evento[]): Tienda { const t = tiendaVacia(), x = contador(); for (const e of evs) aplicar(t, structuredClone(e), x); return t; }
function desordenar(evs: Evento[], semilla: number) {
  const r = azar(semilla), l = evs.flatMap((e) => (r() < 0.35 ? [e, e] : [e]));
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  return l;
}
const etapaDe = (t: Tienda, id: string) => {
  const p = t.pedidos.find((x) => x.id === id);
  if (p) return etapaPedido(p, t.despachos).etapa;
  const c = t.carritos.find((x) => x.id === id);
  return c ? (c.enCheckout ? "checkout" : "carrito") : null;
};
/** Lo esencial, sin identificadores internos, para comparar dos tiendas. */
const foto = (t: Tienda) => {
  const quien = (id?: string) => t.personas.find((p) => p.id === id)?.correo;
  const orden = (l: string[]) => l.sort();
  return {
    personas: orden(t.personas.map((p) => JSON.stringify([p.externo, p.nombre, p.correo, p.telefono, p.permisoCorreo, p.permisoWhatsapp]))),
    pedidos: orden(t.pedidos.map((p) => JSON.stringify([p.id, quien(p.personaId), p.pago, p.pagado, p.cancelado, p.creado, etapaPedido(p, t.despachos)]))),
    carritos: orden(t.carritos.map((c) => JSON.stringify([c.id, quien(c.personaId), c.enCheckout, c.comprado, c.total, c.creado]))),
    abiertos: orden(t.casos.filter((c) => !c.cerrado && !c.compro).map((c) => JSON.stringify([c.flujo, c.referencia, quien(c.personaId), c.inicio, c.canal, c.permiso]))),
  };
};

test("100 recorridos con avisos repetidos y desordenados terminan en la etapa correcta", () => {
  const todos = simular(100), vistas = new Set<string>();
  for (const [k, ahora] of [T - 12 * DIA, T, T + 9 * DIA, T + 40 * DIA].entries()) {
    const t = armar(desordenar(todos.flatMap((x) => x.eventos).filter((e) => e.ocurrido <= ahora), k + 1));
    for (const x of todos) {
      // Un aviso del transportista puede tardar unos minutos: solo se exige lo que ya llegó.
      const pendiente = x.eventos.some((e) => e.ocurrido > ahora && Date.parse(e.datos.happened_at ?? "") <= ahora);
      const real = etapaReal(x.hitos, ahora);
      if (real) vistas.add(real);
      if (!pendiente) assert.equal(etapaDe(t, x.id) ?? null, real, `${x.id} en ${new Date(ahora).toISOString()}`);
    }
  }
  assert.deepEqual([...vistas].sort(), [...ETAPAS.map((e) => e.id), "cancelado"].sort());
});

test("el orden de llegada no cambia personas, pedidos ni seguimientos", () => {
  const evs = avisos(100).filter((e) => e.ocurrido <= T), derecho = foto(armar(evs));
  for (const s of [11, 12, 13]) assert.deepEqual(foto(armar(desordenar(evs, s))), derecho);
});

test("una persona no se duplica aunque primero deje solo el correo", () => {
  const t = armar(desordenar(avisos(100), 5));
  assert.equal(t.personas.length, simular(100).filter((x) => !x.anonimo).length);
  assert.equal(new Set(t.personas.map((p) => p.correo)).size, t.personas.length);
});

test("si eran dos fichas de la misma persona, se juntan y se respeta la baja", () => {
  const t = tiendaVacia(), x = contador();
  const chk = (n: number, d: object): Evento => ({ id: `${n}`, tema: "checkouts/update", ocurrido: T + n, datos: { token: `t${n}`, cart_token: `c${n}`, line_items: [{ sku: "huila", title: "Huila", price: "9990" }], updated_at: new Date(T + n * 1000).toISOString(), ...d } });
  aplicar(t, chk(1, { email: "a@ejemplo.cl" }), x);
  t.personas[0].baja = true;
  aplicar(t, chk(2, { customer: { id: 7, first_name: "Ana", last_name: "Paz" } }), x);
  assert.equal(t.personas.length, 2);
  const borradas = aplicar(t, chk(3, { email: "A@ejemplo.cl", customer: { id: 7, first_name: "Ana", last_name: "Paz", email: "a@ejemplo.cl" } }), x);
  assert.equal(borradas.length, 1);
  assert.deepEqual([t.personas.length, t.personas[0].baja, t.personas[0].nombre], [1, true, "Ana P."]);
  assert.ok(t.carritos.every((c) => c.personaId === t.personas[0].id) && t.casos.every((c) => c.personaId === t.personas[0].id));
});

test("quien compra deja de recibir mensajes por su carrito, aunque compre desde otro equipo", () => {
  const datos = (tok: string, t: number, extra = {}) => ({ token: tok, cart_token: `c-${tok}`, email: "a@ejemplo.cl", buyer_accepts_marketing: true, line_items: [{ sku: "huila", title: "Huila", price: "9990" }], created_at: new Date(t).toISOString(), updated_at: new Date(t).toISOString(), ...extra });
  const t = armar([{ id: "1", tema: "checkouts/create", ocurrido: T, datos: datos("uno", T) }]);
  assert.equal(evaluar(t.casos[0], T + 2 * HORA, conf).tipo, "listo");
  aplicar(t, { id: "2", tema: "orders/create", ocurrido: T + HORA, datos: { ...datos("dos", T + HORA), id: 1, checkout_token: "dos", financial_status: "paid" } }, contador());
  assert.equal(evaluar(t.casos[0], T + HORA, conf).tipo, "terminado");
  assert.equal(verTienda(t, T + HORA).recorridos.filter((r) => r.etapa === "checkout").length, 0);
});

test("en 60 días de tienda no hay mensajes repetidos, sin permiso ni fuera de lugar", () => {
  const evs = avisos(100, T), t = tiendaVacia(), x = contador(), m = mensajeriaSimulada();
  let i = 0;
  for (let ahora = T - 38 * DIA; ahora <= T + 22 * DIA; ahora += HORA) {
    for (; i < evs.length && evs[i].ocurrido <= ahora; i++) aplicar(t, evs[i], x);
    const antes = m.enviados.length;
    t.casos = procesar(t.casos, ahora, conf, m);
    for (const e of m.enviados.slice(antes)) {
      const c = t.casos.find((y) => y.id === e.clave.split(":")[0])!, p = t.personas.find((y) => y.id === c.personaId)!;
      const venta = ["checkout", "carrito", "pago", "resena", "recompra", "dormido"].includes(c.flujo);
      if (venta) assert.ok(e.canal === "correo" ? p.permisoCorreo : p.permisoWhatsapp, e.clave);
      if (e.canal === "whatsapp") assert.ok(p.permisoWhatsapp && p.telefono);
      const ped = t.pedidos.find((y) => y.id === c.referencia);
      if (["uso", "resena", "recompra"].includes(c.flujo)) assert.equal(etapaPedido(ped!, t.despachos).etapa, "entregado");
      if (c.flujo === "confirmacion") assert.equal(etapaPedido(ped!, t.despachos).etapa, "preparando");
    }
  }
  assert.equal(new Set(m.enviados.map((e) => e.clave)).size, m.enviados.length);
  assert.ok(m.enviados.length > 150);
});

test("al importar pedidos antiguos no se mandan avisos atrasados", () => {
  const viejo = T + 60 * DIA, t = armar(avisos(100)), m = mensajeriaSimulada();
  procesar(t.casos, viejo, conf, m);
  assert.equal(m.enviados.filter((e) => ["viaje", "confirmacion", "uso", "entrega"].includes(e.clave.split(":")[1])).length, 0);
});

test("detecta los atrasos propios del dropshipping y no molesta con lo normal", () => {
  const todos = simular(100), t = armar(avisos(100).filter((e) => e.ocurrido <= T));
  const tipos = new Set(t.pedidos.map((p) => alertaPedido(p, t.despachos, T)?.tipo).filter(Boolean));
  for (const x of ["proveedor", "quieto", "entrega"]) assert.ok(tipos.has(x as never), `falta ${x}: ${[...tipos]}`);
  for (const x of todos) {
    const p = t.pedidos.find((y) => y.id === x.id);
    if (p && ["entregado", "cancelado"].includes(etapaReal(x.hitos, T)!)) assert.equal(alertaPedido(p, t.despachos, T), null);
  }
  const p = { id: "1", numero: "1", pago: "pagado" as const, pagado: T, parcial: false, productos: [], total: 1, creado: T, actualizado: T };
  assert.equal(alertaPedido(p, [], T + DIA), null);
  assert.equal(alertaPedido(p, [], T + 6 * DIA)?.tipo, "proveedor");
  const f = { id: "f", pedido: "1", anulado: false, creado: T + DIA, actualizado: 0, movimientos: [{ estado: "in_transit", cuando: T + 2 * DIA }] };
  assert.equal(alertaPedido(p, [f], T + 6 * DIA)?.tipo, "sin_numero");
  assert.equal(alertaPedido(p, [{ ...f, seguimiento: "X" }], T + 6 * DIA), null);
  assert.equal(alertaPedido(p, [{ ...f, seguimiento: "X" }], T + 40 * DIA)?.tipo, "vencido");
});

test("si viaja en dos paquetes, el pedido no llega hasta que llegan los dos", () => {
  const x = simular(100).find((y) => y.eventos.filter((e) => e.tema === "fulfillments/create").length === 2 && !y.hitos.anulado)!;
  const primero = Math.min(...x.eventos.filter((e) => e.datos.status === "delivered").map((e) => e.ocurrido));
  const t = armar(x.eventos.filter((e) => e.ocurrido <= primero));
  assert.notEqual(etapaPedido(t.pedidos[0], t.despachos).etapa, "entregado");
  assert.equal(etapaPedido(armar(x.eventos).pedidos[0], armar(x.eventos).despachos).etapa, "entregado");
});

test("un paquete entregado no retrocede, aunque el transportista mande un movimiento tardío", () => {
  const f = { id: "f", anulado: false, creado: T, actualizado: 0, movimientos: [{ estado: "in_transit", pais: "Chile", mensaje: "Arrived at customs", cuando: T + 1 }, { estado: "delivered", cuando: T + 2 }, { estado: "in_transit", pais: "China", cuando: T + 3 }] };
  assert.equal(verDespacho(f).tramo, "entregado");
  assert.equal(verDespacho({ ...f, movimientos: [f.movimientos[0], f.movimientos[2]] }).tramo, "aduana");
});

test("los permisos salen solo de donde Shopify los informa, y una baja no se revive", () => {
  const evs = avisos(100);
  for (const s of [1, 2, 3]) {
    const t = armar(desordenar(evs, s));
    for (const p of t.personas) {
      const i = Number(p.correo!.match(/\d+/)![0]), compro = t.pedidos.some((o) => o.personaId === p.id);
      assert.equal(p.permisoCorreo, i % 5 !== 3 && !(compro && seRetira(i)), p.correo);
      assert.equal(p.permisoWhatsapp, daWhatsapp(i), p.correo);
    }
  }
  const sms = armar([{ id: "1", tema: "checkouts/update", ocurrido: T, datos: { token: "a", email: "a@b.cl", phone: "912345678", buyer_accepts_sms_marketing: true, buyer_accepts_marketing: false } }]);
  assert.deepEqual([sms.personas[0].permisoWhatsapp, sms.personas[0].permisoCorreo], [false, false]);
});

test("elige un canal permitido y nunca WhatsApp sin permiso", () => {
  const p = { id: "1", nombre: "A", correo: "a@b.cl", telefono: "+569", permisoCorreo: true, permisoWhatsapp: false, baja: false, reclamo: false, version: 0 };
  assert.deepEqual(contacto(p, "checkout"), { canal: "correo", permiso: true, sinContacto: false });
  // Dejó su correo y nadie le preguntó: por su carrito se le escribe igual. Si dijo que no, nunca.
  for (const f of ["checkout", "carrito", "pago"] as const) assert.deepEqual(contacto({ ...p, permisoCorreo: false, correoDesde: 0 }, f), { canal: "correo", permiso: false, sinContacto: false, dejoSuCompra: true });
  assert.equal(contacto({ ...p, permisoCorreo: false, correoDesde: 5 }, "checkout").dejoSuCompra, undefined);
  assert.equal(contacto({ ...p, permisoCorreo: false }, "carrito", "chat-1").dejoSuCompra, undefined, "en el chat ya dijo que no");
  assert.equal(contacto({ ...p, permisoCorreo: false }, "stock").dejoSuCompra, undefined);
  assert.equal(contacto({ ...p, permisoCorreo: false }, "checkout").permiso, false);
  assert.equal(contacto({ ...p, permisoCorreo: false }, "viaje").canal, "correo");
  assert.equal(contacto({ ...p, correo: undefined }, "viaje").sinContacto, true);
  assert.equal(contacto({ ...p, permisoWhatsapp: true }, "viaje").canal, "whatsapp");
});

test("borrar a una persona no deja rastro suyo", () => {
  const evs = avisos(100), t = armar(evs), p = t.personas.find((y) => t.pedidos.some((o) => o.personaId === y.id))!;
  const suyos = t.pedidos.filter((o) => o.personaId === p.id).map((o) => o.id);
  aplicar(t, { id: "z", tema: "customers/redact", ocurrido: T, datos: { customer: { id: p.externo, email: p.correo } } }, contador());
  const todo = JSON.stringify(t);
  assert.ok(!todo.includes(p.correo!) && !todo.includes(p.telefono!) && !todo.includes(p.id + '"'));
  assert.ok(!t.despachos.some((f) => suyos.includes(f.pedido!)));
});

test("aguanta avisos incompletos o mal formados", () => {
  const t = tiendaVacia();
  for (const tema of ["carts/update", "checkouts/create", "orders/create", "fulfillments/create", "fulfillment_events/create", "customers/update", "customers/redact", "otro/tema"]) {
    for (const datos of [{}, { id: 1, token: "x" }, { id: 1, token: "x", line_items: "no", customer: null, updated_at: "ayer", total_price: "abc" }]) aplicar(t, { id: "1", tema, ocurrido: T, datos }, contador());
  }
  assert.ok(verTienda(t, T));
});
