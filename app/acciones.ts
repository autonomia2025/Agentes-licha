"use server";
// Lo que el navegador puede pedir. Cada función revisa la sesión, el permiso y los datos: nada de afuera es de confiar.
import { headers } from "next/headers";
import { after } from "next/server";
import { redirect } from "next/navigation";
import type { Respuesta } from "../lib/panel.ts";
import { FLUJOS, SIEMPRE } from "../lib/seguimientos.ts";
import { revisarConfig } from "../lib/validar.ts";
import * as acceso from "../servidor/acceso.ts";
import { alimentarSimulacion, procesarAvisos, tomarAlerta } from "../servidor/tienda.ts";
import * as chat from "../servidor/conversaciones.ts";
import { FICHA } from "../lib/datos.ts";
import { informar as guardarInformado, resolverMejora as guardarMejora } from "../servidor/ficha.ts";
import { base } from "../servidor/base.ts";
import { leerPanel } from "../servidor/panel.ts";
import * as seg from "../servidor/seguimientos.ts";
import { entregaPara } from "../servidor/canales.ts";
import { comprobar as probar } from "../servidor/comprobar.ts";
import { marcarHecha } from "../servidor/gestiones.ts";
import { cerebroPara } from "../servidor/ia.ts";
import { abierta, anotarPrueba, encender, leerConexiones } from "../servidor/puertas.ts";
import { cerebroSimulado } from "../lib/cerebro-simulado.ts";
import { esPuerta } from "../lib/conexiones.ts";
import { ErrorServicio } from "../servidor/pedir.ts";
import { ponerPlantillas } from "../servidor/plantillas.ts";
import type { Base } from "../servidor/base.ts";
import * as primera from "../servidor/instalar.ts";
import { compararYAnotar, traerTienda } from "../servidor/shopify.ts";
import { borrarToken, exigir, guardarToken, leerToken, origen, usuarioActual } from "../servidor/sesion.ts";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const TIPOS_ALERTA: string[] = ["vencido", "entrega", "problema", "proveedor", "sin_numero", "quieto", "aduana", "reparto", "por_vencer"];
const texto = (x: unknown) => (typeof x === "string" ? x : "");

/** Se hace después de responder: puede tardar y el dueño no tiene por qué esperar. */
const mandarPlantillas = (b: Base) => after(async () => {
  const c = await leerConexiones(b.q);
  if (abierta(c, "whatsapp")) await ponerPlantillas(b, Date.now()).then((r) => r.fallas.forEach((f) => console.error("Plantilla:", f)), (e) => console.error("Plantillas:", e instanceof Error ? e.message : e));
});

async function responder(rol: acceso.Rol | undefined, hacer: (u: acceso.Usuario) => Promise<Omit<Respuesta, "datos"> | void>): Promise<Respuesta> {
  const u = await usuarioActual();
  if (!u) redirect("/ingresar");
  if (rol && u.rol !== rol) return { error: "Solo el dueño puede hacer esto." };
  try {
    const r = (await hacer(u)) ?? {};
    return { ...r, datos: await leerPanel(await base(), u, Date.now()) };
  } catch (e) {
    console.error(e);
    return { error: e instanceof ErrorServicio ? e.message : "No se pudo guardar. Inténtalo de nuevo." };
  }
}

export async function refrescar() { return responder(undefined, async () => {}); }

export async function revisar() {
  return responder(undefined, async () => {
    const b = await base();
    await alimentarSimulacion(b, Date.now());
    await procesarAvisos(b);
    const n = await seg.darVuelta(b, Date.now(), await entregaPara(b)), de = (await leerConexiones(b.q)).real ? "" : " de prueba";
    return { hecho: n === 0 ? "No había nada que enviar" : n === 1 ? `Se envió 1 mensaje${de}` : `Se enviaron ${n} mensajes${de}` };
  });
}

