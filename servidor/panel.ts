import type { DatosPanel } from "../lib/panel.ts";
import type { Usuario } from "./acceso.ts";
import type { Base } from "./base.ts";
import { leerConversaciones, leerSaber } from "./conversaciones.ts";
import { leerInformado, leerResueltas } from "./ficha.ts";
import { leerConexiones, leerSalida } from "./puertas.ts";
import { leerTienda } from "./tienda.ts";
import { leerAjustes, leerCasos, leerEnvios } from "./seguimientos.ts";

export async function leerPanel(b: Base, yo: Usuario, ahora: number): Promise<DatosPanel> {
  const [ajustes, casos, envios, tienda, conversaciones, saber, informado, resueltas, conexiones, salida, equipo] = await Promise.all([
    leerAjustes(b.q), leerCasos(b.q, ahora), leerEnvios(b.q, ahora), leerTienda(b.q, ahora), leerConversaciones(b.q, ahora), leerSaber(b.q), leerInformado(b), leerResueltas(b), leerConexiones(b.q), leerSalida(b.q),
    yo.rol === "dueno" ? b.q("select id, correo, nombre, rol, activo from usuarios order by creado") : [],
  ]);
  return { yo, ...ajustes, casos, envios, tienda, ...conversaciones, saber, informado, resueltas, conexiones, salida, reloj: ahora, equipo: equipo.map((u) => ({ id: u.id, correo: u.correo, nombre: u.nombre, rol: u.rol, activo: u.activo })) };
}
