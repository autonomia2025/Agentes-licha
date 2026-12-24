// Puertas hacia los servicios externos: cuáles hay, qué necesita cada una y si está encendida.
// Tener la clave no basta. Cada puerta la enciende el dueño en el panel; mientras tanto el sistema solo mira.
export type Canal = "correo" | "whatsapp";
export interface Envio { clave: string; para: string; canal: Canal; texto: string; cuando: number; fallo?: boolean }

export interface Mensajeria {
  /** Devuelve false si esa clave ya se había enviado. */
  enviar(e: Envio): boolean;
}

/** Junta lo que hay que enviar, sin enviarlo. La entrega de verdad está en servidor/canales.ts. */
export function mensajeriaSimulada(previos: Envio[] = []): Mensajeria & { enviados: Envio[] } {
  const enviados = [...previos];
  const claves = new Set(previos.map((e) => e.clave));
  return {
    enviados,
    enviar(e) {
      if (claves.has(e.clave)) return false;
      claves.add(e.clave);
      enviados.push(e);
      return true;
    },
  };
}

export const PUERTAS = [
  { id: "shopify", nombre: "Shopify", detalle: "Lee productos, carritos, pedidos y clientes. No cambia nada.", claves: ["SHOPIFY_TIENDA", "SHOPIFY_CLIENT_ID", "SHOPIFY_CLIENT_SECRET"], fija: true },
  { id: "cambios", nombre: "Cambios en Shopify", detalle: "Cancela los pedidos que tú apruebas y crea los códigos de descuento.", claves: ["SHOPIFY_TIENDA", "SHOPIFY_CLIENT_ID", "SHOPIFY_CLIENT_SECRET"] },
  { id: "ia", nombre: "Inteligencia artificial", detalle: "Lee y responde las conversaciones.", claves: ["OPENROUTER_API_KEY", "IA_MODELO"] },
  { id: "chat", nombre: "Chat en la tienda", detalle: "Atiende a quienes visitan la página.", claves: ["PANEL_URL", "TIENDA_URL"], antes: "ia" },
  { id: "correo", nombre: "Correo", detalle: "Seguimientos y respuestas.", claves: ["CORREO_API_KEY", "CORREO_DESDE", "CORREO_WEBHOOK_SECRET", "PANEL_URL"] },
  { id: "whatsapp", nombre: "WhatsApp", detalle: "Seguimientos y respuestas.", claves: ["KAPSO_API_KEY", "KAPSO_PHONE_NUMBER_ID", "KAPSO_WEBHOOK_SECRET"] },
] as const satisfies readonly { id: string; nombre: string; detalle: string; claves: readonly string[]; fija?: boolean; antes?: string }[];
export type Puerta = (typeof PUERTAS)[number]["id"];
export const esPuerta = (x: unknown): x is Puerta => PUERTAS.some((p) => p.id === x);

export interface EstadoPuerta { id: Puerta; faltan: string[]; encendida: boolean; ok?: boolean; nota?: string; cuando?: number }
export interface Conexiones {
  /** Hay una tienda real conectada. Si no, todo es una simulación. */
  real: boolean;
  problema?: string;
  puertas: EstadoPuerta[];
  /** Lo último que se trajo de Shopify y el resultado de compararlo. */
  traido?: Prueba; comparado?: Prueba;
  /** En qué va cada mensaje de WhatsApp que tiene que aprobar Meta. */
  plantillas?: Record<string, "aprobada" | "revision" | "rechazada">;
}
export interface Prueba { ok: boolean; nota: string; cuando: number }
export const SIN_CONEXIONES: Conexiones = { real: false, puertas: PUERTAS.map((p) => ({ id: p.id, faltan: [...p.claves], encendida: false })) };
/** Desde cuándo sale por cada canal. Lo anterior a esa hora no se envía: encender no dispara lo atrasado. */
export type Salida = Partial<Record<Canal, number>> & { /** Mensajes de WhatsApp que Meta ya aprobó. */ aprobadas?: string[] };
