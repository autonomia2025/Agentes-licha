"use server";
// Lo que el navegador puede pedir. Cada función revisa la sesión, el permiso y los datos: nada de afuera es de confiar.
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Respuesta } from "../lib/panel.ts";
import { FLUJOS } from "../lib/seguimientos.ts";
import { revisarConfig } from "../lib/validar.ts";
import * as acceso from "../servidor/acceso.ts";
import { alimentarSimulacion, procesarAvisos, tomarAlerta } from "../servidor/tienda.ts";
import * as chat from "../servidor/conversaciones.ts";
import { FICHA } from "../lib/datos.ts";
import { informar as guardarInformado, resolverMejora as guardarMejora } from "../servidor/ficha.ts";
import { base } from "../servidor/base.ts";
import { leerPanel } from "../servidor/panel.ts";
import * as seg from "../servidor/seguimientos.ts";
import { borrarToken, exigir, guardarToken, leerToken, origen, usuarioActual } from "../servidor/sesion.ts";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const TIPOS_ALERTA: string[] = ["vencido", "entrega", "problema", "proveedor", "sin_numero", "quieto", "aduana", "reparto", "por_vencer"];
const texto = (x: unknown) => (typeof x === "string" ? x : "");

async function responder(rol: acceso.Rol | undefined, hacer: (u: acceso.Usuario) => Promise<Omit<Respuesta, "datos"> | void>): Promise<Respuesta> {
  const u = await usuarioActual();
  if (!u) redirect("/ingresar");
  if (rol && u.rol !== rol) return { error: "Solo el dueño puede hacer esto." };
  try {
    const r = (await hacer(u)) ?? {};
    return { ...r, datos: await leerPanel(await base(), u, Date.now()) };
  } catch (e) {
    console.error(e);
    return { error: "No se pudo guardar. Inténtalo de nuevo." };
  }
}

export async function refrescar() { return responder(undefined, async () => {}); }

export async function revisar() {
  return responder(undefined, async () => {
    const b = await base();
    await alimentarSimulacion(b, Date.now());
    await procesarAvisos(b);
    const n = await seg.darVuelta(b, Date.now());
    return { hecho: n === 0 ? "No había nada que enviar" : n === 1 ? "Se envió 1 mensaje de prueba" : `Se enviaron ${n} mensajes de prueba` };
  });
}

export async function enviar(id: string) {
  return responder(undefined, async (u) => {
    if (!UUID.test(texto(id))) return { error: "Ese seguimiento ya no existe." };
    const motivo = await seg.enviarCaso(await base(), u.correo, id, Date.now());
    return motivo ? { error: motivo } : { hecho: "Mensaje de prueba enviado" };
  });
}

export async function marcar(id: string, marca: seg.Marca, valor: boolean) {
  return responder(undefined, async (u) => {
    if (!UUID.test(texto(id)) || !seg.esMarca(marca) || typeof valor !== "boolean") return { error: "Ese seguimiento ya no existe." };
    const error = await seg.marcar(await base(), u.correo, id, marca, valor);
    return error ? { error } : {};
  });
}

export async function tomar(pedido: string, tipo: string) {
  return responder(undefined, async (u) => {
    if (!TIPOS_ALERTA.includes(texto(tipo)) || texto(pedido).length > 100) return { error: "Ese pedido ya no existe." };
    const error = await tomarAlerta(await base(), u.correo, texto(pedido), tipo);
    return error ? { error } : { hecho: "Anotado: lo llevas tú" };
  });
}

export async function hablar(id: string | null, dicho: string) {
  return responder(undefined, async () => {
    if ((id !== null && !UUID.test(texto(id))) || !texto(dicho).trim()) return { error: "No se pudo enviar el mensaje." };
    return { chat: (await chat.hablar(await base(), { id: id ?? undefined, canal: "web", texto: texto(dicho).slice(0, 400) }, Date.now())) ?? undefined };
  });
}
export async function responderChat(id: string, dicho: string) {
  return responder(undefined, async (u) => {
    const t = texto(dicho).trim().slice(0, 1000);
    if (!UUID.test(texto(id)) || !t) return { error: "Escribe un mensaje." };
    const error = await chat.responderPersona(await base(), u.correo, id, t, Date.now());
    return error ? { error } : {};
  });
}
export async function estadoChat(id: string, estado: chat.EstadoChat) {
  return responder(undefined, async (u) => {
    if (!UUID.test(texto(id)) || !["agente", "persona", "cerrada"].includes(estado)) return { error: "Esa conversación ya no existe." };
    const error = await chat.cambiarEstado(await base(), u.correo, id, estado, Date.now());
    return error ? { error } : { hecho: { agente: "El agente sigue desde aquí", persona: "Ahora respondes tú", cerrada: "Conversación resuelta" }[estado] };
  });
}
export async function resolver(id: string, acepta: boolean, dicho: string, ensenar: boolean) {
  return responder(undefined, async (u) => {
    if (!UUID.test(texto(id)) || typeof acepta !== "boolean") return { error: "Eso ya no existe." };
    const b = await base();
    const [s] = await b.q("select tipo from solicitudes where id = $1", [id]);
    // Devolver dinero y rebajar precios lo decide el dueño.
    if (u.rol !== "dueno" && acepta && ["devolucion", "descuento", "cancelacion"].includes(s?.tipo)) return { error: "Solo el dueño puede aprobar esto." };
    const error = await chat.resolverSolicitud(b, u.correo, id, acepta, texto(dicho).slice(0, 1000), ensenar === true, Date.now());
    return error ? { error } : { hecho: s.tipo === "duda" ? "Respuesta enviada" : acepta ? "Aprobado. Ya se le avisó." : "Rechazado. Ya se le avisó." };
  });
}
export async function quitar(id: string, i: number) {
  return responder(undefined, async () => {
    if (!UUID.test(texto(id)) || !Number.isInteger(i)) return { error: "Ese carrito ya no existe." };
    const error = await chat.quitarDelCarrito(await base(), id, i, Date.now());
    return error ? { error } : {};
  });
}
export async function olvidar(id: string) {
  return responder("dueno", async () => {
    if (UUID.test(texto(id))) await chat.olvidar(await base(), id);
    return { hecho: "Respuesta borrada" };
  });
}

