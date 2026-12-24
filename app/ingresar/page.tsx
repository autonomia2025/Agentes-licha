import { redirect } from "next/navigation";
import { Entrada } from "../../componentes/Entrada.tsx";
import { base } from "../../servidor/base.ts";
import { instalada } from "../../servidor/instalar.ts";
import { marca } from "../../servidor/marca.ts";
import { usuarioActual } from "../../servidor/sesion.ts";
import { ingresar } from "../acciones.ts";

export const dynamic = "force-dynamic";
export default async function Pagina() {
  if (await usuarioActual()) redirect("/");
  if (!(await instalada(await base()))) redirect("/instalar");
  return <Entrada marca={await marca()} ingresar={ingresar} />;
}
