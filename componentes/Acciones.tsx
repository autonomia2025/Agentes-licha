"use client";
import { useEffect, useState } from "react";
import { CalendarClock, Check, Clock } from "lucide-react";
import { producto } from "../lib/datos.ts";
import { evaluar, flujo, pasosDe, type Caso, type Estado } from "../lib/seguimientos.ts";
import { useEstado } from "./estado.tsx";
import { Mensajes } from "./Mensajes.tsx";
import { Carritos, cuando, SENAL } from "./Recorridos.tsx";
import { Guia, useAcomodo } from "./movimiento.tsx";
import { Cara, Dibujo, Segmento, Titulo } from "./piezas.tsx";

const largo = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

type Filtro = "pendientes" | "enviados" | "frenados";
function EnMarcha() {
  const { casos, reloj, envios, config, apagados, salida, avanzar, editarCaso, enviarCaso, reiniciar, servidor, pedir, casoElegido: id, elegirCaso: setId } = useEstado();
  const estado = (c: Caso) => evaluar(c, reloj, config, { apagados, todos: casos, salida });
  const lista = useAcomodo<HTMLDivElement>();
  const [ocupado, setOcupado] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("pendientes");
  const [todo, setTodo] = useState(false);
  const peso = { listo: 0, aprobar: 0, espera: 1, pausado: 2, detenido: 3, terminado: 4 };
  const orden = casos.map((x) => ({ x, s: estado(x), n: x.enviados.at(-1)?.cuando ?? 0 }))
    .filter(({ x, s, n }) => x.id === id || (filtro === "enviados" ? n > 0 : filtro === "frenados" ? s.tipo === "detenido" || s.tipo === "pausado" : ["listo", "aprobar", "espera"].includes(s.tipo)))
    .sort((a, b) => (filtro === "enviados" ? b.n - a.n : peso[a.s.tipo] - peso[b.s.tipo] || (a.s.tipo === "espera" && b.s.tipo === "espera" ? a.s.cuando - b.s.cuando : b.x.inicio - a.x.inicio))).map(({ x }) => x);
  const c = casos.find((x) => x.id === id) ?? orden[0];
  const detalle = (x: Estado) => ("motivo" in x ? x.motivo : x.tipo === "espera" ? `Próximo mensaje: ${cuando(x.cuando, reloj)}` : pasosDe(c!.flujo, config)[x.paso].objetivo);
  const f = c && flujo(c.flujo), e = c && estado(c), suyos = c ? envios.filter((x) => x.clave.startsWith(`${c.id}:`)) : [];
  return (
    <>
      <section className="vidrio panel fila envuelve reloj">
        <span className="icono"><CalendarClock size={18} /></span>
        <div className="crece"><h2>{largo.format(reloj).replace(/^./, (l) => l.toUpperCase())}</h2><p className="nota">{servidor ? "El agente revisa solo. También puedes pedírselo ahora." : "Reloj de prueba. Adelántalo y mira qué hace el agente."}</p></div>
        <div className="fila envuelve" style={{ gap: 8 }}>
          {servidor
            ? <button className="boton fuerte" disabled={ocupado} onClick={async () => { setOcupado(true); await pedir((a) => a.revisar()); setOcupado(false); }}>{ocupado ? "Revisando…" : "Revisar ahora"}</button>
            : <><button className="boton tenue" onClick={() => avanzar(1)}>+1 hora</button><button className="boton tenue" onClick={() => avanzar(24)}>+1 día</button><button className="boton solo" onClick={reiniciar}>Reiniciar</button></>}
        </div>
      </section>
      <div className="dos">
        <section className="vidrio panel">
          <Titulo t="Personas en seguimiento">
            <Segmento nombre="Filtrar" valor={filtro} alCambiar={(v) => { setFiltro(v); setTodo(false); setId(""); }} opciones={[["pendientes", "Por escribir"], ["enviados", "Escritos"], ["frenados", "Frenados"]]} /></Titulo>
          <div className="casos" ref={lista}>
            <Guia />
            {orden.slice(0, todo ? undefined : 10).map((x) => {
              const s = estado(x), [t, color, I] = SENAL[s.tipo];
              return (
                <button key={x.id} aria-pressed={x.id === c?.id} onClick={() => setId(x.id)}>
                  <span className="muestra"><Dibujo p={producto(x.productoId)} /></span>
                  <span className="crece"><b>{x.persona}</b><small>{flujo(x.flujo).nombre}</small></span>
                  <span className="der"><span className={`ficha ${color}`}><I size={14} />{s.tipo === "espera" ? cuando(s.cuando, reloj) : t}</span>{!!x.enviados.length && <small>{x.enviados.length} de {pasosDe(x.flujo, config).length} enviados</small>}</span>
                </button>
              );
            })}
          </div>
          {!todo && orden.length > 10 && <button className="boton mas" onClick={() => setTodo(true)}>Ver los {orden.length}</button>}
        </section>
        {!c || !f || !e ? <section className="vidrio panel"><p className="nota">No hay nadie en esta lista.</p></section> : <section className="vidrio panel"><div className="pila cambia" key={c.id}>
          <div className="fila"><Cara nombre={c.persona} canal={c.canal ?? f.canal} /><div className="crece"><h2>{c.persona}</h2><small>{f.nombre} · {(c.canal ?? f.canal) === "correo" ? "Correo" : "WhatsApp"}</small></div></div>
          <p className="caja">{detalle(e)}</p>
          <ol className="linea">{pasosDe(f.id, config).map((p, i) => {
            const va = c.enviados.some((x) => x.paso === i), m = suyos.find((x) => x.clave.endsWith(`:${i}`));
            return <li key={i}><span className={`nudo ${va ? "si" : ""}`}>{va ? <Check size={13} strokeWidth={2.6} /> : <Clock size={13} />}</span><h3>{p.cuando}</h3><small>{p.objetivo}</small>
              {m && <><div className="globito agente ancho">{m.texto}</div><small style={{ marginTop: 6 }}>{cuando(m.cuando, reloj)}{m.fallo && " · No salió"}</small></>}</li>;
          })}</ol>
          {e.tipo !== "terminado" && <div className="fila envuelve" style={{ gap: 8 }}>
            {(e.tipo === "espera" || e.tipo === "listo" || e.tipo === "aprobar") && <button className="boton fuerte" onClick={() => enviarCaso(c.id)}>{e.tipo === "aprobar" ? "Aprobar y enviar" : "Enviar ahora"}</button>}
            <button className="boton" onClick={() => editarCaso(c.id, { pausado: !c.pausado })}>{c.pausado ? "Devolver al agente" : "Lo llevo yo"}</button>
          </div>}
          <div>
            <h3 className="sub">{servidor ? "Marcar que la persona…" : "Prueba qué hace si la persona…"}</h3>
            <div className="fila envuelve" style={{ gap: 8 }}>
              {([["respondio", "Responde"], ["compro", "Compra"], ["reclamo", "Reclama"], ["baja", "Se da de baja"]] as const).map(([k, t]) => (
                <button key={k} className="boton" aria-pressed={!!c[k]} onClick={() => editarCaso(c.id, { [k]: !c[k] })}>{t}</button>
              ))}
            </div>
          </div>
        </div></section>}
      </div>
    </>
  );
}

type Parte = "marcha" | "flujos" | "carritos";
export function Acciones() {
  const { parte: pedida, casoElegido } = useEstado(), [parte, setParte] = useState<Parte>(() => (["marcha", "flujos", "carritos"] as const).find((p) => p === pedida) ?? "marcha");
  useEffect(() => { if (pedida === "flujos" || pedida === "carritos") setParte(pedida); }, [pedida]);
  useEffect(() => { if (casoElegido) setParte("marcha"); }, [casoElegido]);
  return (
    <>
      <header className="cabeza">
        <div><h1>Seguimientos que saben cuándo parar</h1><p>Recupera ventas y acompaña cada pedido, sin perseguir a nadie.</p></div>
        <Segmento nombre="Ver" valor={parte} alCambiar={setParte} opciones={[["marcha", "En marcha"], ["flujos", "Tiempos y mensajes"], ["carritos", "Carritos"]]} />
      </header>
      {parte === "marcha" ? <EnMarcha /> : parte === "flujos" ? <Mensajes /> : <Carritos />}
    </>
  );
}
