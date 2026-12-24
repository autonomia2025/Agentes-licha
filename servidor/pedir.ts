// Toda llamada a un servicio externo sale por aquí: con plazo, reintentos solo cuando no hay riesgo de repetir, y sin mostrar claves en los errores.
const REALES = { ia: "https://openrouter.ai/api/v1", kapso: "https://api.kapso.ai/meta/whatsapp/v24.0", correo: "https://api.resend.com", numeros: "https://api.kapso.ai/platform/v1/whatsapp/phone_numbers" };
/** Para las pruebas: servicios de mentira en este mismo computador. Cualquier otra dirección se ignora. */
const prueba = () => { const u = process.env.SERVICIOS_DE_PRUEBA; return u && /^http:\/\/127\.0\.0\.1:\d+$/.test(u) ? u : undefined; };
export const sitio = (s: keyof typeof REALES) => { const p = prueba(); return p ? `${p}/${s}` : REALES[s]; };
export const sitioTienda = () => { const p = prueba(); return p ? `${p}/shopify` : `https://${process.env.SHOPIFY_TIENDA}`; };

/** La dirección pública del panel o de la tienda, sin barra final. */
export const web = (n: "PANEL_URL" | "TIENDA_URL") => process.env[n]?.trim().replace(/\/+$/, "") || undefined;

export class ErrorServicio extends Error {
  estado: number; datos: unknown;
  constructor(mensaje: string, estado: number, datos?: unknown) { super(mensaje); this.estado = estado; this.datos = datos; }
}
const esperar = (ms: number) => new Promise((r) => setTimeout(r, prueba() ? Math.min(ms, 5) : ms));

export interface Pedir { cuerpo?: unknown; claves?: Record<string, string>; plazo?: number; /** Se puede repetir sin que ocurra dos veces. */ repetible?: boolean; metodo?: string }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function pedir(quien: string, url: string, x: Pedir = {}): Promise<any> {
  for (let intento = 1; ; intento++) {
    let r: Response, texto: string;
    try {
      r = await fetch(url, { method: x.metodo ?? (x.cuerpo === undefined ? "GET" : "POST"), headers: { "Content-Type": "application/json", ...x.claves }, body: x.cuerpo === undefined ? undefined : JSON.stringify(x.cuerpo), signal: AbortSignal.timeout(x.plazo ?? 15_000), redirect: "error" });
      texto = await r.text();
    } catch (e) {
      if (x.repetible && intento < 3) { await esperar(500 * intento); continue; }
      throw new ErrorServicio(`${quien} no respondió${e instanceof Error && e.name === "TimeoutError" ? " a tiempo" : ""}.`, 0);
    }
    let datos: unknown;
    try { datos = texto ? JSON.parse(texto) : {}; } catch { datos = undefined; }
    if (r.ok && datos !== undefined) return datos;
    // Con 429 el servicio rechazó el pedido sin hacerlo: siempre se puede repetir.
    if ((r.status === 429 || (x.repetible && r.status >= 500)) && intento < 4) { await esperar(Math.min(Number(r.headers.get("retry-after")) * 1000 || 700 * intento, 8000)); continue; }
    const d = datos as { error?: { message?: string } | string; message?: string } | undefined;
    const detalle = typeof d?.error === "string" ? d.error : d?.error?.message ?? d?.message ?? "";
    throw new ErrorServicio(`${quien} respondió ${r.status}${detalle ? `: ${String(detalle).slice(0, 200)}` : ""}.`, r.status, datos);
  }
}
export { esperar };
