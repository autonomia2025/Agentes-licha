import { redirect } from "next/navigation";
import { Entrada } from "../../componentes/Entrada.tsx";
import { usuarioActual } from "../../servidor/sesion.ts";
import { ingresar } from "../acciones.ts";

export const dynamic = "force-dynamic";
export default async function Pagina() {
  if (await usuarioActual()) redirect("/");
  return <Entrada ingresar={ingresar} />;
}
