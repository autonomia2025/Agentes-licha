// Conexión a la base de datos: Postgres con DATABASE_URL, o una base local en .datos para desarrollar.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { ponerFicha } from "./ficha.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Fila = Record<string, any>;
export type Consulta = (sql: string, valores?: unknown[]) => Promise<Fila[]>;
export interface Base {
  q: Consulta;
  tx<T>(f: (q: Consulta) => Promise<T>): Promise<T>;
  varias(sql: string): Promise<void>;
  cerrar(): Promise<void>;
}

export async function basePostgres(url: string, esquema?: string): Promise<Base> {
  const { default: pg } = await import("pg");
  const pool = new pg.Pool({ connectionString: url, max: 5, options: esquema ? `-c search_path=${esquema}` : undefined });
  pool.on("error", (e) => console.error("Conexión a la base perdida:", e.message));
  return {
    q: async (sql, v) => (await pool.query(sql, v)).rows,
    async varias(sql) {
      const c = await pool.connect();
      let roto: Error | undefined;
      try { await c.query(sql); } catch (e) { await c.query("rollback").catch((x: Error) => { roto = x; }); throw e; } finally { c.release(roto); }
    },
    cerrar: () => pool.end(),
    async tx(f) {
      const c = await pool.connect();
      let roto: Error | undefined;
      try {
        await c.query("begin");
        const r = await f(async (sql, v) => (await c.query(sql, v)).rows);
        await c.query("commit");
        return r;
      } catch (e) {
        await c.query("rollback").catch((x: Error) => { roto = x; });
        throw e;
      } finally { c.release(roto); }
    },
  };
}

export async function baseLocal(carpeta?: string): Promise<Base> {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = await PGlite.create(carpeta);
  return {
    q: async (sql, v) => (await db.query<Fila>(sql, v)).rows,
    varias: async (sql) => { await db.exec(sql); },
    cerrar: () => db.close(),
    tx: (f) => db.transaction((t) => f(async (sql, v) => (await t.query<Fila>(sql, v)).rows)),
  };
}

export async function migrar(b: Base): Promise<string[]> {
  // El candado hace que dos servidores que parten a la vez esperen su turno.
  const turno = "begin; select pg_advisory_xact_lock(7305);";
  await b.varias(`${turno} create table if not exists migraciones (nombre text primary key, cuando timestamptz not null default now()); alter table migraciones enable row level security; commit;`);
  const carpeta = join(process.cwd(), "migraciones");
  const hechas: string[] = [];
  for (const nombre of (await readdir(carpeta)).filter((n) => n.endsWith(".sql")).sort()) {
    if ((await b.q("select 1 from migraciones where nombre = $1", [nombre])).length) continue;
    const sql = await readFile(join(carpeta, nombre), "utf8");
    // Un solo bloque: o se aplica completa con su marca, o no se aplica nada. La marca va primero: si otro ya la puso, se detiene ahí.
    await b.varias(`${turno}\ninsert into migraciones (nombre) values ('${nombre.replaceAll("'", "''")}');\n${sql}\ncommit;`)
      .catch(async (e) => {
        await b.varias("rollback").catch(() => {});
        if (!(await b.q("select 1 from migraciones where nombre = $1", [nombre])).length) throw e;
      });
    hechas.push(nombre);
  }
  return hechas;
}

export async function abrirBase(): Promise<Base> {
  const url = process.env.DATABASE_URL;
  if (url) return basePostgres(url);
  if (process.env.NODE_ENV === "production") throw new Error("Falta DATABASE_URL.");
  const { mkdir } = await import("node:fs/promises");
  await mkdir(".datos", { recursive: true });
  const b = await baseLocal(".datos/base");
  await migrar(b);
  return b;
}

const g = globalThis as { __base?: Promise<Base> };
export async function base(): Promise<Base> {
  const b = await (g.__base ??= abrirBase().then(async (x) => { await migrar(x); return x; }).catch((e) => { g.__base = undefined; throw e; }));
  await ponerFicha(b);
  return b;
}
