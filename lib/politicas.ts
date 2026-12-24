// El modelo de lenguaje propone; estas reglas deciden.
// Nada que toque dinero, pedidos o mensajes sale sin pasar por aquí.
import type { Accion, Config, Contexto, Decision, Habilidad, Producto } from "./tipos.ts";

const si = (motivo: string): Decision => ({ resultado: "permitir", motivo });
const no = (motivo: string): Decision => ({ resultado: "rechazar", motivo });
const preguntar = (motivo: string): Decision => ({ resultado: "aprobar", motivo });

const HABILIDAD: Partial<Record<Accion, Habilidad>> = {
  buscar_producto: "asesorar",
  consultar_stock: "asesorar",
  agregar_carrito: "asesorar",
  crear_descuento: "descuentos",
  consultar_pedido: "pedidos",
  cambiar_direccion: "pedidos",
  cancelar_pedido: "pedidos",
  crear_devolucion: "devoluciones",
  reembolsar: "devoluciones",
  mensaje_comercial: "recuperar",
  mensaje_servicio: "avisos",
};

const SOLO_LECTURA: Accion[] = ["buscar_producto", "consultar_stock", "consultar_pedido"];

export function margenTras(p: Producto, descuento: number): number {
  const precio = p.precio * (1 - descuento / 100);
  if (precio <= 0 || p.costo === null) return -100;
  return ((precio - p.costo) / precio) * 100;
}

/** Mayor descuento entero que respeta el tope, el margen mínimo y las exclusiones. */
export function descuentoPosible(p: Producto, c: Config): number {
  if (!c.habilidades.descuentos || p.excluidoDescuento || p.costo === null) return 0;
  for (let d = Math.floor(c.descuentoMax); d > 0; d--) {
    if (margenTras(p, d) >= c.margenMinimo) return d;
  }
  return 0;
}

export function decidir(accion: Accion, x: Contexto, c: Config): Decision {
  if (accion === "derivar_humano") return si("Pasar a una persona siempre está permitido.");
  if (!c.activo) return no("El agente está en pausa.");

  const habilidad = HABILIDAD[accion];
  if (habilidad && !c.habilidades[habilidad]) return no("Esta habilidad está apagada.");

  const base = evaluar(accion, x, c);
  if (base.resultado === "permitir" && c.autonomia === "supervisado" && !SOLO_LECTURA.includes(accion)) {
    return preguntar("En modo supervisado, el agente propone y tú confirmas.");
  }
  return base;
}

function evaluar(accion: Accion, x: Contexto, c: Config): Decision {
  switch (accion) {
    case "buscar_producto":
    case "consultar_stock":
      return si("Consulta de solo lectura.");

    case "agregar_carrito":
      return x.confirmadoPorCliente
        ? si("El comprador lo pidió.")
        : no("Falta que el comprador lo confirme.");

    case "crear_descuento": {
      if (!x.producto) return no("Falta saber a qué producto se aplica.");
      const pedido = x.descuentoPedido ?? 0;
      if (pedido <= 0) return no("El descuento debe ser mayor que cero.");
      if (x.producto.excluidoDescuento) return no("Este producto no admite descuentos.");
      if (x.producto.costo === null) return no("Falta el costo de este producto: sin eso no se rebaja.");
      if (pedido > c.descuentoMax) return no(`Supera el tope de ${c.descuentoMax}%.`);
      const queda = margenTras(x.producto, pedido);
      if (queda < c.margenMinimo) {
        return no(`Dejaría un margen de ${Math.round(queda)}%, bajo el mínimo de ${c.margenMinimo}%.`);
      }
      return si(`Queda un margen de ${Math.round(queda)}%.`);
    }

    case "consultar_pedido":
      return x.identidadVerificada
        ? si("Identidad verificada.")
        : no("Primero hay que verificar la identidad.");

    // El proveedor recibe el pedido a las pocas horas: tocarlo exige avisarle, y cancelarlo devuelve dinero.
    case "cambiar_direccion":
    case "cancelar_pedido":
      if (!x.identidadVerificada) return no("Primero hay que verificar la identidad.");
      if (x.pedidoDespachado) return no("El pedido ya salió de bodega.");
      if (!x.confirmadoPorCliente) return no("Falta la confirmación del comprador.");
      return c.autonomia === "avanzado" ? si("Pedido elegible y confirmado.") : preguntar("Hay que avisarle al proveedor: lo confirma una persona.");

    case "crear_devolucion":
      if (!x.identidadVerificada) return no("Primero hay que verificar la identidad.");
      if (!x.confirmadoPorCliente) return no("Falta la confirmación del comprador.");
      if (x.dentroDePlazo === undefined) return preguntar("El plazo de devolución no está definido: decide una persona.");
      return x.dentroDePlazo
        ? si("Está dentro del plazo.")
        : preguntar("Está fuera de plazo: decide una persona.");

    case "reembolsar":
      if (!x.identidadVerificada) return no("Primero hay que verificar la identidad.");
      if (c.autonomia === "avanzado" && x.dentroDePlazo) return si("Reembolso dentro de política.");
      return preguntar("Devolver dinero requiere tu aprobación.");

    case "mensaje_comercial":
      // A quien dejó su carrito botado se le escribe por esa compra aunque no aceptara publicidad, siempre con cómo darse de baja.
      if (!x.consentimiento && !x.dejoSuCompra) return no("No autorizó mensajes comerciales.");
      if (x.yaCompro) return no("Ya compró: se detiene el seguimiento.");
      if (x.reclamoAbierto) return no("Tiene un problema abierto: primero se resuelve, después se vende.");
      if (x.enGrupoControl) return no("Está en el grupo de comparación.");
      if (!x.siempre && (x.mensajesEstaSemana ?? 0) >= c.maxMensajesSemana) return no("Llegó al máximo de mensajes por semana.");
      if (x.hora !== undefined && (x.hora < 9 || x.hora >= 21)) return no("Fuera de horario: se reprograma para mañana.");
      return si("Con permiso, en horario y sin problemas abiertos.");

    case "mensaje_servicio":
      return si("Es información sobre su propio pedido.");

    case "derivar_humano":
      return si("Pasar a una persona siempre está permitido.");
  }
}
