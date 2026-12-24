export type Autonomia = "supervisado" | "controlado" | "avanzado";
export type Tono = "cercano" | "formal" | "experto";

export interface Config {
  activo: boolean;
  tono: Tono;
  autonomia: Autonomia;
  descuentoMax: number; // porcentaje
  margenMinimo: number; // porcentaje que debe quedar después del descuento
  maxMensajesSemana: number;
  grupoControl: number; // porcentaje de carritos que no se contactan, para poder medir
  habilidades: Record<Habilidad, boolean>;
}

export type Habilidad =
  | "asesorar" | "recuperar" | "pedidos" | "descuentos"
  | "devoluciones" | "avisos" | "recompra" | "mejoras";

export interface Producto {
  id: string;
  nombre: string;
  detalle: string;
  precio: number;
  costo: number | null; // null: no se sabe, y entonces no se rebaja
  stock: number | null; // null: la tienda no lo informa
  dibujo: "bolsa" | "v60" | "moka" | "prensa" | "molino" | "taza";
  imagen?: string;
  articulo?: "el" | "la";
  tipo?: string; // solo se ofrece como alternativa algo del mismo tipo
  reconoce?: string; // otras formas de nombrarlo
  ambiguo?: boolean; // su identificador también sirve para otras cosas
  color: string;
  excluidoDescuento?: boolean;
  dura?: number; // días que alcanza, si se acaba
  shopify?: string; // número del producto en Shopify
  variante?: string; // número de su única variante: con ella se arma el enlace para pagar
  antes?: { pregunta: string; opciones: { nombre: string; reconoce: string; detalle: string }[] }; // lo que hay que saber antes de venderlo
}

export type Accion =
  | "buscar_producto" | "consultar_stock" | "agregar_carrito" | "crear_descuento"
  | "consultar_pedido" | "cambiar_direccion" | "cancelar_pedido"
  | "crear_devolucion" | "reembolsar" | "mensaje_comercial" | "mensaje_servicio" | "derivar_humano";

export type Resultado = "permitir" | "aprobar" | "rechazar";

export interface Decision {
  resultado: Resultado;
  motivo: string;
}

export interface Contexto {
  identidadVerificada?: boolean;
  confirmadoPorCliente?: boolean;
  pedidoDespachado?: boolean;
  dentroDePlazo?: boolean;
  descuentoPedido?: number;
  producto?: Producto;
  consentimiento?: boolean;
  reclamoAbierto?: boolean;
  mensajesEstaSemana?: number;
  hora?: number;
  yaCompro?: boolean;
  enGrupoControl?: boolean;
}
