// La ficha de la tienda vive en la base de datos: así el código puede ser público y la marca no.
import { CONFIG_INICIAL, usarFicha } from "../lib/datos.ts";
import { revisarFicha, type Ficha } from "../lib/ficha.ts";
import { conCatalogo } from "../lib/shopify.ts";
import type { Base } from "./base.ts";

const VIGENCIA = 30_000;
let leida = 0, actual: Ficha | null = null;

/** Deja en uso la ficha guardada. Se vuelve a leer cada 30 segundos. */
export async function ponerFicha(b: Base, ahora = Date.now(), forzar = false): Promise<Ficha | null> {
  if (!forzar && ahora - leida < VIGENCIA) return actual;
  const [a] = await b.q("select ficha, informado, catalogo from ajustes");
  const f: Ficha | null = a?.ficha ?? null;
  actual = f && { ...f, productos: conCatalogo(f.productos, a?.catalogo ?? {}) };
  usarFicha(actual, a?.informado ?? {});
  leida = ahora;
  return actual;
}

export async function guardarFicha(b: Base, f: unknown): Promise<string[]> {
  const problemas = revisarFicha(f);
  if (problemas.length) return problemas;
  const ficha = f as Ficha;
  await b.q("insert into ajustes (config, ficha) values ($1, $2) on conflict (id) do update set ficha = excluded.ficha", [JSON.stringify({ ...CONFIG_INICIAL, ...ficha.config }), JSON.stringify(ficha)]);
  await b.q("insert into registro (quien, accion, detalle) values ('Instalación', 'Cargó la ficha de la tienda', $1)", [`${ficha.productos.length} productos`]);
  await ponerFicha(b, Date.now(), true);
  return [];
}

/** El dueño completa o corrige lo que la tienda informa. Vacío: vuelve a lo que dice la ficha. */
export async function informar(b: Base, quien: string, tema: string, respuesta: string): Promise<void> {
  const t = respuesta.trim().slice(0, 600);
  await b.tx(async (q) => {
    const [a] = await q("select informado from ajustes for update");
    const nuevo = { ...a?.informado };
    if (t) nuevo[tema] = t; else delete nuevo[tema];
    await q("insert into ajustes (config, informado) values ($1, $2) on conflict (id) do update set informado = excluded.informado", [JSON.stringify(CONFIG_INICIAL), JSON.stringify(nuevo)]);
    await q("insert into registro (quien, accion, detalle) values ($1, 'Cambió lo que informa la tienda', $2)", [quien, `${tema}: ${t || "(sin respuesta)"}`.slice(0, 500)]);
  });
  await ponerFicha(b, Date.now(), true);
}
export const leerInformado = async (b: Base): Promise<Record<string, string>> => (await b.q("select informado from ajustes"))[0]?.informado ?? {};

/** Los arreglos de la tienda que el dueño ya dio por hechos. */
export const leerResueltas = async (b: Base): Promise<string[]> => (await b.q("select resueltas from ajustes"))[0]?.resueltas ?? [];
export async function resolverMejora(b: Base, quien: string, id: string, si: boolean): Promise<void> {
  await b.tx(async (q) => {
    await q(`insert into ajustes (config, resueltas) values ($1, case when $3 then array[$2::text] else '{}' end)
      on conflict (id) do update set resueltas = case when $3 then array_append(array_remove(ajustes.resueltas, $2::text), $2::text) else array_remove(ajustes.resueltas, $2::text) end`, [JSON.stringify(CONFIG_INICIAL), id, si]);
    await q("insert into registro (quien, accion, detalle) values ($1, $2, $3)", [quien, si ? "Dio por hecho un arreglo" : "Reabrió un arreglo", id]);
  });
}
