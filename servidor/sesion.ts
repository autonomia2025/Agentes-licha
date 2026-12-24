import { cookies, headers } from "next/headers";
import { usuarioDeSesion, type Rol, type Usuario } from "./acceso.ts";
import { base } from "./base.ts";

const SEGURA = process.env.NODE_ENV === "production";
const COOKIE = SEGURA ? "__Host-sesion" : "sesion";

export const leerToken = async () => (await cookies()).get(COOKIE)?.value;
export const guardarToken = async (token: string) => {
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: SEGURA, sameSite: "lax", path: "/", maxAge: 14 * 86_400 });
};
export const borrarToken = async () => { (await cookies()).set(COOKIE, "", { httpOnly: true, secure: SEGURA, sameSite: "lax", path: "/", maxAge: 0 }); };
export const origen = async () => (await headers()).get("x-forwarded-for")?.split(",")[0].trim().slice(0, 64) || "local";

export const usuarioActual = async (): Promise<Usuario | null> => usuarioDeSesion(await base(), await leerToken());

/** Toda acción del panel empieza por aquí. */
export async function exigir(rol?: Rol): Promise<Usuario> {
  const u = await usuarioActual();
  if (!u) throw new Error("Sesión vencida");
  if (rol && u.rol !== rol) throw new Error("Sin permiso");
  return u;
}
