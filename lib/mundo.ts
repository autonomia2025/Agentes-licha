// El mundo del agente en memoria: para la demostración sin servidor y para las pruebas. En el servidor lo reemplaza la base de datos.
import type { Efecto, Mundo, Solicitud } from "./agente.ts";
import type { Saber } from "./negocio.ts";
import { aplicar, fichaPedido, pendienteDe, type Extras, type Tienda } from "./tienda.ts";
import type { Config } from "./tipos.ts";

export const MAX_FALLOS = 5;
export function mundoEnMemoria(t: Tienda, config: Config, saber: Saber[], ahora: number, fallos: Record<string, number>): Mundo {
  const ficha = (p: Tienda["pedidos"][number]) => fichaPedido(p, t.despachos, t.personas.find((x) => x.id === p.personaId)?.nombre ?? "", ahora);
  return {
    ahora, config, saber,
    async verificar(numero, correo) {
      if ((fallos[correo] ?? 0) >= MAX_FALLOS) return "bloqueado";
      const p = t.pedidos.find((x) => x.numero === numero && x.personaId && t.personas.some((y) => y.id === x.personaId && y.correo === correo));
      if (!p) { fallos[correo] = (fallos[correo] ?? 0) + 1; return null; }
      return ficha(p);
    },
    // Enlaces de muestra: en la tienda real los arma Shopify.
    enlacePago: async (c) => `https://tienda.ejemplo/pagar/${c.carrito.map((i) => `${i.id}:${i.n}`).join(",")}`,
    enlaceProducto: (id) => `https://tienda.ejemplo/productos/${id}`,
    pendiente: async (personaId) => pendienteDe(t.casos.filter((c) => c.personaId === personaId), (ref) => t.carritos.find((c) => c.id === ref), ahora),
    pedidos: async (personaId) => t.pedidos.filter((p) => p.personaId === personaId).sort((a, b) => b.creado - a.creado).map(ficha),
  };
}

/** Aplica lo que decidió el agente. Modifica la tienda y devuelve las solicitudes nuevas. */
export function aplicarEfectos(t: Tienda, efectos: Efecto[], conversacionId: string, ahora: number, x: Extras): Solicitud[] {
  const nuevas: Solicitud[] = [];
  for (const e of efectos) {
    if (e.tipo === "solicitud") nuevas.push({ ...e.solicitud, id: x.nuevoId(), conversacionId, creada: ahora, ...(e.solicitud.estado === "aprobada" && { quien: "Agente" }) });
    else aplicar(t, { id: x.nuevoId(), tema: e.tema, ocurrido: ahora, datos: e.datos }, x);
  }
  return nuevas;
}
