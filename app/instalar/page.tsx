import { redirect } from "next/navigation";
import { Instalar } from "../../componentes/Entrada.tsx";
import { base } from "../../servidor/base.ts";
import { instalada } from "../../servidor/instalar.ts";
import { marca } from "../../servidor/marca.ts";
import { instalar } from "../acciones.ts";

export const dynamic = "force-dynamic";
export default async function Pagina() {
  if (await instalada(await base())) redirect("/ingresar");
  return <Instalar marca={await marca()} instalar={instalar} />;
}
