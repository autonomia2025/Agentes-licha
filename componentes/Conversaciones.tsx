"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, SendHorizontal } from "lucide-react";
import { pesos } from "../lib/datos.ts";
import { useEstado } from "./estado.tsx";
import { Cara, Segmento } from "./piezas.tsx";

type Filtro = "todas" | "atencion" | "ia";
export function Conversaciones() {
  const { chats, editarChat, avisar } = useEstado();
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [id, setId] = useState("c1");
  const [vista, setVista] = useState<"lista" | "hilo">("lista");
  const [humano, setHumano] = useState<Record<string, boolean>>({});
  const [texto, setTexto] = useState("");
  const caja = useRef<HTMLDivElement>(null);
  const chat = chats.find((c) => c.id === id)!;
  const visibles = chats.filter((c) => filtro === "todas" || c.estado === filtro);
  const manda = !!humano[id];
  useEffect(() => { caja.current?.scrollTo(0, caja.current.scrollHeight); }, [id, chat.mensajes.length, vista]);

  const enviar = () => {
    const t = texto.trim();
    if (!t) return;
    editarChat(id, (c) => ({ ...c, mensajes: [...c.mensajes, { de: "tu", texto: t }] }));
    setTexto("");
  };
  const alternar = () => {
    setHumano((h) => ({ ...h, [id]: !manda }));
    avisar(manda ? "El agente sigue desde aquí" : "Ahora respondes tú. El agente se apartó.");
  };
  return (
    <>
      <header className="cabeza">
        <h1>Conversaciones</h1>
        <Segmento nombre="Filtrar" valor={filtro} alCambiar={setFiltro} opciones={[["todas", "Todas"], ["atencion", "Te necesitan"], ["ia", "Con el agente"]]} />
      </header>
      <div className="vidrio bandeja" data-vista={vista}>
        <div className="chats">
          {visibles.map((c) => (
            <button key={c.id} aria-current={c.id === id || undefined} onClick={() => { setId(c.id); setTexto(""); setVista("hilo"); }}>
              <Cara nombre={c.nombre} />
              <span className="crece"><b>{c.nombre}</b><small>{c.tema}</small></span>
              <small>{c.hora}</small>
            </button>
          ))}
        </div>
        <div className="hilo">
          <header className="fila">
            <button className="boton redondo volver" aria-label="Volver a la lista" onClick={() => setVista("lista")}><ArrowLeft size={20} /></button>
            <div className="crece"><h2>{chat.nombre}</h2><small>{chat.canal} · {manda ? "Respondes tú" : chat.estado === "atencion" ? "Espera tu aprobación" : "Responde el agente"}</small></div>
            <button className="boton" onClick={alternar}>{manda ? "Devolver" : "Responder yo"}</button>
          </header>
          <div className="mensajes" ref={caja}>
            {chat.mensajes.map((m, i) => <div key={`${id}${i}`} className={`globito ${m.de}`}>{m.texto}</div>)}
          </div>
          {manda && (
            <footer>
              <form className="escribe" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
                <input id="respuesta" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={`Escríbele a ${chat.nombre.split(" ")[0]}`} aria-label="Tu mensaje" autoFocus autoComplete="off" />
                <button className="boton fuerte redondo" aria-label="Enviar"><SendHorizontal size={19} /></button>
              </form>
            </footer>
          )}
        </div>
        <aside className="contexto pila" style={{ gap: 22 }}>
          <div>
            <h3>{chat.ficha.compras === 1 ? "1 compra" : `${chat.ficha.compras} compras`} · {pesos(chat.ficha.gastado)}</h3>
            <small>Cliente desde {chat.ficha.desde}</small>
            <ul style={{ marginTop: 10 }}>{chat.ficha.notas.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
          <div>
            <h3 style={{ marginBottom: 12 }}>Qué hizo y por qué</h3>
            <ul className="pasos">{chat.pasos.map((p) => <li key={p}><Check size={16} /><span>{p}</span></li>)}</ul>
          </div>
        </aside>
      </div>
    </>
  );
}
