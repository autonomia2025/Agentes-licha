"use client";
import { useState } from "react";
import { NOMBRE_SOLICITUD, type Solicitud } from "../lib/agente.ts";
import { pesos } from "../lib/datos.ts";
import { useEstado } from "./estado.tsx";

/** Algo que el agente no puede decidir solo. */
export function Decision({ s, nombre }: { s: Solicitud; nombre?: string }) {
  const { resolver, elegirChat, servidor, pedir } = useEstado();
  const [texto, setTexto] = useState("");
  const [ensenar, setEnsenar] = useState(true);
  const [ocupado, setOcupado] = useState<"" | "si" | "no">("");
  const duda = s.tipo === "duda";
  const soloDueno = !!servidor && servidor.datos.yo.rol !== "dueno" && ["devolucion", "descuento", "cancelacion"].includes(s.tipo);
  const decidir = async (acepta: boolean) => {
    setOcupado(acepta ? "si" : "no");
    await resolver(s, acepta, texto, duda && ensenar);
    setOcupado("");
  };
  if (s.gestion === "a_mano") return (
    <div>
      <h3>Falta hacerlo en Shopify</h3>
      {nombre && <small>{nombre} · <button className="enlace" onClick={() => elegirChat(s.conversacionId)}>ver conversación</button></small>}
      <p style={{ margin: "6px 0" }}>{s.detalle}</p>
      <p className="nota">{s.nota}</p>
      <div className="fila envuelve" style={{ marginTop: 12 }}>
        {s.enlace && <a className="boton fuerte" href={s.enlace} target="_blank" rel="noreferrer">Abrir el pedido</a>}
        <button className="boton" disabled={!!ocupado} aria-busy={!!ocupado} onClick={async () => { setOcupado("si"); await pedir((a) => a.hecha(s.id)); setOcupado(""); }}>Ya lo hice</button>
      </div>
    </div>
  );
  return (
    <div>
      <h3>{NOMBRE_SOLICITUD[s.tipo]}{s.monto && s.tipo !== "descuento" ? `: ${pesos(s.monto)}` : ""}</h3>
      {nombre && <small>{nombre} · <button className="enlace" onClick={() => elegirChat(s.conversacionId)}>ver conversación</button></small>}
      <p style={{ margin: "8px 0 4px" }}>{duda ? `“${s.detalle}”` : s.detalle}</p>
      <p className="nota">{duda ? "Tu respuesta le llega ahora mismo." : s.motivo}</p>
      {duda ? (
        <form className="pila junta" style={{ marginTop: 14 }} onSubmit={(e) => { e.preventDefault(); if (texto.trim()) void decidir(true); }}>
          <div className="escribe"><input id={`r-${s.id}`} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe la respuesta" aria-label="Tu respuesta" autoComplete="off" maxLength={1000} /></div>
          <div className="fila entre envuelve"><label className="fila" style={{ gap: 9, minHeight: 40, fontSize: 14 }}><input type="checkbox" checked={ensenar} onChange={(e) => setEnsenar(e.target.checked)} /><span>Usarla cuando vuelvan a preguntar</span></label>
          <button className="boton fuerte" disabled={!!ocupado || !texto.trim()} aria-busy={!!ocupado}>Responder</button></div>
        </form>
      ) : (
        <div className="fila envuelve" style={{ marginTop: 14, gap: 8 }}>
          {soloDueno ? <small>Lo aprueba el dueño.</small> : <button className="boton fuerte" disabled={!!ocupado} aria-busy={ocupado === "si"} onClick={() => decidir(true)}>Aprobar</button>}
          <button className="boton" disabled={!!ocupado} aria-busy={ocupado === "no"} onClick={() => decidir(false)}>Rechazar</button>
        </div>
      )}
    </div>
  );
}
