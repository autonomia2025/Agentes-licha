// La primera vez: comprueba la clave de instalación, carga la ficha y entrega el enlace del dueño. Después de eso no hace nada más.
import { createHash, timingSafeEqual } from "node:crypto";
import { correoValido, invitar, limpiarCorreo } from "./acceso.ts";
import type { Base } from "./base.ts";
import { guardarFicha } from "./ficha.ts";

export const instalada = async (b: Base): Promise<boolean> => (await b.q("select 1 from usuarios limit 1")).length > 0;
const huella = (t: string) => createHash("sha256").update(t).digest();

export async function instalar(b: Base, x: { clave: string; correo: string; nombre: string; ficha: string }): Promise<{ token: string } | { error: string }> {
  if (await instalada(b)) return { error: "El panel ya está instalado. Entra con tu correo y tu clave." };
  const debe = process.env.CRON_SECRET?.trim() ?? "";
  if (debe.length < 24) return { error: "Falta CRON_SECRET en la configuración del hosting, con 24 caracteres o más." };
  if (!timingSafeEqual(huella(x.clave.trim()), huella(debe))) return { error: "La clave de instalación no coincide." };
  const correo = limpiarCorreo(x.correo), nombre = x.nombre.trim().slice(0, 80);
  if (!correoValido(correo) || !nombre) return { error: "Revisa el nombre y el correo." };
  if (x.ficha) {
    let f: unknown;
    try { f = JSON.parse(x.ficha); } catch { return { error: "Ese archivo no es una ficha." }; }
    const problemas = await guardarFicha(b, f);
    if (problemas.length) return { error: `La ficha tiene problemas: ${problemas.slice(0, 3).join(" ")}` };
  } else if (!(await b.q("select 1 from ajustes where ficha is not null")).length) return { error: "Falta el archivo con la ficha de la tienda." };
  return { token: await invitar(b, "Instalación", correo, nombre, "dueno") };
}
