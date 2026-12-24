// La llama una tarea programada cada 5 minutos (vercel.json). Sin el secreto correcto no hace nada.
import { createHash, timingSafeEqual } from "node:crypto";
import { base } from "../../../../servidor/base.ts";
import { darVuelta } from "../../../../servidor/seguimientos.ts";

export const dynamic = "force-dynamic";
const h = (t: string) => createHash("sha256").update(t).digest();

export async function GET(r: Request) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || !timingSafeEqual(h(r.headers.get("authorization") ?? ""), h(`Bearer ${secreto}`))) return new Response("No autorizado", { status: 401 });
  return Response.json({ enviados: await darVuelta(await base(), Date.now()) });
}
