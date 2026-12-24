// Lo que pasa cuando una persona aprueba, rechaza o responde algo que el agente consultó.
import type { Conversacion, Efecto, Ficha, Solicitud } from "./agente.ts";
import { hay, pesos, producto } from "./datos.ts";
import { avisarCarrito, poner, precioCon } from "./herramientas.ts";
import { decidir } from "./politicas.ts";
import type { Config } from "./tipos.ts";

export interface Resuelto { conv: Conversacion; solicitud: Solicitud; efectos: Efecto[] }

/** Devuelve un texto si ya no se puede hacer: las cosas cambian mientras se espera una aprobación. */
export function resolver(previa: Conversacion, s: Solicitud, acepta: boolean, texto: string, quien: string, config: Config, ahora: number, pedido?: Ficha): Resuelto | string {
  if (s.estado !== "espera") return "Eso ya estaba resuelto.";
  const conv = structuredClone(previa), efectos: Efecto[] = [];
  const decir = (t: string) => { conv.mensajes.push({ de: "persona", texto: t, cuando: ahora }); conv.actualizada = ahora; };
  const p = s.productoId ? producto(s.productoId) : undefined;
  if (s.tipo === "duda") {
    if (!acepta || !texto.trim()) return "Escribe la respuesta.";
    decir(texto.trim());
  } else if (!acepta) {
    decir(texto.trim() || {
      descuento: `Lo revisamos y esta vez no podemos hacer un descuento en ${p?.nombre}. Si quieres, te ayudamos a buscar otra opción.`,
      carrito: `Por ahora no podemos agregar ${p?.nombre} desde aquí.`,
      devolucion: `Revisamos tu solicitud por el pedido ${s.pedido} y no podemos aprobarla. Si quieres, cuéntanos más y lo vemos de nuevo.`,
      cancelacion: `No alcanzamos a cancelar el pedido ${s.pedido}. Si quieres, cuéntanos y buscamos otra solución.`,
      direccion: `No alcanzamos a cambiar la dirección del pedido ${s.pedido}. Escríbenos y buscamos otra solución.`,
    }[s.tipo]);
  } else if (s.tipo === "descuento") {
    // Los límites pudieron cambiar desde que se pidió.
    const d = decidir("crear_descuento", { producto: p, descuentoPedido: s.monto }, { ...config, activo: true, autonomia: "controlado" });
    if (d.resultado !== "permitir") return `Ya no se puede: ${d.motivo}`;
    conv.descuentos[p!.id] = s.monto!;
    conv.hechos.push(`${s.monto}% de descuento en ${p!.nombre}: queda en ${pesos(precioCon(p!, s.monto))}.`);
    if (conv.carrito.some((i) => i.id === p!.id)) efectos.push(avisarCarrito(conv, ahora));
    decir(`Buenas noticias: te dejamos ${p!.nombre} con ${s.monto}% de descuento, a ${pesos(precioCon(p!, s.monto))}.`);
  } else if (s.tipo === "carrito") {
    if (!hay(p!)) return "Ya no queda stock de ese producto.";
    poner(conv, p!.id, s.opcion);
    efectos.push(avisarCarrito(conv, ahora));
    decir(`Listo, ${p!.nombre} ya está en tu carrito.`);
  } else {
    if (!pedido) return "Ese pedido ya no existe.";
    if (s.tipo !== "devolucion" && pedido.despachado) return "El proveedor ya lo despachó: no alcanza a cambiarse. Escríbele para buscar otra solución.";
    if (pedido.etapa === "cancelado") return "Ese pedido ya está cancelado.";
    decir({
      devolucion: `Aprobamos tu solicitud por el pedido ${s.pedido}. Te contamos por aquí los pasos que siguen.`,
      cancelacion: `Aprobamos la cancelación del pedido ${s.pedido}. Te avisamos por aquí cuando esté lista.`,
      direccion: `Aprobamos el cambio de dirección del pedido ${s.pedido}. Te avisamos por aquí cuando esté listo.`,
    }[s.tipo]);
  }
  return { conv, efectos, solicitud: { ...s, estado: acepta ? "aprobada" : "rechazada", quien } };
}
