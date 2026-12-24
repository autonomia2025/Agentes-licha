import { redirect } from "next/navigation";
import App from "../componentes/App.tsx";
import { base } from "../servidor/base.ts";
import { leerPanel } from "../servidor/panel.ts";
import { usuarioActual } from "../servidor/sesion.ts";
import * as a from "./acciones.ts";

export const dynamic = "force-dynamic";

export default async function Pagina() {
  const yo = await usuarioActual();
  if (!yo) redirect("/ingresar");
  const datos = await leerPanel(await base(), yo, Date.now());
  return <App servidor={{ datos, acciones: { refrescar: a.refrescar, revisar: a.revisar, enviar: a.enviar, marcar: a.marcar, flujo: a.flujo, config: a.config, invitar: a.invitar, acceso: a.cambiarAcceso, tomar: a.tomar, hablar: a.hablar, responderChat: a.responderChat, estadoChat: a.estadoChat, resolver: a.resolver, quitar: a.quitar, olvidar: a.olvidar, salir: a.salir } }} />;
}
