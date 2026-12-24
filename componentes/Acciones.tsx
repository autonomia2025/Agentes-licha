"use client";
import { useState } from "react";
import { Check, Clock } from "lucide-react";
import { FICHA, producto } from "../lib/datos.ts";
import { evaluar, flujo, FLUJOS, type Caso, type Estado, type FlujoId } from "../lib/seguimientos.ts";
import { useEstado } from "./estado.tsx";
import { Carritos, cuando, SENAL } from "./Recorridos.tsx";
import { Dibujo, Interruptor, Segmento } from "./piezas.tsx";

const largo = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

type Filtro = "pendientes" | "enviados" | "frenados";
function EnMarcha() {
  const { casos, reloj, envios, config, apagados, salida, avanzar, editarCaso, enviarCaso, reiniciar, servidor, pedir, casoElegido: id, elegirCaso: setId } = useEstado();
  const estado = (c: Caso) => evaluar(c, reloj, config, { apagados, todos: casos, salida });
  const [ocupado, setOcupado] = useState(false);
  const [filtro, setFiltro] = useState<Filtro>("pendientes");
  const [todo, setTodo] = useState(false);
  const peso = { listo: 0, aprobar: 0, espera: 1, pausado: 2, detenido: 3, terminado: 4 };
  const orden = casos.map((x) => ({ x, s: estado(x), n: x.enviados.at(-1)?.cuando ?? 0 }))
    .filter(({ x, s, n }) => x.id === id || (filtro === "enviados" ? n > 0 : filtro === "frenados" ? s.tipo === "detenido" || s.tipo === "pausado" : ["listo", "aprobar", "espera"].includes(s.tipo)))
    .sort((a, b) => (filtro === "enviados" ? b.n - a.n : peso[a.s.tipo] - peso[b.s.tipo] || (a.s.tipo === "espera" && b.s.tipo === "espera" ? a.s.cuando - b.s.cuando : b.x.inicio - a.x.inicio))).map(({ x }) => x);
  const c = casos.find((x) => x.id === id) ?? orden[0];
  const detalle = (x: Estado) => ("motivo" in x ? x.motivo : x.tipo === "espera" ? `Próximo mensaje: ${cuando(x.cuando, reloj)}` : flujo(c!.flujo).pasos[x.paso].objetivo);
  const f = c && flujo(c.flujo), e = c && estado(c), suyos = c ? envios.filter((x) => x.clave.startsWith(`${c.id}:`)) : [];
  return (
    <>
      <section className="vidrio panel fila entre envuelve">
        <div><h2>{largo.format(reloj).replace(/^./, (l) => l.toUpperCase())}</h2><p className="nota">{servidor ? "El agente revisa solo. También puedes pedírselo ahora." : "Reloj de prueba. Adelántalo y mira qué hace el agente."}</p></div>
        <div className="fila envuelve">
          {servidor
            ? <button className="boton fuerte" disabled={ocupado} onClick={async () => { setOcupado(true); await pedir((a) => a.revisar()); setOcupado(false); }}>{ocupado ? "Revisando…" : "Revisar ahora"}</button>
            : <><button className="boton fuerte" onClick={() => avanzar(1)}>+1 hora</button><button className="boton fuerte" onClick={() => avanzar(24)}>+1 día</button><button className="boton" onClick={reiniciar}>Reiniciar</button></>}
        </div>
      </section>
      <div className="dos">
        <section className="vidrio panel">
          <div className="fila entre envuelve"><h2>Personas en seguimiento</h2>
            <Segmento nombre="Filtrar" valor={filtro} alCambiar={(v) => { setFiltro(v); setTodo(false); setId(""); }} opciones={[["pendientes", "Por escribir"], ["enviados", "Escritos"], ["frenados", "Frenados"]]} /></div>
          <div className="casos">
            {orden.slice(0, todo ? undefined : 10).map((x) => {
              const s = estado(x), [t, color, I] = SENAL[s.tipo];
              return (
                <button key={x.id} aria-pressed={x.id === c?.id} onClick={() => setId(x.id)}>
                  <span className="muestra"><Dibujo p={producto(x.productoId)} /></span>
                  <span className="crece"><b>{x.persona}</b><small>{flujo(x.flujo).nombre}</small></span>
                  <span className="der"><span className={`ficha ${color}`}><I size={16} />{t}</span><small>{s.tipo === "espera" ? cuando(s.cuando, reloj) : `${x.enviados.length} de ${flujo(x.flujo).pasos.length} enviados`}</small></span>
                </button>
              );
            })}
          </div>
          {!todo && orden.length > 10 && <button className="boton" style={{ marginTop: 12 }} onClick={() => setTodo(true)}>Ver los {orden.length}</button>}
        </section>
        {!c || !f || !e ? <section className="vidrio panel"><p>No hay nadie en esta lista.</p></section> : <section className="vidrio panel pila">
          <div><h2>{c.persona}</h2><small>{f.nombre} · {(c.canal ?? f.canal) === "correo" ? "Correo" : "WhatsApp"}</small></div>
          <p>{detalle(e)}</p>
          <ol className="pasos">{f.pasos.map((p, i) => <li key={i}>{c.enviados.some((x) => x.paso === i) ? <Check size={17} /> : <Clock size={17} style={{ color: "var(--suave)" }} />}<span><b>{p.cuando}</b><br />{p.objetivo}</span></li>)}</ol>
          {suyos.map((m) => <div key={m.clave}><div className="globito agente" style={{ maxWidth: "100%" }}>{m.texto}</div><small>{cuando(m.cuando, reloj)}{m.fallo && " · No salió"}</small></div>)}
          <div className="fila envuelve">
            {(e.tipo === "espera" || e.tipo === "listo" || e.tipo === "aprobar") && <button className="boton fuerte" onClick={() => enviarCaso(c.id)}>{e.tipo === "aprobar" ? "Aprobar y enviar" : "Enviar ahora"}</button>}
            {e.tipo !== "terminado" && <button className="boton" onClick={() => editarCaso(c.id, { pausado: !c.pausado })}>{c.pausado ? "Devolver al agente" : "Lo llevo yo"}</button>}
          </div>
          <div>
            <h3>{servidor ? "Marcar que la persona…" : "¿Y si la persona…?"}</h3>
            <div className="fila envuelve" style={{ marginTop: 10 }}>
              {([["respondio", "Responde"], ["compro", "Compra"], ["reclamo", "Reclama"], ["baja", "Se da de baja"]] as const).map(([k, t]) => (
                <button key={k} className={`boton ${c[k] ? "fuerte" : ""}`} aria-pressed={!!c[k]} onClick={() => editarCaso(c.id, { [k]: !c[k] })}>{t}</button>
              ))}
            </div>
          </div>
        </section>}
      </div>
    </>
  );
}

