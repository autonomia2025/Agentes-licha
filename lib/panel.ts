// Lo que el servidor le entrega al panel, y lo que el panel puede pedirle. Sin servidor, el panel es una demostración.
import type { Envio } from "./conexiones.ts";
import type { Caso, FlujoId } from "./seguimientos.ts";
import type { Vista } from "./tienda.ts";
import type { Config } from "./tipos.ts";

export interface Miembro { id: string; correo: string; nombre: string; rol: "dueno" | "equipo"; activo: boolean }
export interface DatosPanel {
  yo: Omit<Miembro, "activo">; equipo: Miembro[];
  config: Config; apagados: FlujoId[]; casos: Caso[]; tienda: Vista; envios: Envio[]; reloj: number;
}
export interface Respuesta { datos?: DatosPanel; error?: string; hecho?: string; enlace?: string }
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
  salir(): Promise<Respuesta>;
}
