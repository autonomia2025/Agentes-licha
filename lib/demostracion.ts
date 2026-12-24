// Hace vivir la tienda simulada dentro del navegador, para la demostración sin servidor.
import { mensajeriaSimulada, type Envio } from "./conexiones.ts";
import { procesar, type FlujoId } from "./seguimientos.ts";
import { avisos, RELOJ_INICIAL, TAMANO } from "./tienda-simulada.ts";
import { aplicar, tiendaVacia, type Tienda } from "./tienda.ts";
import type { Config } from "./tipos.ts";

export interface Demo { tienda: Tienda; reloj: number; envios: Envio[]; tomadas: Record<string, string>; serie: number }
const HORA = 3_600_000;
let lista: ReturnType<typeof avisos> | undefined;

/** Avanza el reloj: llegan avisos de la tienda y el agente decide, en el mismo orden en que pasaría de verdad. */
export function avanzar(d: Demo, hasta: number, conf: Config, apagados: FlujoId[], paso = HORA / 4): Demo {
  lista ??= avisos(TAMANO);
  const tienda = structuredClone(d.tienda), m = mensajeriaSimulada(d.envios);
  let serie = d.serie, desde = d.reloj;
  const nuevoId = () => `d${++serie}`;
  let i = lista.findIndex((e) => e.ocurrido > desde);
  if (i < 0) i = lista.length;
  for (let t = Math.min(desde + paso, hasta); ; t = Math.min(t + paso, hasta)) {
    for (; i < lista.length && lista[i].ocurrido <= t; i++) aplicar(tienda, lista[i], { nuevoId });
    tienda.casos = procesar(tienda.casos, t, conf, m, apagados);
    if (t >= hasta) break;
  }
  return { ...d, tienda, reloj: hasta, envios: m.enviados, serie };
}

/** Parte con cinco semanas de historia ya vividas. */
export const iniciar = (conf: Config): Demo =>
  avanzar(avanzar({ tienda: tiendaVacia(), reloj: RELOJ_INICIAL - 40 * 24 * HORA, envios: [], tomadas: {}, serie: 0 }, RELOJ_INICIAL - HORA, conf, [], 3 * HORA), RELOJ_INICIAL, conf, []);
