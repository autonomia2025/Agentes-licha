// Lo mínimo para vestir las páginas de ingreso con los colores de la tienda. No lleva productos ni datos: las ve cualquiera.
import { FICHA } from "../lib/datos.ts";
import { estiloDe } from "../lib/ficha.ts";
import { base } from "./base.ts";

export interface Marca { estilo: string; logo?: string; nombre?: string }
export async function marca(): Promise<Marca> {
  await base();
  return { estilo: estiloDe(FICHA), ...(!FICHA.ficticia && { logo: FICHA.logo, nombre: FICHA.nombre }) };
}
