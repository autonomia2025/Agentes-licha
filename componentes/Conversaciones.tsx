"use client";
import { Fragment, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Hand, SendHorizontal } from "lucide-react";
import { resumir, type Conversacion } from "../lib/agente.ts";
import { pesos, producto } from "../lib/datos.ts";
import { ETAPAS } from "../lib/tienda.ts";
import { Decision } from "./Decision.tsx";
import { useEstado } from "./estado.tsx";
import { Guia, quieto, useAcomodo } from "./movimiento.tsx";
import { Cara, ConEnlaces, Segmento } from "./piezas.tsx";
import { cuando } from "./Recorridos.tsx";

type Filtro = "todas" | "atencion" | "ia";
const CANAL = { web: "Chat de la tienda", whatsapp: "WhatsApp", correo: "Correo" };

export function Conversaciones() {
  const { chats, esperan, chatElegido, elegirChat, responderChat, estadoChat, reloj, config } = useEstado();
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [hilo, setHilo] = useState(!!chatElegido);
  const [texto, setTexto] = useState("");
  const caja = useRef<HTMLDivElement>(null), abierto = useRef(""), lista = useAcomodo<HTMLDivElement>();
  const teNecesita = (c: Conversacion) => esperan.chats.some((x) => x.id === c.id) || esperan.solicitudes.some((s) => s.conversacionId === c.id);
  const visibles = chats.filter((c) => filtro === "todas" || (filtro === "atencion" ? teNecesita(c) : c.estado === "agente"));
  const chat = chats.find((c) => c.id === chatElegido) ?? visibles[0] ?? chats[0];
  const suyas = esperan.solicitudes.filter((s) => s.conversacionId === chat?.id);
  useEffect(() => {
    // Un mensaje nuevo baja suave; abrir otra conversación muestra el final de una vez.
    const mismo = abierto.current === `${chat?.id}${hilo}`;
    abierto.current = `${chat?.id}${hilo}`;
    caja.current?.scrollTo({ top: caja.current.scrollHeight, behavior: mismo && !quieto() ? "smooth" : "auto" });
  }, [chat?.id, chat?.mensajes.length, hilo, suyas.length]);

  const enviar = () => {
    if (!texto.trim() || !chat) return;
    responderChat(chat.id, texto.trim());
    setTexto("");
  };
  return (
    <>
      <header className="cabeza">
        <h1>{esperan.chats.length + esperan.solicitudes.length ? "Conversaciones que te necesitan" : "Conversaciones"}</h1>
        <Segmento nombre="Filtrar" valor={filtro} alCambiar={setFiltro} opciones={[["todas", "Todas"], ["atencion", "Te necesitan"], ["ia", "Con el agente"]]} />
      </header>
      {!chat ? <section className="vidrio panel"><h2>Todavía nadie ha escrito</h2><p className="nota">Las conversaciones aparecerán aquí apenas alguien le escriba al agente.</p></section> : (
        <div className="vidrio bandeja" data-vista={hilo ? "hilo" : "lista"}>
          <div className="chats" ref={lista}>
            <Guia />
            {!visibles.length && <p className="nota">No hay conversaciones aquí.</p>}
            {visibles.map((c) => (
              <button key={c.id} aria-current={c.id === chat.id || undefined} onClick={() => { elegirChat(c.id); setTexto(""); setHilo(true); }}>
                <Cara nombre={c.nombre} canal={c.canal} />
                <span className="crece"><b>{c.nombre}</b><small>{c.mensajes.at(-1)?.texto}</small></span>
                <span className="der"><small>{cuando(c.actualizada, reloj).replace("hoy ", "")}</small>{teNecesita(c) && <i className="pide" role="img" aria-label="Te necesita" title="Te necesita" />}</span>
              </button>
            ))}
          </div>
          <div className="hilo">
            <header className="fila">
              <button className="boton redondo volver" aria-label="Volver a la lista" onClick={() => setHilo(false)}><ArrowLeft size={20} /></button>
              <Cara nombre={chat.nombre} />
              <div className="crece"><h2>{chat.nombre}</h2><small>{CANAL[chat.canal]}</small></div>
              {chat.estado === "persona" && <><button className="boton solo" onClick={() => estadoChat(chat.id, "agente")}>Devolver a {config.vendedora}</button><button className="boton" onClick={() => estadoChat(chat.id, "cerrada")}><Check size={16} />Resuelta</button></>}
            </header>
            <div className="mensajes" ref={caja} key={chat.id}>
              {chat.mensajes.map((m, i) => <Fragment key={`${chat.id}${i}`}><div className={`globito ${m.de === "persona" ? "tu" : m.de}`}><ConEnlaces texto={m.texto} />{m.salida && <small style={{ display: "block", marginTop: 4, color: "inherit", fontWeight: 600 }}>{m.salida === "pendiente" ? "Enviando…" : `No se envió. ${m.nota ?? ""}`}</small>}</div>
                {(chat.mensajes[i + 1]?.de !== m.de || chat.mensajes[i + 1].cuando - m.cuando > 600_000) && <small className={`a-las ${m.de === "cliente" ? "" : "suya"}`}>{m.de === "agente" ? `${config.vendedora}, ` : m.de === "persona" ? "Tú, " : ""}{cuando(m.cuando, reloj).replace("hoy ", "")}</small>}</Fragment>)}
              {chat.estado === "persona" && chat.motivo && <p className="entrega nota"><Hand size={15} />Te la entregó el agente: {chat.motivo.charAt(0).toLowerCase() + chat.motivo.slice(1)}.</p>}
              {suyas.map((s) => <div key={s.id} className="decide"><Decision s={s} /></div>)}
            </div>
            {chat.estado !== "persona" ? (
              <footer className="fila">
                <span className="orbe" style={{ width: 30, height: 30 }} />
                <small className="crece">{chat.estado === "cerrada" ? "Esta conversación quedó resuelta." : `${config.vendedora} está a cargo de esta conversación.`}</small>
                <button className="boton" onClick={() => estadoChat(chat.id, "persona")}>Responder yo</button>
              </footer>
            ) : (
              <footer>
                <form className="escribe" onSubmit={(e) => { e.preventDefault(); enviar(); }}>
                  <input id="respuesta" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={chat.nombre === "Visita web" ? "Escribe tu respuesta" : `Escríbele a ${chat.nombre.split(" ")[0]}`} aria-label="Tu mensaje" autoComplete="off" maxLength={1000} />
                  <button className="boton fuerte redondo" aria-label="Enviar"><SendHorizontal size={19} /></button>
                </form>
              </footer>
            )}
          </div>
          <aside className="contexto cambia" key={chat.id}><Contexto c={chat} /></aside>
        </div>
      )}
    </>
  );
}

