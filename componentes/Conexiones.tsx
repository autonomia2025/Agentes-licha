"use client";
import { useState } from "react";
import { PUERTAS, type EstadoPuerta, type Puerta } from "../lib/conexiones.ts";
import { useEstado } from "./estado.tsx";
import { Interruptor } from "./piezas.tsx";
import { cuando } from "./Recorridos.tsx";

/** Qué está conectado y qué puede salir hacia afuera. El dueño enciende cada puerta por separado. */
export function Conexiones() {
  const { conexiones: x, servidor, pedir, reloj } = useEstado();
  const [ocupada, setOcupada] = useState<Puerta | "traido" | "comparado" | "">("");
  const dueno = servidor?.datos.yo.rol === "dueno";
  const de = (id: Puerta) => x.puertas.find((p) => p.id === id)!;
  const hacer = async (id: Exclude<typeof ocupada, "">, f: Parameters<typeof pedir>[0]) => { setOcupada(id); await pedir(f); setOcupada(""); };
  const salen = x.puertas.filter((p) => p.encendida && p.id !== "shopify").length;
  const decir = (p: EstadoPuerta) => {
    if (p.faltan.length) return "Falta conectar";
    if (p.id === "shopify") return p.ok === false ? "Con problemas" : p.ok ? "Conectada" : "Sin comprobar";
    return p.encendida ? (p.ok === false ? "Encendida, con problemas" : "Encendida") : "Apagada";
  };
  return (
    <section className="vidrio panel" id="conexiones">
      <h2>Conexiones</h2>
      <p className="nota" style={{ marginTop: 8 }}>
        {x.problema ?? (!x.real ? "Nada está conectado: ningún mensaje sale y ningún pedido cambia." : salen ? "Lo encendido actúa de verdad. Apagarlo lo detiene en el momento." : "Solo mirando: lee tu tienda, pero no envía ni cambia nada.")}
      </p>
      <ul className="lista" style={{ marginTop: 14 }}>
        {PUERTAS.map((q) => {
          const p = de(q.id), lista = !p.faltan.length;
          return (
            <li key={q.id}>
              <div className="fila">
                <div className="crece"><h3>{q.nombre}</h3><small>{q.detalle}</small></div>
                {dueno && x.real && lista && !("fija" in q) ? <Interruptor id={`c-${q.id}`} nombre={q.nombre} activo={p.encendida} alCambiar={(si) => { if (!ocupada) void hacer(q.id, (a) => a.conexion(q.id, si)); }} />
                  : <small className={lista && p.ok === false ? "ficha alerta" : undefined}>{decir(p)}</small>}
              </div>
              {lista && (p.nota || dueno) && (
                <div className="fila envuelve entre" style={{ marginTop: 6 }}>
                  <small className="crece" style={{ overflowWrap: "anywhere", color: p.ok === false ? "var(--alerta)" : undefined }}>{ocupada === q.id ? "Comprobando…" : p.nota ? `${p.nota}${p.cuando ? ` (${cuando(p.cuando, reloj)})` : ""}` : "Todavía no se comprueba."}</small>
                  {dueno && <button className="boton" disabled={!!ocupada} onClick={() => hacer(q.id, (a) => a.comprobar(q.id))}>Comprobar</button>}
                </div>
              )}
              {q.id === "shopify" && x.real && ([["traido", "Traer la tienda", "Trae productos, pedidos y checkouts. No le escribe a nadie."], ["comparado", "Comparar", "Revisa 20 pedidos y 10 checkouts al azar contra Shopify."]] as const).map(([k, boton, ayuda]) => (
                <div key={k} className="fila envuelve entre" style={{ marginTop: 6 }}>
                  <small className="crece" style={{ overflowWrap: "anywhere", color: x[k]?.ok === false ? "var(--alerta)" : undefined }}>{ocupada === k ? "Puede tardar unos minutos…" : x[k] ? `${x[k].nota} (${cuando(x[k].cuando, reloj)})` : ayuda}</small>
                  {dueno && <button className="boton" disabled={!!ocupada} onClick={() => hacer(k, (a) => (k === "traido" ? a.traer() : a.comparar()))}>{boton}</button>}
                </div>
              ))}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
