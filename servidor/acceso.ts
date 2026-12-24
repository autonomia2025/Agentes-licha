// Ingreso al panel. Las claves se guardan con scrypt; de sesiones e invitaciones solo se guarda la huella.
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import type { Base, Consulta } from "./base.ts";

export type Rol = "dueno" | "equipo";
export interface Usuario { id: string; correo: string; nombre: string; rol: Rol }

const DIAS_SESION = 14;
const DIAS_INVITACION = 3;
const COSTO = { N: 2 ** 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };

const huella = (t: string) => createHash("sha256").update(t).digest("hex");
const secreto = () => randomBytes(32).toString("base64url");
export const limpiarCorreo = (c: string) => c.trim().toLowerCase();
export const correoValido = (c: string) => c.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c);

const derivar = (clave: string, sal: Buffer) => new Promise<Buffer>((ok, mal) =>
  scrypt(clave.normalize("NFKC"), sal, 32, COSTO, (e, r) => (e ? mal(e) : ok(r))));

export async function cifrarClave(clave: string): Promise<string> {
  const sal = randomBytes(16);
  return `${sal.toString("base64")}.${(await derivar(clave, sal)).toString("base64")}`;
}
async function coincide(clave: string, guardada: string): Promise<boolean> {
  const [sal, hash] = guardada.split(".").map((x) => Buffer.from(x, "base64"));
  return timingSafeEqual(await derivar(clave, sal), hash);
}
let senuelo: Promise<string> | undefined;

export function claveDebil(clave: string, correo = ""): string | null {
  if (clave.length < 12) return "Usa al menos 12 caracteres. Una frase corta funciona bien.";
  if (clave.length > 200) return "La clave es demasiado larga.";
  if (new Set(clave).size < 5) return "Usa una clave más variada.";
  const yo = correo.split("@")[0];
  if (yo.length > 3 && clave.toLowerCase().includes(yo)) return "La clave no puede contener tu correo.";
  return null;
}

async function crearSesion(q: Consulta, usuarioId: string): Promise<string> {
  const token = secreto();
  await q(`insert into sesiones (huella, usuario_id, vence) values ($1, $2, now() + interval '${DIAS_SESION} days')`, [huella(token), usuarioId]);
  return token;
}

export type Ingreso = { token: string } | { error: string };

export async function ingresar(b: Base, correo: string, clave: string, origen: string): Promise<Ingreso> {
  correo = limpiarCorreo(correo).slice(0, 200);
  // El intento se anota antes de revisar la clave, para que muchos intentos a la vez también cuenten.
  const [n] = await b.tx(async (q) => {
    await q("select pg_advisory_xact_lock(7302)");
    await q("delete from intentos where cuando < now() - interval '1 day'");
    const r = await q(`select count(*) filter (where correo = $1 and origen = $2)::int as par, count(*) filter (where correo = $1)::int as cuenta,
      count(*) filter (where origen = $2)::int as lugar from intentos where cuando > now() - interval '15 minutes'`, [correo, origen]);
    if (r[0].par < 5 && r[0].cuenta < 50 && r[0].lugar < 30) await q("insert into intentos (correo, origen) values ($1, $2)", [correo, origen]);
    return r;
  });
  if (n.par >= 5 || n.cuenta >= 50 || n.lugar >= 30) return { error: "Demasiados intentos. Espera 15 minutos y prueba de nuevo." };

  const [u] = await b.q("select id, clave, activo from usuarios where correo = $1", [correo]);
  // Mismo trabajo y misma respuesta aunque el correo no exista: así no se revela quién tiene cuenta.
  const bien = await coincide(clave.slice(0, 200), u?.clave ?? (await (senuelo ??= cifrarClave(secreto()))));
  if (!u || !bien || !u.activo) return { error: "El correo o la clave no coinciden." };
  return b.tx(async (q) => {
    await q("delete from intentos where correo = $1 and origen = $2", [correo, origen]);
    await q("delete from sesiones where vence < now()");
    await q("insert into registro (quien, accion) values ($1, 'Ingresó al panel')", [correo]);
    return { token: await crearSesion(q, u.id) };
  });
}