function Contexto({ c }: { c: Conversacion }) {
  const { vistaTienda: { recorridos } } = useEstado();
  const suyos = c.personaId ? recorridos.filter((r) => r.personaId === c.personaId).slice(0, 4) : [];
  const pasos = c.mensajes.flatMap((m) => m.pasos ?? []);
  return (
    <>
      <div>
        <h3>En resumen</h3>
        <ul className="resumen">{resumir(c).map((x) => <li key={x}>{x}</li>)}</ul>
      </div>
      {!!suyos.length && (
        <div>
          <h3>Sus compras</h3>
          {!c.verificado && <small style={{ display: "block", marginBottom: 10 }}>Según el contacto que dejó, sin comprobar.</small>}
          <ul className="resumen">{suyos.map((r) => <li key={r.id} className="compra">{r.numero ? `Pedido ${r.numero}` : producto(r.productoId).nombre} · {pesos(r.total)}<small>{ETAPAS.find((e) => e.id === r.etapa)?.nombre ?? "Cancelado"}</small></li>)}</ul>
        </div>
      )}
      {!!pasos.length && (
        <div>
          <h3>Qué hizo y por qué</h3>
          <ul className="pasos">{pasos.map((p, i) => <li key={i} className={p.freno ? "freno" : ""}>{p.freno ? <Hand size={16} /> : <Check size={16} />}<span>{p.texto}</span></li>)}</ul>
        </div>
      )}
    </>
  );
}
