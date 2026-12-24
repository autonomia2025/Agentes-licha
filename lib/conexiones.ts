// Puertas hacia los servicios externos. Hoy todas son simuladas.
// Al recibir las cuentas del dueño se escribe la versión real de cada una; el resto no cambia.
export type Canal = "correo" | "whatsapp";
export interface Envio { clave: string; para: string; canal: Canal; texto: string; cuando: number; fallo?: boolean }

export interface Mensajeria {
  /** Devuelve false si esa clave ya se había enviado. */
  enviar(e: Envio): boolean;
}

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
