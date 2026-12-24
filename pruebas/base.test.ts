// Corre sobre la base local. Con DATABASE_URL_PRUEBAS corre además sobre un Postgres real.
import test, { after, before, describe } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as acceso from "../servidor/acceso.ts";
import { baseLocal, basePostgres, migrar, type Base } from "../servidor/base.ts";
import * as seg from "../servidor/seguimientos.ts";
import type { FlujoId } from "../lib/seguimientos.ts";
import { revisarConfig } from "../lib/validar.ts";

const H = 3_600_000;
const T = Date.UTC(2027, 0, 12, 14); // 11:00 en Chile
const CLAVE = "una frase larga 27";

async function abrirReal(): Promise<Base> {
  const url = process.env.DATABASE_URL_PRUEBAS!;
  const esquema = `prueba_${randomUUID().slice(0, 8)}`;
  const raiz = await basePostgres(url);
  await raiz.varias(`create schema ${esquema}`);
  const b = await basePostgres(url, esquema);
  return { ...b, cerrar: async () => { await b.cerrar(); await raiz.varias(`drop schema ${esquema} cascade`); await raiz.cerrar(); } };
}

for (const [nombre, abrir] of [["local", () => baseLocal()], ...(process.env.DATABASE_URL_PRUEBAS ? [["postgres", abrirReal] as const] : [])] as [string, () => Promise<Base>][]) {
  describe(nombre, () => {
    let b: Base;
    before(async () => { b = await abrir(); await migrar(b); });
    after(() => b.cerrar());

    async function crear(correo: string, rol: acceso.Rol = "equipo") {
      const r = await acceso.aceptarInvitacion(b, await acceso.invitar(b, "prueba", correo, "Persona", rol), CLAVE);
      assert.ok("token" in r);
      return { token: r.token, u: (await acceso.usuarioDeSesion(b, r.token))! };
    }
    async function limpiar() { await b.varias("delete from mensajes; delete from casos; delete from personas; delete from ajustes;"); await seg.guardarConfig(b, "x", { grupoControl: 0 }); }
    async function caso(x: { flujo?: FlujoId; nombre?: string; permiso?: boolean; persona?: string } = {}) {
      const p = x.persona ?? (await b.q("insert into personas (nombre, permiso_correo, permiso_whatsapp) values ($1, $2, $2) returning id", [x.nombre ?? "Ana P.", x.permiso ?? true]))[0].id;
      const [c] = await b.q("insert into casos (persona_id, flujo, producto, inicio) values ($1, $2, 'huila', $3) returning id", [p, x.flujo ?? "carrito", new Date(T)]);
      return { id: c.id as string, persona: p as string };
    }

    test("las migraciones se aplican una sola vez y todas las tablas quedan cerradas", async () => {
      assert.deepEqual(await migrar(b), []);
      const abiertas = await b.q("select c.relname from pg_class c where c.relkind = 'r' and c.relnamespace = current_schema()::regnamespace and not c.relrowsecurity");
      assert.deepEqual(abiertas, []);
    });

    test("una invitación sirve una vez y no se guarda en claro", async () => {
      const t = await acceso.invitar(b, "prueba", "uno@ejemplo.cl", "Uno", "equipo");
      assert.ok("error" in await acceso.aceptarInvitacion(b, t, "corta"));
      assert.ok("token" in await acceso.aceptarInvitacion(b, t, CLAVE));
      assert.ok("error" in await acceso.aceptarInvitacion(b, t, CLAVE));
      const todo = JSON.stringify([await b.q("select * from invitaciones"), await b.q("select * from sesiones"), await b.q("select * from usuarios"), await b.q("select * from registro")]);
      assert.ok(!todo.includes(t) && !todo.includes(CLAVE));
    });

    test("una invitación vencida no sirve", async () => {
      const t = await acceso.invitar(b, "prueba", "tarde@ejemplo.cl", "Tarde", "equipo");
      await b.q("update invitaciones set vence = now() - interval '1 minute' where correo = 'tarde@ejemplo.cl'");
      assert.ok("error" in await acceso.aceptarInvitacion(b, t, CLAVE));
    });

    test("entra con la clave correcta, y un correo inexistente responde lo mismo", async () => {
      await crear("dos@ejemplo.cl");
      assert.ok("token" in await acceso.ingresar(b, " DOS@ejemplo.cl ", CLAVE, "a"));
      assert.deepEqual(await acceso.ingresar(b, "dos@ejemplo.cl", "otra clave cualquiera", "a"), await acceso.ingresar(b, "nadie@ejemplo.cl", CLAVE, "a"));
    });

    test("bloquea después de 5 intentos, también si llegan todos juntos", async () => {
      await crear("tres@ejemplo.cl");
      const r = await Promise.all(Array.from({ length: 9 }, () => acceso.ingresar(b, "tres@ejemplo.cl", "clave equivocada", "b")));
      assert.equal(r.filter((x) => "error" in x && x.error.startsWith("Demasiados")).length, 4);
      const bien = await acceso.ingresar(b, "tres@ejemplo.cl", CLAVE, "b");
      assert.ok("error" in bien);
      assert.ok("token" in await acceso.ingresar(b, "tres@ejemplo.cl", CLAVE, "otro lugar"));
    });

    test("salir, vencer, quitar el acceso o cambiar la clave cierran la sesión", async () => {
      const { token, u } = await crear("cuatro@ejemplo.cl");
      const vive = async (t: string) => !!(await acceso.usuarioDeSesion(b, t));
      const otra = async () => { const r = await acceso.ingresar(b, u.correo, CLAVE, "c"); assert.ok("token" in r); return r.token; };
      assert.ok(await vive(token));
      await acceso.salir(b, token); assert.ok(!(await vive(token)));
      const t2 = await otra();
      await b.q("update sesiones set vence = now() - interval '1 second' where usuario_id = $1", [u.id]); assert.ok(!(await vive(t2)));
      const t3 = await otra();
      await acceso.aceptarInvitacion(b, await acceso.invitar(b, "x", u.correo, "Cuatro", "equipo"), CLAVE); assert.ok(!(await vive(t3)));
      const t4 = await otra();
      assert.equal(await acceso.cambiarAcceso(b, u, u.id, false), null); assert.ok(!(await vive(t4)));
      assert.ok("error" in await acceso.ingresar(b, u.correo, CLAVE, "d"));
      assert.equal(await acceso.usuarioDeSesion(b, "inventado"), null);
    });

    test("nunca queda sin dueño", async () => {
      await b.q("delete from usuarios where rol = 'dueno'");
      const { u } = await crear("duena@ejemplo.cl", "dueno");
      assert.ok(await acceso.cambiarAcceso(b, u, u.id, false));
    });

    test("cinco vueltas a la vez envían una sola vez", async () => {
      await limpiar(); await caso(); await caso({ nombre: "Beto R.", flujo: "confirmacion", permiso: false });
      let entregas = 0;
      await Promise.all(Array.from({ length: 5 }, () => seg.darVuelta(b, T + 1.5 * H, async () => { entregas++; })));
      assert.equal(entregas, 2);
      assert.equal((await b.q("select 1 from mensajes where estado = 'enviado'")).length, 2);
    });

    test("los seguimientos continúan solos y se detienen al terminar", async () => {
      await limpiar(); const c = await caso();
      for (let h = 0; h <= 96; h++) await seg.darVuelta(b, T + h * H);
      assert.deepEqual((await b.q("select paso, estado from mensajes where caso_id = $1 order by paso", [c.id])).map((m) => ({ ...m })), [{ paso: 0, estado: "enviado" }, { paso: 1, estado: "enviado" }]);
    });

    test("si un envío falla queda anotado y no se repite", async () => {
      await limpiar(); await caso(); let n = 0;
      const falla = async () => { n++; throw new Error("sin conexión"); };
      await seg.darVuelta(b, T + 1.5 * H, falla); await seg.darVuelta(b, T + 1.75 * H, falla);
      assert.equal(n, 1);
      assert.equal((await b.q("select estado from mensajes"))[0].estado, "fallido");
      assert.ok((await b.q("select 1 from registro where accion = 'No pudo enviar un mensaje'")).length);
    });

    test("un reclamo frena todas las ventas de esa persona, no las de otra con el mismo nombre", async () => {
      await limpiar(); const a = await caso(); await caso({ persona: a.persona, flujo: "dormido" }); await caso();
      assert.equal(await seg.marcar(b, "x", a.id, "reclamo", true), null);
      await seg.darVuelta(b, T + 1.5 * H);
      const m = await b.q("select c.persona_id from mensajes m join casos c on c.id = m.caso_id");
      assert.equal(m.length, 1); assert.notEqual(m[0].persona_id, a.persona);
    });

    test("si se da de baja o se pausa el agente antes de la entrega, no se entrega", async () => {
      for (const freno of ["update personas set baja = true", "pausa"]) {
        await limpiar(); await caso(); await caso({ nombre: "Beto R." }); let n = 0;
        await seg.darVuelta(b, T + 1.5 * H, async () => { n++; if (freno === "pausa") await seg.guardarConfig(b, "x", { activo: false }); else await b.q(freno); });
        assert.equal(n, 1, freno);
        assert.equal((await b.q("select 1 from mensajes where estado = 'vencido'")).length, 1);
      }
    });

    test("enviar a mano respeta las reglas y los flujos apagados", async () => {
      await limpiar(); const no = await caso({ permiso: false }); const si = await caso({ nombre: "Otra" });
      assert.ok(await seg.enviarCaso(b, "x", no.id, T));
      await seg.alternarFlujo(b, "x", "carrito"); assert.ok(await seg.enviarCaso(b, "x", si.id, T));
      await seg.alternarFlujo(b, "x", "carrito"); assert.equal(await seg.enviarCaso(b, "x", si.id, T), null);
      assert.ok(await seg.enviarCaso(b, "x", randomUUID(), T));
      assert.equal((await b.q("select 1 from mensajes")).length, 1);
    });

    test("dos cambios de configuración a la vez no se pisan", async () => {
      await limpiar();
      await Promise.all([seg.guardarConfig(b, "x", { descuentoMax: 7 }), seg.guardarConfig(b, "x", { margenMinimo: 41 })]);
      const { config } = await seg.leerAjustes(b.q);
      assert.deepEqual([config.descuentoMax, config.margenMinimo], [7, 41]);
    });
  });
}

test("rechaza configuraciones inventadas o fuera de rango", () => {
  for (const x of [null, [], { descuentoMax: 90 }, { descuentoMax: "5" }, { descuentoMax: 5.5 }, { otro: 1 }, { habilidades: { asesorar: true } }, { tono: "grosero" }, JSON.parse('{"__proto__": 1}'), { constructor: 1 }]) assert.equal(revisarConfig(x), null, JSON.stringify(x));
  assert.deepEqual(revisarConfig({ descuentoMax: 5, activo: false }), { descuentoMax: 5, activo: false });
});
