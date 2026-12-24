// Qué puertas tienen clave, cuáles encendió el dueño y si de verdad responden. Las claves nunca salen de aquí.
import { PUERTAS, type Conexiones, type EstadoPuerta, type Puerta, type Salida } from "../lib/conexiones.ts";
import { CONFIG_INICIAL } from "../lib/datos.ts";
import type { Config } from "../lib/tipos.ts";
import type { Base, Consulta } from "./base.ts";
import { CANDADO } from "./candado.ts";

const faltantes = (p: (typeof PUERTAS)[number]) => p.claves.filter((c) => !process.env[c]?.trim());

export async function leerConexiones(q: Consulta): Promise<Conexiones> {
  const [a] = await q("select encendido, comprobado, simulacion, ficha is not null as con_ficha from ajustes");
  const conTienda = !!process.env.SHOPIFY_TIENDA?.trim(), real = conTienda && !a?.simulacion && !!a?.con_ficha;
  return {
    real,
    ...(conTienda && !real && { problema: a?.simulacion ? "Esta base tiene personas inventadas. Para conectar la tienda real hay que usar una base de datos nueva." : "Falta cargar la ficha de la tienda. Hasta entonces no se conecta nada." }),
    ...(a?.comprobado?.traido && { traido: a.comprobado.traido }), ...(a?.comprobado?.comparado && { comparado: a.comprobado.comparado }),
    ...(a?.comprobado?.plantillas && { plantillas: a.comprobado.plantillas.estados }),
    puertas: PUERTAS.map((p): EstadoPuerta => {
      const faltan = faltantes(p), c = a?.comprobado?.[p.id];
      return { id: p.id, faltan, encendida: real && !faltan.length && ("fija" in p || !!a?.encendido?.[p.id]), ...(c && { ok: c.ok, nota: c.nota, cuando: c.cuando }) };
    }),
  };
}
export const abierta = (c: Conexiones, id: Puerta) => c.real && c.puertas.some((p) => p.id === id && p.encendida);

/** Por dónde y desde cuándo se puede escribir. Sin tienda real no hay límite: todo es de mentira. */
export async function leerSalida(q: Consulta): Promise<Salida | undefined> {
  const c = await leerConexiones(q);
  if (!c.real && !c.problema) return undefined;
  const [a] = await q("select encendido, comprobado->'plantillas'->'estados' as plantillas from ajustes");
  return {
    ...Object.fromEntries((["correo", "whatsapp"] as const).filter((x) => abierta(c, x)).map((x) => [x, Date.parse(a.encendido[x])])),
    ...(abierta(c, "whatsapp") && { aprobadas: Object.entries(a.plantillas ?? {}).filter(([, e]) => e === "aprobada").map(([n]) => n) }),
  };
}

/** Con clientes reales, lo que toca un pedido siempre lo aprueba una persona, y no se ofrecen descuentos que Shopify no conozca. */
export function reglasDe(config: Config, c: Conexiones): Config {
  if (!c.real) return config;
  return { ...config, autonomia: config.autonomia === "avanzado" ? "controlado" : config.autonomia, habilidades: { ...config.habilidades, descuentos: config.habilidades.descuentos && abierta(c, "cambios") } };
}

export async function anotarPrueba(b: Base, id: Puerta | "traido" | "comparado", ok: boolean, nota: string): Promise<void> {
  await b.q("insert into ajustes (config, comprobado) values ($1, $2) on conflict (id) do update set comprobado = ajustes.comprobado || excluded.comprobado",
    [JSON.stringify(CONFIG_INICIAL), JSON.stringify({ [id]: { ok, nota: nota.slice(0, 300), cuando: Date.now() } })]);
}

/** Enciende o apaga una puerta. Solo se enciende si tiene sus claves y acaba de responder bien. */
export async function encender(b: Base, quien: string, id: Puerta, si: boolean, comprobar: (id: Puerta) => Promise<{ ok: boolean; nota: string }>, ahora: number): Promise<string | null> {
  const p = PUERTAS.find((x) => x.id === id)!;
  if ("fija" in p) return "Shopify se lee siempre que esté conectada.";
  if (si) {
    const c = await leerConexiones(b.q);
    if (c.problema) return c.problema;
    if (!c.real) return "Primero hay que conectar Shopify.";
    if (faltantes(p).length) return `Faltan claves para ${p.nombre}.`;
    if ("antes" in p && !abierta(c, p.antes)) return `Primero enciende ${PUERTAS.find((x) => x.id === p.antes)!.nombre.toLowerCase()}.`;
    const r = await comprobar(id);
    await anotarPrueba(b, id, r.ok, r.nota);
    if (!r.ok) return `No se encendió. ${r.nota}`;
  }
  await b.tx(async (q) => {
    await q(CANDADO);
    const [a] = await q("select encendido from ajustes");
    const e = { ...a?.encendido };
    if (si) e[id] ??= new Date(ahora).toISOString(); else delete e[id];
    // Sin IA no queda nadie atendiendo el chat de la tienda.
    if (!si && id === "ia") delete e.chat;
    await q("insert into ajustes (config, encendido) values ($1, $2) on conflict (id) do update set encendido = excluded.encendido", [JSON.stringify(CONFIG_INICIAL), JSON.stringify(e)]);
    await q("insert into registro (quien, accion, detalle) values ($1, $2, $3)", [quien, si ? "Encendió una conexión" : "Apagó una conexión", p.nombre]);
  });
  return null;
}
