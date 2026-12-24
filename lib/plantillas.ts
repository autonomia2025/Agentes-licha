// WhatsApp solo deja escribir primero con textos aprobados por Meta. Salen de los mismos seguimientos:
// así lo que se aprueba y lo que se envía nunca se separan.
import { CONFIG_INICIAL } from "./datos.ts";
import { FLUJOS, type Caso, type Flujo } from "./seguimientos.ts";

export interface Plantilla { nombre: string; categoria: "MARKETING" | "UTILITY"; texto: string; ejemplo: string[]; boton?: string }
const caso = (f: Flujo): Caso => ({ id: "", persona: "{{1}}", flujo: f.id, productoId: "{{2}}", inicio: 0, enviados: [], permiso: true });
/** Va donde iría el nombre cuando no se conoce. */
const SIN = { confirmacion: "de verdad" } as Record<string, string>;

export const PLANTILLAS: (Plantilla & { flujo: string; paso: number })[] = FLUJOS.flatMap((f) => f.pasos.flatMap((p, paso) => {
  const base = { flujo: f.id, paso, categoria: f.tipo === "venta" ? "MARKETING" as const : "UTILITY" as const, ...(f.id === "checkout" && { boton: "Terminar mi compra" }) };
  const texto = p.texto(caso(f), CONFIG_INICIAL), nombre = `seguimiento_${f.id}_${paso + 1}`;
  const lista = [{ ...base, nombre, texto, ejemplo: texto.includes("{{2}}") ? ["Camila", "Café de grano"] : ["Camila"] }];
  // El segundo mensaje de un carrito tiene otra versión, con descuento.
  if (/alguna duda sobre/.test(texto)) lista.push({ ...base, nombre: `${nombre}_descuento`, texto: "Hola, {{1}}. Si te sirve, puedo dejarte {{2}} con {{3}} de descuento: queda en {{4}}. Respóndeme y te lo dejo listo.", ejemplo: ["Camila", "Café de grano", "10%", "$8.990"] });
  return lista;
}));

/** Encuentra la plantilla que corresponde a un mensaje ya escrito y saca sus datos. */
export function comoPlantilla(flujo: string, paso: number, texto: string): { plantilla: Plantilla; datos: string[] } | null {
  const conNombre = texto.replace(/^Hola\. /, "Hola, qué tal. ").replace(/^¡Gracias! /, `¡Gracias, ${SIN.confirmacion}! `);
  for (const p of PLANTILLAS) {
    if (p.flujo !== flujo || p.paso !== paso) continue;
    const orden: number[] = [];
    const regla = p.texto.replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\{(\d)\}\}/g, (_, n) => { orden.push(Number(n)); return "(.+?)"; });
    const m = new RegExp(`^${regla}$`, "s").exec(conNombre);
    if (m) return { plantilla: p, datos: orden.map((n, i) => [n, m[i + 1]] as const).sort((a, b) => a[0] - b[0]).map(([, v]) => v) };
  }
  return null;
}
