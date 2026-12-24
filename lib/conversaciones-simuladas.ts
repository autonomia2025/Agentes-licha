// Conversaciones de muestra. Los clientes son inventados, pero las respuestas las da el agente de verdad.
import type { CanalChat } from "./agente.ts";
import { FICHA } from "./datos.ts";
import { etapaReal, simular, TAMANO } from "./tienda-simulada.ts";

export interface Guion { canal: CanalChat; correo?: string; hace: number; dice: string[]; /** Contesta el mensaje que le llegó por su carrito. */ carrito?: true }

export function guiones(ahora: number, base = ahora): Guion[] {
  const usados = new Set<string>();
  const pedido = (etapa: string, mirar: (h: ReturnType<typeof simular>[number]["hitos"]) => boolean = () => true) => {
    const x = simular(TAMANO, base).find((y) => !usados.has(y.id) && y.hitos.pedido && etapaReal(y.hitos, ahora) === etapa && mirar(y.hitos));
    const datos = x?.eventos.findLast((e) => e.tema.startsWith("orders/") && e.ocurrido <= ahora)?.datos;
    if (!x || !datos) return null;
    usados.add(x.id);
    return { n: String(datos.name).replace("#", ""), correo: String(datos.email) };
  };
  const viaje = pedido("viaje"), aduana = pedido("aduana"), entregado = pedido("entregado"), preparando = pedido("preparando"), otro = pedido("viaje");
  const m = FICHA.muestras;
  const todos: (Guion | null)[] = [
    { canal: "whatsapp", carrito: true, hace: 4, dice: ["hola! sii, es que lo encontré un poco caro", "ya, mándame el link porfa"] },
    { canal: "web", hace: 9, dice: [m.duda] },
    entregado && { canal: "correo", hace: 24, dice: ["Me llegó quebrado, qué lata", `pedido ${entregado.n}, compré con ${entregado.correo}`, "Quiero la devolución", "Sí, confirmo"] },
    { canal: "web", hace: 41, dice: [...m.compra, "así está bien", "soy Paula, paula@ejemplo.cl", "Sí, acepto"] },
    viaje && { canal: "whatsapp", correo: viaje.correo, hace: 58, dice: ["hola! sabes dónde va mi pedido?", "ya, gracias!!"] },
    preparando && { canal: "web", hace: 75, dice: ["quiero cancelar mi pedido", `${preparando.n}, ${preparando.correo}`, "Sí, confirmo"] },
    aduana && { canal: "correo", hace: 110, dice: [`Llevo semanas esperando el pedido ${aduana.n}. Compré con ${aduana.correo}`] },
    otro && { canal: "web", hace: 150, dice: [m.rebaja, `y dime dónde está el pedido ${otro.n}`, "otro@ejemplo.cl"] },
    { canal: "web", hace: 190, dice: ["¿cuánto se demora el envío?", "gracias"] },
  ];
  return todos.filter((g) => !!g).reverse();
}
