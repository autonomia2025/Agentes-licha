import { redirect } from "next/navigation";
import App from "../componentes/App.tsx";
import { base } from "../servidor/base.ts";
import { ponerFicha } from "../servidor/ficha.ts";
import { leerPanel } from "../servidor/panel.ts";
import { usuarioActual } from "../servidor/sesion.ts";
import * as a from "./acciones.ts";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export default async function Pagina() {
  const yo = await usuarioActual();
  if (!yo) redirect("/ingresar");
  const b = await base();
  const [datos, ficha] = await Promise.all([leerPanel(b, yo, Date.now()), ponerFicha(b)]);
  return <App ficha={ficha} servidor={{ datos, acciones: { refrescar: a.refrescar, revisar: a.revisar, enviar: a.enviar, marcar: a.marcar, flujo: a.flujo, config: a.config, invitar: a.invitar, acceso: a.cambiarAcceso, tomar: a.tomar, hablar: a.hablar, responderChat: a.responderChat, estadoChat: a.estadoChat, resolver: a.resolver, quitar: a.quitar, olvidar: a.olvidar, informar: a.informar, resolverMejora: a.resolverMejora, conexion: a.conexion, comprobar: a.comprobar, hecha: a.hecha, plantillas: a.plantillas, traer: a.traer, comparar: a.comparar, salir: a.salir } }} />;
}
