// Lo que el servidor le entrega al panel, y lo que el panel puede pedirle. Sin servidor, el panel es una demostración.
import type { Conversacion, Solicitud } from "./agente.ts";
import type { Conexiones, Envio, Puerta, Salida } from "./conexiones.ts";
import type { Saber } from "./negocio.ts";
import type { Caso, FlujoId } from "./seguimientos.ts";
import type { Vista } from "./tienda.ts";
import type { Config } from "./tipos.ts";

export interface Miembro { id: string; correo: string; nombre: string; rol: "dueno" | "equipo"; activo: boolean }
export interface DatosPanel {
  yo: Omit<Miembro, "activo">; equipo: Miembro[];
  config: Config; apagados: FlujoId[]; casos: Caso[]; tienda: Vista; envios: Envio[]; reloj: number;
  chats: Conversacion[]; solicitudes: Solicitud[]; saber: Saber[]; informado: Record<string, string>; resueltas: string[];
  conexiones: Conexiones; salida?: Salida;
}
export interface Respuesta { datos?: DatosPanel; error?: string; hecho?: string; enlace?: string; chat?: string }
export type Marcas = Partial<Record<"compro" | "respondio" | "pausado" | "reclamo" | "baja", boolean>>;
export interface AccionesPanel {
  refrescar(): Promise<Respuesta>;
  revisar(): Promise<Respuesta>;
  enviar(id: string): Promise<Respuesta>;
  marcar(id: string, marca: keyof Marcas, valor: boolean): Promise<Respuesta>;
  flujo(id: FlujoId): Promise<Respuesta>;
  config(cambio: Partial<Config>): Promise<Respuesta>;
  invitar(correo: string, nombre: string, rol: "dueno" | "equipo"): Promise<Respuesta>;
  acceso(id: string, activo: boolean): Promise<Respuesta>;
  tomar(pedido: string, tipo: string): Promise<Respuesta>;
  hablar(id: string | null, texto: string): Promise<Respuesta>;
  responderChat(id: string, texto: string): Promise<Respuesta>;
  estadoChat(id: string, estado: Conversacion["estado"]): Promise<Respuesta>;
  resolver(id: string, acepta: boolean, texto: string, ensenar: boolean): Promise<Respuesta>;
  quitar(id: string, i: number): Promise<Respuesta>;
  olvidar(id: string): Promise<Respuesta>;
  informar(tema: string, respuesta: string): Promise<Respuesta>;
  resolverMejora(id: string, si: boolean): Promise<Respuesta>;
  conexion(id: Puerta, si: boolean): Promise<Respuesta>;
  comprobar(id: Puerta): Promise<Respuesta>;
  hecha(id: string): Promise<Respuesta>;
  plantillas(): Promise<Respuesta>;
  traer(): Promise<Respuesta>;
  comparar(): Promise<Respuesta>;
  salir(): Promise<Respuesta>;
}

export interface Suceso { cuando: number; texto: string; tipo: "aviso" | "cuidado" | "freno" | "venta" }
/** Lo último que hizo el agente, contado en una línea. Sale de lo que de verdad ocurrió. */
export function ultimoQueHizo(chats: Conversacion[], envios: Envio[]): Suceso[] {
  const de = chats.flatMap((c) => c.mensajes.filter((m) => m.de === "agente" && m.pasos?.length).map((m): Suceso => {
    const p = m.pasos!.at(-1)!, freno = m.pasos!.find((x) => x.freno);
    const x = freno ?? p;
    return { cuando: m.cuando, texto: `${c.nombre}: ${x.texto.replace("Regla: ", "").replace(/^\S/, (l) => l.toLowerCase())}`, tipo: freno ? "freno" : /^(Eligió|Agregó|Aplicó)/.test(p.texto) ? "venta" : "cuidado" };
  }));
  return [...de, ...envios.filter((e) => !e.fallo).map((e): Suceso => ({ cuando: e.cuando, texto: `Le escribió a ${e.para}: “${e.texto.replace(/^[^.!]*[.!]\s*/, "").slice(0, 90)}”`, tipo: "aviso" }))]
    .sort((a, b) => b.cuando - a.cuando).slice(0, 6);
}
