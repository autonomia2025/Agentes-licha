// Hace en Shopify lo que una persona aprobó. Cada gestión se intenta una sola vez: si se corta a la mitad, la revisa una persona.
import type { Base, Consulta } from "./base.ts";
import { contarHecho } from "./conversaciones.ts";
import { abierta, leerConexiones } from "./puertas.ts";
import { cancelarPedido } from "./shopify.ts";

const HECHO: Record<string, (n: string) => string> = {
  cancelacion: (n) => `Listo: el pedido ${n} quedó cancelado. El dinero vuelve al mismo medio de pago; cuánto demora depende de tu banco.`,
  direccion: (n) => `Listo: la dirección del pedido ${n} quedó corregida.`,
  devolucion: (n) => `Listo: tu solicitud por el pedido ${n} quedó gestionada.`,
};
const datos = (q: Consulta, id: string) => q(`select s.*, p.externo from solicitudes s join conversaciones c on c.id = s.conversacion_id left join pedidos p on p.numero = s.pedido and p.persona_id = c.verificado where s.id = $1`, [id]);

export async function hacerGestion(b: Base, id: string, ahora: number): Promise<void> {
  const [s] = await datos(b.q, id);
  if (s?.gestion !== "pendiente") return;
  const aMano = (nota: string) => b.q("update solicitudes set gestion = 'a_mano', nota = $2 where id = $1", [id, nota.slice(0, 300)]);
  // Una dirección escrita a mano y una devolución necesitan criterio: se hacen en Shopify.
  if (s.tipo === "direccion") return void await aMano("Corrige la dirección en Shopify y avísale al proveedor.");
  if (s.tipo === "devolucion") return void await aMano("Coordina el retiro o el cambio y, si corresponde, devuelve el dinero en Shopify.");
  if (!s.externo) return void await aMano("No se encontró el pedido. Cancélalo en Shopify.");
  if (!abierta(await leerConexiones(b.q), "cambios")) return void await aMano("Cancélalo en Shopify: los cambios automáticos están apagados.");
  if (!(await b.q("update solicitudes set gestion = 'haciendo' where id = $1 and gestion = 'pendiente' returning 1", [id])).length) return;
  try {
    const r = await cancelarPedido(b, s.externo, `Lo pidió el cliente. Lo aprobó ${s.quien}.`);
    if (!r.hecho) return void await aMano(r.nota);
    await terminar(b, id, String(s.quien), r.nota, ahora);
  } catch (e) {
    await aMano(`No se sabe si alcanzó a cancelarse. Revísalo en Shopify. ${e instanceof Error ? e.message : ""}`);
  }
}

async function terminar(b: Base, id: string, quien: string, nota: string, ahora: number): Promise<boolean> {
  const [s] = await b.q("update solicitudes set gestion = 'hecha', nota = $2 where id = $1 and gestion in ('haciendo', 'a_mano') returning conversacion_id, tipo, pedido", [id, nota]);
  if (!s) return false;
  await b.q("insert into registro (quien, accion, detalle, persona_id) select $1, 'Terminó una gestión', $2, persona_id from conversaciones where id = $3", [quien, `Pedido ${s.pedido}: ${nota}`, s.conversacion_id]);
  await contarHecho(b, quien, s.conversacion_id, HECHO[s.tipo](s.pedido), ahora);
  return true;
}
/** Una persona ya lo hizo en Shopify. */
export const marcarHecha = async (b: Base, quien: string, id: string, ahora: number): Promise<string | null> =>
  (await terminar(b, id, quien, "Lo hizo una persona en Shopify.", ahora)) ? null : "Eso ya estaba terminado.";
