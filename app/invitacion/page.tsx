import { CrearClave } from "../../componentes/Entrada.tsx";
import { aceptarInvitacion, verInvitacion } from "../acciones.ts";
export default function Pagina() { return <CrearClave ver={verInvitacion} aceptar={aceptarInvitacion} />; }
