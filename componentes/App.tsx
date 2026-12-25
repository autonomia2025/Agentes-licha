"use client";
import { Home, Lightbulb, MessageCircle, Package, Send, Sparkles, Store, Users } from "lucide-react";
import { FICHA, TIENDA } from "../lib/datos.ts";
import { estiloDe, type Ficha } from "../lib/ficha.ts";
import { Conversaciones } from "./Conversaciones.tsx";
import { Proveedor, useEstado, type Servidor, type Vista } from "./estado.tsx";
import { Inicio } from "./Inicio.tsx";
import { Acciones } from "./Acciones.tsx";
import { Agente, Mejoras } from "./Paneles.tsx";
import { Clientes, Pedidos } from "./Recorridos.tsx";
import { Guia, useBrillo } from "./movimiento.tsx";
import { Interruptor } from "./piezas.tsx";
import { Tienda } from "./Tienda.tsx";

const MENU: [Vista, string, typeof Home][] = [
  ["inicio", "Inicio", Home], ["conversaciones", "Conversaciones", MessageCircle], ["acciones", "Acciones", Send],
  ["pedidos", "Pedidos", Package], ["clientes", "Clientes", Users], ["mejoras", "Mejoras", Lightbulb], ["agente", "Agente", Sparkles],
];
const PANTALLA = { inicio: Inicio, conversaciones: Conversaciones, acciones: Acciones, pedidos: Pedidos, clientes: Clientes, mejoras: Mejoras, agente: Agente };

function Marco() {
  useBrillo();
  const { vista, ir, esperan, config, cambiar, avisar, servidor, vistaTienda, conexiones } = useEstado();
  const salen = conexiones.puertas.some((p) => p.encendida && p.id !== "shopify");
  const cuentas: Partial<Record<Vista, number>> = { conversaciones: new Set([...esperan.chats.map((c) => c.id), ...esperan.solicitudes.map((s) => s.conversacionId)]).size, pedidos: vistaTienda.recorridos.filter((r) => r.alerta && !r.alerta.vista).length };
  if (vista === "tienda") return <Tienda />;
  const Pantalla = PANTALLA[vista];
  return (
    <div className="app">
      <aside className="menu vidrio">
        <div className="marca">{FICHA.logo ? <img className="logo" src={FICHA.logo} alt={TIENDA} /> : TIENDA}</div>
        <nav aria-label="Principal">
          <Guia />
          {MENU.map(([v, t, I]) => (
            <button key={v} className={v === "mejoras" ? "corte" : undefined} aria-current={v === vista ? "page" : undefined} onClick={() => ir(v)}>
              <I size={19} /><span className="texto">{t}</span>
              {!!cuentas[v] && <span className="cuenta" key={cuentas[v]}>{cuentas[v]}</span>}
            </button>
          ))}
        </nav>
        <div className="pie">
          <button className="boton" onClick={() => ir("tienda")}><Store size={17} />Ver la tienda</button>
          <div className="turno">
            <span className={`orbe ${config.activo ? "" : "pausa"}`} />
            <label htmlFor="activo" className="crece"><b>{config.vendedora}</b><small>{!config.activo ? "En pausa" : conexiones.real && !salen ? "Solo mirando" : "Trabajando"}</small></label>
            <Interruptor id="activo" nombre="Agente activo" activo={config.activo} alCambiar={(activo) => { cambiar({ activo }); if (!servidor || !activo || servidor.datos.yo.rol === "dueno") avisar(activo ? "El agente volvió a trabajar" : "Agente en pausa. No enviará nada."); }} />
          </div>
        </div>
      </aside>
      <main key={vista}>
        <Pantalla />
        <p className="nota al-pie">{conexiones.problema ? conexiones.problema : conexiones.real ? (salen ? "Conectado a tu tienda." : "Conectado a tu tienda, solo mirando: no envía ni cambia nada.") : servidor ? "En construcción: tienda simulada con personas inventadas. Ningún mensaje sale todavía." : FICHA.ficticia ? "Demostración con una tienda y datos ficticios." : "Demostración: productos y textos reales, personas y pedidos inventados. Ningún mensaje sale."} <button className="enlace" onClick={() => ir("tienda")}>Ver la tienda como comprador</button></p>
      </main>
    </div>
  );
}

export default function App({ servidor, ficha }: { servidor?: Servidor; ficha?: Ficha | null }) {
  return <Proveedor servidor={servidor} ficha={ficha}>{!!ficha && <style>{estiloDe(ficha)}</style>}<div className="fondo" aria-hidden><i /><i /><i /></div><Marco /></Proveedor>;
}
