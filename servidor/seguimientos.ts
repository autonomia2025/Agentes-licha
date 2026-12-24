// Guarda y hace avanzar los seguimientos. Las decisiones siguen en lib/seguimientos.ts.
import { mensajeriaSimulada, type Envio } from "../lib/conexiones.ts";
import { CONFIG_INICIAL } from "../lib/datos.ts";
import { enviarAhora, flujo, procesar, SIEMPRE, type Caso, type FlujoId } from "../lib/seguimientos.ts";
import type { Config } from "../lib/tipos.ts";
import { contacto } from "../lib/tienda.ts";
import { CANDADO } from "./candado.ts";
import type { Base, Consulta } from "./base.ts";
import { leerConexiones, leerSalida, reglasDe } from "./puertas.ts";

const ANTIGUO = 2 * 3_600_000;
// Ningún seguimiento dura más de 60 días desde que empieza.
const desde = (ahora: number) => new Date(ahora - 60 * 86_400_000);

export async function leerAjustes(q: Consulta): Promise<{ config: Config; apagados: FlujoId[] }> {
  const [a] = await q("select config, apagados from ajustes");
  return { config: { ...CONFIG_INICIAL, ...a?.config }, apagados: a?.apagados ?? [] };
}

/** Los límites que de verdad se aplican. Con clientes reales son más estrictos que los del panel. */
export async function leerReglas(q: Consulta): Promise<{ config: Config; apagados: FlujoId[] }> {
  const a = await leerAjustes(q);
  return { ...a, config: reglasDe(a.config, await leerConexiones(q)) };
}

export async function guardarConfig(b: Base, quien: string, cambio: Partial<Config>): Promise<void> {
  await b.tx(async (q) => {
    await q(CANDADO);
    const { config } = await leerAjustes(q);
    await q("insert into ajustes (config) values ($1) on conflict (id) do update set config = excluded.config", [JSON.stringify({ ...config, ...cambio })]);
    await q("insert into registro (quien, accion, detalle) values ($1, 'Cambió los límites del agente', $2)", [quien, JSON.stringify(cambio).slice(0, 2000)]);
  });
}

export async function alternarFlujo(b: Base, quien: string, id: FlujoId): Promise<void> {
  if (SIEMPRE.includes(id)) return;
  await b.tx(async (q) => {
    await q(CANDADO);
    const { config, apagados } = await leerAjustes(q);
    const apagar = !apagados.includes(id);
    await q("insert into ajustes (config, apagados) values ($1, $2) on conflict (id) do update set apagados = excluded.apagados",
      [JSON.stringify(config), apagar ? [...apagados, id] : apagados.filter((x) => x !== id)]);
    await q("insert into registro (quien, accion, detalle) values ($1, $2, $3)", [quien, apagar ? "Apagó un seguimiento" : "Encendió un seguimiento", flujo(id).nombre]);
  });
}

export async function leerCasos(q: Consulta, ahora: number): Promise<Caso[]> {
  const casos = await q(`select c.*, p.nombre, p.baja, p.reclamo, p.correo, p.telefono, p.permiso_correo, p.permiso_whatsapp, p.correo_desde
    from casos c join personas p on p.id = c.persona_id where c.inicio > $1 order by c.inicio desc, c.id`, [desde(ahora)]);
  // 'vencido' y 'fallido' cuentan como paso usado: ante la duda, no se vuelve a escribir.
  const envios = await q("select m.caso_id, m.paso, m.cuando from mensajes m join casos c on c.id = m.caso_id where c.inicio > $1 order by m.paso", [desde(ahora)]);
  const de = Map.groupBy(envios, (e) => e.caso_id);
  return casos.map((c) => ({
    id: c.id, persona: c.nombre, personaId: c.persona_id, flujo: c.flujo, productoId: c.producto, inicio: +c.inicio, referencia: c.referencia, cerrado: c.cerrado ?? undefined,
    enviados: (de.get(c.id) ?? []).map((e) => ({ paso: e.paso, cuando: +e.cuando })),
    ...contacto({ correo: c.correo, telefono: c.telefono, permisoCorreo: c.permiso_correo, permisoWhatsapp: c.permiso_whatsapp, correoDesde: +c.correo_desde }, c.flujo, c.referencia ?? ""),
    buscaPrecio: c.busca_precio, compro: c.compro, respondio: c.respondio, pausado: c.pausado, reclamo: c.reclamo, baja: c.baja,
  }));
}

export async function leerEnvios(q: Consulta, ahora: number): Promise<Envio[]> {
  return (await q(`select m.clave, m.canal, m.texto, m.cuando, m.estado, p.nombre from mensajes m join casos c on c.id = m.caso_id join personas p on p.id = c.persona_id
    where c.inicio > $1 order by m.cuando`, [desde(ahora)]))
    .map((m) => ({ clave: m.clave, canal: m.canal, texto: m.texto, cuando: +m.cuando, para: m.nombre, fallo: m.estado === "fallido" || m.estado === "vencido" }));
}

async function anotar(q: Consulta, envios: Envio[], quien: string): Promise<void> {
  for (const e of envios) {
    const [caso, , paso] = e.clave.split(":");
    await q("insert into mensajes (clave, caso_id, paso, canal, texto, cuando) values ($1, $2, $3, $4, $5, $6)", [e.clave, caso, Number(paso), e.canal, e.texto, new Date(e.cuando)]);
    await q("insert into registro (quien, accion, detalle, persona_id) values ($1, 'Preparó un mensaje', $2, (select persona_id from casos where id = $3))", [quien, `${e.para}: ${e.texto}`, caso]);
  }
}