export async function informar(tema: string, dicho: string) {
  return responder("dueno", async (u) => {
    const b = await base();
    if (!FICHA.informacion.some((d) => d.tema === texto(tema))) return { error: "Ese tema no existe." };
    await guardarInformado(b, u.correo, tema, texto(dicho));
    return { hecho: texto(dicho).trim() ? "Guardado. El agente ya lo sabe." : "El agente volverá a preguntarte por esto." };
  });
}

export async function resolverMejora(id: string, si: boolean) {
  return responder("dueno", async (u) => {
    const b = await base();
    if (!FICHA.mejoras.some((m) => m.id === texto(id))) return { error: "Esa mejora no existe." };
    await guardarMejora(b, u.correo, texto(id), si === true);
    return {};
  });
}

export async function flujo(id: string) {
  return responder("dueno", async (u) => {
    const f = FLUJOS.find((x) => x.id === id);
    if (!f) return { error: "Ese seguimiento no existe." };
    await seg.alternarFlujo(await base(), u.correo, f.id);
  });
}

export async function config(cambio: unknown) {
  return responder(undefined, async (u) => {
    const c = revisarConfig(cambio);
    if (!c) return { error: "Ese valor no está permitido." };
    // En una emergencia cualquiera del equipo puede detener al agente; todo lo demás es del dueño.
    const soloPausa = Object.keys(c).length === 1 && c.activo === false;
    if (u.rol !== "dueno" && !soloPausa) return { error: "Solo el dueño puede cambiar los límites." };
    await seg.guardarConfig(await base(), u.correo, c);
  });
}

export async function invitar(correo: string, nombre: string, rol: string) {
  return responder("dueno", async (u) => {
    const c = acceso.limpiarCorreo(texto(correo)), n = texto(nombre).trim().slice(0, 80);
    if (!acceso.correoValido(c)) return { error: "Revisa el correo." };
    if (!n) return { error: "Falta el nombre." };
    if (rol !== "dueno" && rol !== "equipo") return { error: "Elige un permiso." };
    if (c === u.correo && rol !== "dueno") return { error: "No puedes quitarte el permiso de dueño." };
    const token = await acceso.invitar(await base(), u.correo, c, n, rol);
    const h = await headers();
    const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
    // El código va después de "#": así no llega a los registros de ningún servidor.
    return { enlace: `${process.env.PANEL_URL ?? `${host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https"}://${host}`}/invitacion#${token}` };
  });
}

export async function cambiarAcceso(id: string, activo: boolean) {
  return responder("dueno", async (u) => {
    if (!UUID.test(texto(id)) || typeof activo !== "boolean") return { error: "Esa persona ya no existe." };
    const error = await acceso.cambiarAcceso(await base(), u, id, activo);
    return error ? { error } : { hecho: activo ? "Acceso devuelto" : "Acceso quitado" };
  });
}

export async function salir(): Promise<Respuesta> {
  await exigir().catch(() => {});
  const t = await leerToken();
  if (t) await acceso.salir(await base(), t);
  await borrarToken();
  redirect("/ingresar");
}

export async function ingresar(_: string | null, f: FormData): Promise<string | null> {
  const r = await acceso.ingresar(await base(), texto(f.get("correo")), texto(f.get("clave")), await origen());
  if ("error" in r) return r.error;
  await guardarToken(r.token);
  redirect("/");
}

export async function verInvitacion(token: string) { return acceso.verInvitacion(await base(), texto(token).slice(0, 100)); }

export async function aceptarInvitacion(token: string, clave: string): Promise<string | null> {
  const r = await acceso.aceptarInvitacion(await base(), texto(token).slice(0, 100), texto(clave));
  if ("error" in r) return r.error;
  await guardarToken(r.token);
  redirect("/");
}
