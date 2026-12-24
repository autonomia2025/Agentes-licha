import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { BASES } from "./ayuda.ts";
import { usarFicha } from "../lib/datos.ts";
import { EJEMPLO } from "../lib/ficha-ejemplo.ts";
import { aceptarInvitacion } from "../servidor/acceso.ts";
import { migrar, type Base } from "../servidor/base.ts";
import { instalada, instalar } from "../servidor/instalar.ts";

const CLAVE = "clave-de-instalacion-muy-larga";
for (const [nombre, abrir] of BASES) describe(`instalación en base ${nombre}`, () => {
  let b: Base;
  before(async () => { b = await abrir(); });
  after(async () => { delete process.env.CRON_SECRET; usarFicha(null); await b.cerrar(); });

  test("dos servidores que parten a la vez dejan las tablas bien", async () => {
    if (nombre === "local") await migrar(b); else await Promise.all([migrar(b), migrar(b)]);
    assert.deepEqual(await migrar(b), []);
    assert.equal(await instalada(b), false);
  });
  test("solo con la clave correcta, una ficha válida y una sola vez", async () => {
    const x = { clave: CLAVE, correo: " Duena@Ejemplo.cl ", nombre: "Ana", ficha: JSON.stringify(EJEMPLO) };
    const error = async (c: Partial<typeof x>) => { const r = await instalar(b, { ...x, ...c }); return "error" in r ? r.error : ""; };
    assert.match(await error({}), /Falta CRON_SECRET/);
    process.env.CRON_SECRET = "corta";
    assert.match(await error({ clave: "corta" }), /24 caracteres/);
    process.env.CRON_SECRET = CLAVE;
    assert.match(await error({ clave: "otra" }), /no coincide/);
    assert.match(await error({ clave: "" }), /no coincide/);
    assert.match(await error({ ficha: "" }), /Falta el archivo/);
    assert.match(await error({ ficha: "{mal" }), /no es una ficha/);
    assert.match(await error({ ficha: "{}" }), /problemas/);
    assert.match(await error({ correo: "ana" }), /Revisa/);
    assert.equal((await b.q("select 1 from invitaciones")).length, 0);
    const r = await instalar(b, x);
    assert.ok("token" in r && "token" in (await aceptarInvitacion(b, r.token, "una frase larga 27")));
    assert.equal((await b.q("select rol from usuarios where correo = 'duena@ejemplo.cl'"))[0].rol, "dueno");
    assert.match(await error({}), /ya está instalado/);
  });
});
