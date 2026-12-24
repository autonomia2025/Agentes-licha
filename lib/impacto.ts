// Mide lo que el agente agrega de verdad: compara a quienes contactó
// con un grupo parecido, elegido al azar, al que no contactó.

/** Asignación estable: la misma persona siempre cae en el mismo grupo. */
export function enGrupoControl(clienteId: string, porcentaje: number, experimento = "recuperacion-1"): boolean {
  let h = 2166136261;
  for (const letra of `${experimento}:${clienteId}`) {
    h ^= letra.codePointAt(0)!;
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return (h >>> 0) % 10000 < porcentaje * 100;
}

export interface Grupo { personas: number; compras: number }

export interface Impacto {
  tasaAgente: number;
  tasaControl: number;
  diferencia: number;
  minimo: number;
  maximo: number;
  concluyente: boolean;
  pedidosExtra: number;
  beneficio: number;
}

export function medirImpacto(
  agente: Grupo, control: Grupo,
  dinero: { margenPorPedido: number; costos: number },
): Impacto {
  if (agente.personas <= 0 || control.personas <= 0) throw new Error("Ambos grupos necesitan personas.");
  const a = agente.compras / agente.personas;
  const b = control.compras / control.personas;
  const error = Math.sqrt((a * (1 - a)) / agente.personas + (b * (1 - b)) / control.personas);
  const diferencia = a - b;
  const minimo = diferencia - 1.96 * error;
  const maximo = diferencia + 1.96 * error;
  const pedidosExtra = Math.round(diferencia * agente.personas);
  return {
    tasaAgente: a, tasaControl: b, diferencia, minimo, maximo,
    concluyente: minimo > 0 || maximo < 0,
    pedidosExtra,
    beneficio: pedidosExtra * dinero.margenPorPedido - dinero.costos,
  };
}
