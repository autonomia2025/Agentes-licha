// Arma el enlace que deja el carrito listo en la tienda, con su descuento si el agente dio uno.
import { createHash } from "node:crypto";
import type { Conversacion } from "../lib/agente.ts";
import { producto, PRODUCTOS } from "../lib/datos.ts";
import { reglasDe, abierta, leerConexiones } from "./puertas.ts";
import { web } from "./pedir.ts";
import type { Base } from "./base.ts";
import { crearDescuento } from "./shopify.ts";
import { leerAjustes } from "./seguimientos.ts";
import { decidir } from "../lib/politicas.ts";

export async function enlacePago(b: Base, c: Conversacion, ahora: number): Promise<string | null> {
  const x = await leerConexiones(b.q), tienda = web("TIENDA_URL");
  if (!x.real || !tienda) return null;
  const lineas = c.carrito.map((i) => ({ p: PRODUCTOS.find((q) => q.id === i.id), n: i.n }));
  const sin = lineas.find((l) => !l.p?.variante);
  if (sin) return sin.p ? `${tienda}/products/${sin.p.id}` : null; // hay que elegir algo en la página
  const codigos: string[] = [], config = reglasDe((await leerAjustes(b.q)).config, x);
  for (const [id, porcentaje] of Object.entries(c.descuentos)) {
    const p = producto(id);
    if (!lineas.some((l) => l.p?.id === id)) continue;
    // Si lo prometido no se puede aplicar, mejor sin enlace que con otro precio.
    if (!p.shopify || !abierta(x, "cambios")) return null;
    // Precio y costo pudieron cambiar desde que se ofreció. Lo aprobado por una persona no se vuelve a preguntar.
    if (decidir("crear_descuento", { producto: p, descuentoPedido: porcentaje }, { ...config, autonomia: "controlado" }).resultado !== "permitir") return null;
    const codigo = `CHAT-${createHash("sha256").update(`${c.id}:${id}:${porcentaje}:${Math.floor(ahora / 86_400_000)}`).digest("hex").slice(0, 8).toUpperCase()}`;
    await crearDescuento(b, { codigo, producto: p.shopify, porcentaje, ahora });
    codigos.push(codigo);
  }
  return `${tienda}/cart/${lineas.map((l) => `${l.p!.variante}:${l.n}`).join(",")}${codigos.length ? `?discount=${codigos.join(",")}` : ""}`;
}
