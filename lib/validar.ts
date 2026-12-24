// Lo que llega del navegador no es de confiar: aquí se revisa antes de guardarlo.
import { CONFIG_INICIAL } from "./datos.ts";
import { FLUJOS, revisarPlan } from "./flujos.ts";
import { indicacionesValidas } from "./indicaciones.ts";
import type { Config } from "./tipos.ts";

const RANGOS = { descuentoMax: [0, 30], margenMinimo: [10, 50], maxMensajesSemana: [0, 5], grupoControl: [0, 50] } as const;
const OPCIONES = { tono: ["cercano", "formal", "experto"], autonomia: ["supervisado", "controlado", "avanzado"] } as const;

/** Devuelve solo los campos conocidos y válidos, o null si algo no corresponde. */
export function revisarConfig(x: unknown): Partial<Config> | null {
  if (typeof x !== "object" || x === null || Array.isArray(x)) return null;
  const r: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(x)) {
    if (Object.hasOwn(RANGOS, k)) {
      const [min, max] = RANGOS[k as keyof typeof RANGOS];
      if (!Number.isInteger(v) || (v as number) < min || (v as number) > max) return null;
    } else if (Object.hasOwn(OPCIONES, k)) {
      if (!(OPCIONES[k as keyof typeof OPCIONES] as readonly unknown[]).includes(v)) return null;
    } else if (k === "activo") {
      if (typeof v !== "boolean") return null;
    } else if (k === "habilidades") {
      const claves = Object.keys(CONFIG_INICIAL.habilidades);
      if (typeof v !== "object" || v === null || Object.keys(v).length !== claves.length) return null;
      if (!claves.every((c) => typeof (v as Record<string, unknown>)[c] === "boolean")) return null;
    } else if (k === "vendedora") {
      if (typeof v !== "string" || !/^\p{L}[\p{L} ]{0,18}\p{L}$/u.test(v)) return null;
    } else if (k === "indicaciones") {
      if (!indicacionesValidas(v)) return null;
    } else if (k === "planes") {
      if (typeof v !== "object" || v === null || Array.isArray(v)) return null;
      if (!Object.entries(v).every(([id, pasos]) => FLUJOS.some((f) => f.id === id) && revisarPlan(id as (typeof FLUJOS)[number]["id"], pasos) === null)) return null;
    } else return null;
    r[k] = v;
  }
  return r as Partial<Config>;
}
