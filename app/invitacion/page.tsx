import { CrearClave } from "../../componentes/Entrada.tsx";
import { marca } from "../../servidor/marca.ts";
import { aceptarInvitacion, verInvitacion } from "../acciones.ts";

export const dynamic = "force-dynamic";
export default async function Pagina() { return <CrearClave marca={await marca()} ver={verInvitacion} aceptar={aceptarInvitacion} />; }
