import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { BASES } from "./ayuda.ts";
import { POST } from "../app/api/shopify/route.ts";
import { avisos, azar, etapaReal, RELOJ_INICIAL as T, simular } from "../lib/tienda-simulada.ts";
import { migrar, type Base } from "../servidor/base.ts";
import { darVuelta } from "../servidor/seguimientos.ts";
import { alimentarSimulacion, anotarAviso, firmaValida, leerTienda, procesarAvisos, recibir, tomarAlerta } from "../servidor/tienda.ts";

const N = 40;
for (const [nombre, abrir] of BASES) describe(`tienda en base ${nombre}`, () => {
  let b: Base;
  before(async () => { b = await abrir(); await migrar(b); });
  after(async () => { delete process.env.SHOPIFY_TIENDA; delete process.env.SHOPIFY_CLIENT_SECRET; await b.cerrar(); });

  test("avisos repetidos, desordenados y simultáneos dejan a cada persona en su etapa", async () => {
    const r = azar(9), evs = avisos(N).filter((e) => e.ocurrido <= T).flatMap((e) => (r() < 0.3 ? [e, e] : [e])).map((e) => [r(), e] as const).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
    await Promise.all([0, 1, 2, 3].map(async (k) => { for (let i = k; i < evs.length; i += 4) await recibir(b, evs[i]); }));
    const v = await leerTienda(b.q, T);
    for (const x of simular(N).filter((y) => !y.anonimo)) {
      if (x.eventos.some((e) => e.ocurrido > T && Date.parse(e.datos.happened_at ?? "") <= T)) continue;
      const real = etapaReal(x.hitos, T), va = v.recorridos.find((y) => y.id === x.id);
      if (va) assert.deepEqual([va.etapa, va.nombre], [real, x.nombre], x.id);
      else assert.ok([null, "entregado", "cancelado", "checkout"].includes(real), `${x.id} ${real}`);
    }
    const vivos = simular(N).filter((y) => !y.anonimo && y.eventos.some((e) => /^(checkouts|customers)/.test(e.tema) && e.ocurrido <= T)).length;
    assert.equal((await b.q("select count(*)::int as n from personas"))[0].n, vivos);
    assert.equal((await b.q("select count(*)::int as n from (select flujo, referencia from casos group by 1, 2 having count(*) > 1) x"))[0].n, 0);
    assert.deepEqual(await b.q("select externo, error from eventos where procesado is null or error is not null"), []);
  });

  test("el contenido de un aviso se borra después de aplicarlo", async () => {
    assert.equal((await b.q("select 1 from eventos where datos::text <> '{}'")).length, 0);
  });

  test("los seguimientos creados por la tienda se envían una vez", async () => {
    const [x, y] = await Promise.all([darVuelta(b, T), darVuelta(b, T)]);
    assert.ok(x + y > 0);
    assert.equal(await darVuelta(b, T), 0);
  });

  test("un aviso que falla se reintenta y no frena a los demás", async () => {
    const malo = { id: "malo", tema: "orders/create", ocurrido: T, datos: { id: 1, total_price: "1e30" } };
    await recibir(b, malo);
    await recibir(b, { ...malo, id: "bueno", datos: { id: 2, name: "#2", total_price: "10.00" } });
    assert.equal((await b.q("select 1 from pedidos where externo = '2'")).length, 1);
    for (let i = 0; i < 8; i++) await procesarAvisos(b);
    assert.equal((await b.q("select intentos from eventos where externo = 'malo'"))[0].intentos, 5);
  });

  test("tomar un atraso queda anotado con quién lo lleva", async () => {
    const r = (await leerTienda(b.q, T)).recorridos.find((x) => x.alerta)!;
    assert.equal(await tomarAlerta(b, "x@ejemplo.cl", r.id, r.alerta!.tipo), null);
    assert.equal((await leerTienda(b.q, T)).recorridos.find((x) => x.id === r.id)!.alerta!.vista, "x@ejemplo.cl");
    assert.ok(await tomarAlerta(b, "x@ejemplo.cl", "no existe", "quieto"));
  });

  test("cuando alguien pide borrar sus datos, no queda rastro en ninguna tabla", async () => {
    const [p] = await b.q("select p.* from personas p join mensajes m on true join casos c on c.id = m.caso_id and c.persona_id = p.id where p.externo is not null limit 1");
    await recibir(b, { id: "borrar", tema: "customers/redact", ocurrido: T, datos: { customer: { id: p.externo, email: p.correo, phone: p.telefono } } });
    for (const { tablename: t } of await b.q("select tablename from pg_tables where schemaname = current_schema()")) {
      const todo = JSON.stringify(await b.q(`select * from ${t}`));
      for (const dato of [p.id, p.correo, p.telefono]) assert.ok(!todo.includes(dato), `${t} conserva ${dato}`);
    }
    assert.equal((await b.q("select 1 from registro where detalle like $1", [`${p.nombre}:%`])).length, 0);
  });

  test("la puerta de Shopify solo acepta avisos firmados por esta tienda", async () => {
    (globalThis as { __base?: Promise<Base> }).__base = Promise.resolve(b);
    const cuerpo = JSON.stringify({ id: 555, name: "#555", total_price: "100.00", nota: "ñandú" });
    const enviar = (c: string, h: Record<string, string> = {}, secreto = "s3creto") => POST(new Request("http://x/api/shopify", { method: "POST", body: c, headers: {
      "x-shopify-topic": "orders/create", "x-shopify-webhook-id": "w1", "x-shopify-shop-domain": "prueba.myshopify.com", "x-shopify-hmac-sha256": createHmac("sha256", secreto).update(c).digest("base64"), ...h } }));
    assert.equal((await enviar(cuerpo)).status, 401); // sin tienda configurada no acepta nada
    Object.assign(process.env, { SHOPIFY_TIENDA: "prueba.myshopify.com", SHOPIFY_CLIENT_SECRET: "s3creto" });
    assert.equal((await enviar(cuerpo, {}, "otro")).status, 401);
    assert.equal((await enviar(cuerpo, { "x-shopify-hmac-sha256": "" })).status, 401);
    assert.equal((await enviar(cuerpo, { "x-shopify-shop-domain": "otra.myshopify.com" })).status, 401);
    assert.equal((await enviar("no es json")).status, 400);
    assert.equal((await b.q("select 1 from pedidos where externo = '555'")).length, 0);
    assert.equal((await enviar(cuerpo)).status, 200);
    assert.equal((await enviar(cuerpo)).status, 200);
    assert.equal((await b.q("select 1 from pedidos where externo = '555'")).length, 1);
    assert.equal(firmaValida("a", "corta", "b"), false);
  });

  test("con una tienda real conectada, la simulada no agrega nada", async () => {
    process.env.SHOPIFY_TIENDA = "prueba.myshopify.com";
    await b.q("insert into ajustes (config, simulacion) values ('{}', $1) on conflict (id) do update set simulacion = excluded.simulacion", [new Date(T + 90 * 86_400_000)]);
    const antes = (await b.q("select count(*)::int as n from eventos"))[0].n;
    await alimentarSimulacion(b, T + 90 * 86_400_000);
    assert.equal((await b.q("select count(*)::int as n from eventos"))[0].n, antes);
    assert.equal(await anotarAviso(b, { id: "w1", tema: "orders/create", ocurrido: T, datos: {} }), false);
  });
});