export async function enviar(id: string) {
  return responder(undefined, async (u) => {
    if (!UUID.test(texto(id))) return { error: "Ese seguimiento ya no existe." };
    const b = await base(), real = (await leerConexiones(b.q)).real;
    const motivo = await seg.enviarCaso(b, u.correo, id, Date.now(), await entregaPara(b));
    if (motivo) return { error: motivo };
    if (!real) return { hecho: "Mensaje de prueba enviado" };
    const [m] = await b.q("select estado from mensajes where caso_id = $1 order by paso desc limit 1", [id]);
    return m?.estado === "enviado" ? { hecho: "Mensaje enviado" } : { error: "No se pudo enviar. Revisa la conexión." };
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
    const b = await base();
    // Quien prueba es del equipo: sin IA conectada, practica con las respuestas simuladas.
    const cerebro = cerebroPara(await leerConexiones(b.q)) ?? cerebroSimulado;
    return { chat: (await chat.hablar(b, { id: id ?? undefined, canal: "web", texto: texto(dicho).slice(0, 400) }, Date.now(), cerebro)) ?? undefined };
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
    const [que, id] = texto(tema).split(":"), deProducto = ["vende", "combina"].includes(que) && FICHA.productos.some((p) => p.id === id);
    if (!deProducto && !FICHA.informacion.some((d) => d.tema === texto(tema))) return { error: "Ese tema no existe." };
    if (que === "combina" && texto(dicho) && (texto(dicho) === id || !FICHA.productos.some((p) => p.id === texto(dicho)))) return { error: "Ese producto no existe." };
    await guardarInformado(b, u.correo, tema, texto(dicho));
    return { hecho: deProducto || texto(dicho).trim() ? "Guardado. El agente ya lo sabe." : "El agente volverá a preguntarte por esto." };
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
    if (SIEMPRE.includes(f.id)) return { error: "A quien dejó su carrito se le escribe siempre. Puedes cambiar cuándo y qué dice." };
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
    const b = await base();
    await seg.guardarConfig(b, u.correo, c);
    // Un texto nuevo de WhatsApp hay que mandarlo a aprobar. Mientras, se usa el de fábrica.
    if (c.planes) mandarPlantillas(b);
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

export async function conexion(id: string, si: boolean) {
  return responder("dueno", async (u) => {
    if (!esPuerta(id) || typeof si !== "boolean") return { error: "Esa conexión no existe." };
    const b = await base(), error = await encender(b, u.correo, id, si, probar, Date.now());
    if (!error && si && id === "whatsapp") mandarPlantillas(b);
    return error ? { error } : { hecho: si ? "Encendida" : "Apagada. Ya no actúa." };
  });
}
export async function comprobar(id: string) {
  return responder("dueno", async () => {
    if (!esPuerta(id)) return { error: "Esa conexión no existe." };
    const r = await probar(id);
    await anotarPrueba(await base(), id, r.ok, r.nota);
    return r.ok ? { hecho: "Funciona" } : { error: r.nota };
  });
}
export async function plantillas() {
  return responder("dueno", async () => {
    const r = await ponerPlantillas(await base(), Date.now()), n = Object.values(r.estados), van = n.filter((e) => e === "aprobada").length;
    return r.fallas.length ? { error: `No se pudieron mandar ${r.fallas.length} mensajes. ${r.fallas[0]}` } : { hecho: `${van} de ${n.length} mensajes aprobados por Meta.` };
  });
}
export async function traer() { return responder("dueno", async () => ({ hecho: (await traerTienda(await base(), 60)).nota })); }
export async function comparar() {
  return responder("dueno", async () => { const r = await compararYAnotar(await base()); return r.ok ? { hecho: "Todo calza con Shopify" } : { error: r.nota }; });
}
export async function hecha(id: string) {
  return responder(undefined, async (u) => {
    if (!UUID.test(texto(id))) return { error: "Eso ya no existe." };
    const b = await base(), [s] = await b.q("select tipo from solicitudes where id = $1", [id]);
    if (u.rol !== "dueno" && ["devolucion", "cancelacion"].includes(s?.tipo)) return { error: "Solo el dueño puede cerrar esto." };
    const error = await marcarHecha(b, u.correo, id, Date.now());
    return error ? { error } : { hecho: "Listo. Ya se le avisó al cliente." };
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

export async function instalar(x: { clave: string; correo: string; nombre: string; ficha: string }) {
  return primera.instalar(await base(), { clave: texto(x?.clave), correo: texto(x?.correo), nombre: texto(x?.nombre), ficha: texto(x?.ficha) });
}

export async function verInvitacion(token: string) { return acceso.verInvitacion(await base(), texto(token).slice(0, 100)); }

export async function aceptarInvitacion(token: string, clave: string): Promise<string | null> {
  const r = await acceso.aceptarInvitacion(await base(), texto(token).slice(0, 100), texto(clave));
  if ("error" in r) return r.error;
  await guardarToken(r.token);
  redirect("/");
}