/** Una vuelta: decide qué toca, lo anota y lo entrega. Dos vueltas a la vez no duplican nada. */
export async function darVuelta(b: Base, ahora: number, entregar: Entrega = simulada): Promise<number> {
  await b.tx(async (q) => {
    await q(CANDADO);
    const { config, apagados } = await leerReglas(q);
    const m = mensajeriaSimulada();
    procesar(await leerCasos(q, ahora), ahora, config, m, apagados, await leerSalida(q));
    await anotar(q, m.enviados, "Agente");
  });
  return despachar(b, ahora, entregar);
}

export async function enviarCaso(b: Base, quien: string, id: string, ahora: number, entregar: Entrega = simulada): Promise<string | null> {
  const motivo = await b.tx(async (q) => {
    await q(CANDADO);
    const { config, apagados } = await leerReglas(q);
    const casos = await leerCasos(q, ahora);
    const c = casos.find((x) => x.id === id);
    if (!c) return "Ese seguimiento ya no existe.";
    const m = mensajeriaSimulada();
    const r = enviarAhora(c, casos, ahora, config, m, apagados, await leerSalida(q));
    await anotar(q, m.enviados, quien);
    return r.motivo ?? null;
  });
  if (!motivo) await despachar(b, ahora, entregar);
  return motivo;
}

export type Entrega = (m: { clave: string; canal: string; texto: string; persona: string; flujo: FlujoId; paso: number; referencia: string }) => Promise<void>;
export const simulada: Entrega = async () => {};

/** Entrega lo pendiente. Si se cae a la mitad, el mensaje queda en 'enviando' y no se repite solo. */
export async function despachar(b: Base, ahora: number, entregar: Entrega): Promise<number> {
  let n = 0;
  await b.q("update mensajes set estado = 'vencido' where estado = 'pendiente' and cuando < $1", [new Date(ahora - ANTIGUO)]);
  for (;;) {
    const [m] = await b.q(`update mensajes set estado = 'enviando' where clave = (select clave from mensajes where estado = 'pendiente' order by cuando limit 1 for update skip locked)
      returning clave, canal, texto, caso_id, paso`);
    if (!m) return n;
    // Algo pudo cambiar desde que se preparó el mensaje: se revisa justo antes de entregarlo.
    const [p] = await b.q("select p.id, p.baja, p.reclamo, c.flujo, c.referencia, c.cerrado, c.compro, c.respondio, c.pausado from personas p join casos c on c.persona_id = p.id where c.id = $1", [m.caso_id]);
    const venta = flujo(p.flujo).tipo === "venta";
    if (p.pausado || p.cerrado || (venta && (p.baja || p.reclamo || p.compro || p.respondio)) || !(await leerAjustes(b.q)).config.activo) {
      await b.q("update mensajes set estado = 'vencido' where clave = $1", [m.clave]);
      continue;
    }
    try {
      await entregar({ clave: m.clave, canal: m.canal, texto: m.texto, persona: p.id, flujo: p.flujo, paso: m.paso, referencia: p.referencia });
      await b.q("update mensajes set estado = 'enviado' where clave = $1", [m.clave]);
      n++;
    } catch (e) {
      await b.q("update mensajes set estado = 'fallido' where clave = $1", [m.clave]);
      await b.q("insert into registro (quien, accion, detalle) values ('Agente', 'No pudo enviar un mensaje', $1)", [`${m.clave}: ${e instanceof Error ? e.message : "error"}`.slice(0, 300)]);
    }
  }
}

const DE_CASO = { compro: "compro", respondio: "respondio", pausado: "pausado" } as const;
const DE_PERSONA = { reclamo: "reclamo", baja: "baja" } as const;
const NOMBRES = { compro: "compró", respondio: "respondió", pausado: "lo lleva una persona", reclamo: "tiene un reclamo", baja: "no quiere mensajes de venta" };
export type Marca = keyof typeof NOMBRES;
export const esMarca = (x: unknown): x is Marca => typeof x === "string" && Object.hasOwn(NOMBRES, x);

export async function marcar(b: Base, quien: string, id: string, marca: Marca, valor: boolean): Promise<string | null> {
  return b.tx(async (q) => {
    await q(CANDADO);
    const [c] = marca in DE_CASO
      ? await q(`update casos c set ${DE_CASO[marca as keyof typeof DE_CASO]} = $2 from personas p where c.id = $1 and p.id = c.persona_id returning p.nombre`, [id, valor])
      : await q(`update personas p set ${DE_PERSONA[marca as keyof typeof DE_PERSONA]} = $2 from casos c where c.id = $1 and p.id = c.persona_id returning p.nombre`, [id, valor]);
    if (!c) return "Ese seguimiento ya no existe.";
    await q("insert into registro (quien, accion, detalle, persona_id) values ($1, 'Marcó un seguimiento', $2, (select persona_id from casos where id = $3))", [quien, `${c.nombre}: ${valor ? "" : "ya no "}${NOMBRES[marca]}`, id]);
    return null;
  });
}