const MUESTRA = (flujo: FlujoId): Caso => ({ id: "muestra", persona: "Carolina P.", flujo, productoId: FICHA.muestras.simulados[0], inicio: 0, enviados: [], permiso: true });
function Catalogo() {
  const { apagados, salida, alternarFlujo, config } = useEstado();
  return (
    <>
      {([["venta", "Para vender", "Solo a quien dio permiso, con tope semanal y nunca con un reclamo abierto."], ["servicio", "Para acompañar", "Información sobre su propio pedido."]] as const).map(([tipo, titulo, sub]) => (
        <section key={tipo} className="vidrio panel">
          <h2>{titulo}</h2><p className="nota">{sub}</p>
          <ul className="lista" style={{ marginTop: 14 }}>
            {FLUJOS.filter((f) => f.tipo === tipo).map((f) => (
              <li key={f.id} className="flujo">
                <div><h3>{f.nombre}</h3><small>Empieza: {f.parte.toLowerCase()}</small></div>
                <div><ol>{f.pasos.map((p, i) => <li key={i}><b>{p.cuando}</b> {p.objetivo}</li>)}</ol>
                  <details><summary>Leer lo que escribe</summary>{f.pasos.map((p, i) => <div key={i} className="globito agente" style={{ maxWidth: "100%", marginBottom: 8 }}>{p.texto(MUESTRA(f.id), config)}</div>)}</details></div>
                <small>Para: {f.termina.toLowerCase()}</small>
                <Interruptor id={`f-${f.id}`} nombre={f.nombre} activo={!apagados.includes(f.id)} alCambiar={() => alternarFlujo(f.id)} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

type Parte = "marcha" | "flujos" | "carritos";
export function Acciones() {
  const [parte, setParte] = useState<Parte>("marcha");
  return (
    <>
      <header className="cabeza">
        <div><h1>Seguimientos que saben cuándo parar</h1><p>Recupera ventas y acompaña cada pedido, sin perseguir a nadie.</p></div>
        <Segmento nombre="Ver" valor={parte} alCambiar={setParte} opciones={[["marcha", "En marcha"], ["flujos", "Acciones"], ["carritos", "Carritos"]]} />
      </header>
      {parte === "marcha" ? <EnMarcha /> : parte === "flujos" ? <Catalogo /> : <Carritos />}
    </>
  );
}