export async function usuarioDeSesion(b: Base, token: string | undefined): Promise<Usuario | null> {
  if (!token) return null;
  const [u] = await b.q("select u.id, u.correo, u.nombre, u.rol from sesiones s join usuarios u on u.id = s.usuario_id where s.huella = $1 and s.vence > now() and u.activo", [huella(token)]);
  return (u as Usuario) ?? null;
}

export const salir = (b: Base, token: string) => b.q("delete from sesiones where huella = $1", [huella(token)]);

/** Crea un enlace de un solo uso. También sirve para que alguien cambie su clave. */
export async function invitar(b: Base, quien: string, correo: string, nombre: string, rol: Rol): Promise<string> {
  const token = secreto();
  await b.tx(async (q) => {
    await q("delete from invitaciones where correo = $1", [correo]);
    await q(`insert into invitaciones (huella, correo, nombre, rol, vence) values ($1, $2, $3, $4, now() + interval '${DIAS_INVITACION} days')`, [huella(token), correo, nombre, rol]);
    await q("insert into registro (quien, accion, detalle) values ($1, 'Creó una invitación', $2)", [quien, correo]);
  });
  return token;
}

export async function verInvitacion(b: Base, token: string): Promise<{ correo: string; nombre: string } | null> {
  const [i] = await b.q("select correo, nombre from invitaciones where huella = $1 and usada is null and vence > now()", [huella(token)]);
  return (i as { correo: string; nombre: string }) ?? null;
}

export async function aceptarInvitacion(b: Base, token: string, clave: string): Promise<Ingreso> {
  const vencida = { error: "Este enlace ya se usó o venció. Pide uno nuevo." };
  const i = await verInvitacion(b, token);
  if (!i) return vencida;
  const debil = claveDebil(clave, i.correo);
  if (debil) return { error: debil };
  const cifrada = await cifrarClave(clave);
  return b.tx(async (q) => {
    const [v] = await q("update invitaciones set usada = now() where huella = $1 and usada is null and vence > now() returning correo, nombre, rol", [huella(token)]);
    if (!v) return vencida;
    const [u] = await q(`insert into usuarios (correo, nombre, rol, clave) values ($1, $2, $3, $4)
      on conflict (correo) do update set nombre = excluded.nombre, rol = excluded.rol, clave = excluded.clave, activo = true returning id`, [v.correo, v.nombre, v.rol, cifrada]);
    await q("delete from sesiones where usuario_id = $1", [u.id]); // una clave nueva cierra las sesiones viejas
    await q("insert into registro (quien, accion) values ($1, 'Definió su clave')", [v.correo]);
    return { token: await crearSesion(q, u.id) };
  });
}

/** Activa o quita el acceso. Nunca deja el panel sin un dueño activo. */
export async function cambiarAcceso(b: Base, quien: Usuario, id: string, activo: boolean): Promise<string | null> {
  return b.tx(async (q) => {
    await q("select pg_advisory_xact_lock(7303)");
    const [u] = await q("select correo, rol from usuarios where id = $1", [id]);
    if (!u) return "Esa persona ya no existe.";
    if (!activo && u.rol === "dueno" && (await q("select 1 from usuarios where rol = 'dueno' and activo and id <> $1", [id])).length === 0) return "Debe quedar al menos un dueño con acceso.";
    await q("update usuarios set activo = $2 where id = $1", [id, activo]);
    if (!activo) {
      await q("delete from sesiones where usuario_id = $1", [id]);
      await q("delete from invitaciones where correo = $1", [u.correo]);
    }
    await q("insert into registro (quien, accion, detalle) values ($1, $2, $3)", [quien.correo, activo ? "Devolvió el acceso" : "Quitó el acceso", u.correo]);
    return null;
  });
}
