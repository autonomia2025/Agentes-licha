import type { DatosPanel } from "../lib/panel.ts";
import type { Usuario } from "./acceso.ts";
import type { Base } from "./base.ts";
import { leerConversaciones, leerSaber } from "./conversaciones.ts";
import { leerTienda } from "./tienda.ts";
import { leerAjustes, leerCasos, leerEnvios } from "./seguimientos.ts";

export async function leerPanel(b: Base, yo: Usuario, ahora: number): Promise<DatosPanel> {
  const [ajustes, casos, envios, tienda, conversaciones, saber, equipo] = await Promise.all([
    leerAjustes(b.q), leerCasos(b.q, ahora), leerEnvios(b.q, ahora), leerTienda(b.q, ahora), leerConversaciones(b.q, ahora), leerSaber(b.q),
    yo.rol === "dueno" ? b.q("select id, correo, nombre, rol, activo from usuarios order by creado") : [],
  ]);
  return { yo, ...ajustes, casos, envios, tienda, ...conversaciones, saber, reloj: ahora, equipo: equipo.map((u) => ({ id: u.id, correo: u.correo, nombre: u.nombre, rol: u.rol, activo: u.activo })) };
}
