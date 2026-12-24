// El botón "Seguir mi envío" de los mensajes. Solo lleva al seguimiento de ese despacho, con un enlace firmado.
import { base } from "../../../servidor/base.ts";
import { destinoEnvio } from "../../../servidor/baja.ts";
import { web } from "../../../servidor/pedir.ts";

export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ clave: string }> }) {
  const url = (await destinoEnvio(await base(), (await params).clave)) ?? web("TIENDA_URL");
  return url ? new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } }) : new Response("Todavía no hay seguimiento para este envío.", { status: 404 });
}
