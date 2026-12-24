import { randomUUID } from "node:crypto";
import { baseLocal, basePostgres, type Base } from "../servidor/base.ts";

async function abrirReal(): Promise<Base> {
  const url = process.env.DATABASE_URL_PRUEBAS!;
  const esquema = `prueba_${randomUUID().slice(0, 8)}`;
  const raiz = await basePostgres(url);
  await raiz.varias(`create schema ${esquema}`);
  const b = await basePostgres(url, esquema);
  return { ...b, cerrar: async () => { await b.cerrar(); await raiz.varias(`drop schema ${esquema} cascade`); await raiz.cerrar(); } };
}

/** Siempre la base local; con DATABASE_URL_PRUEBAS, además un Postgres real. */
export const BASES: [string, () => Promise<Base>][] = [["local", () => baseLocal()], ...(process.env.DATABASE_URL_PRUEBAS ? [["postgres", abrirReal] as [string, () => Promise<Base>]] : [])];
