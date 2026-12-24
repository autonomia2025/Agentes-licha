"use client";
import { useState } from "react";
import { Check, Clock, Hand, Pause, Send } from "lucide-react";
import { enChile } from "../lib/calendario.ts";
import { producto } from "../lib/datos.ts";
import { evaluar, flujo, FLUJOS, type Caso, type Estado } from "../lib/seguimientos.ts";
import { useEstado } from "./estado.tsx";
import { Carritos } from "./Paneles.tsx";
import { Dibujo, Interruptor, Segmento } from "./piezas.tsx";

const largo = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const corto = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const cuando = (t: number, ahora: number) => (enChile(t).fecha === enChile(ahora).fecha ? `hoy ${corto.format(t).split(", ").pop()}` : corto.format(t));

const SENAL: Record<Estado["tipo"], [string, string, typeof Check]> = {
  espera: ["Programado", "quieta", Clock], listo: ["Listo para enviar", "bien", Send], aprobar: ["Espera tu aprobación", "acento", Clock],
  pausado: ["Lo llevas tú", "quieta", Pause], detenido: ["No escribe", "alerta", Hand], terminado: ["Terminado", "bien", Check],
};

function EnMarcha() {
  const { casos, reloj, envios, config, apagados, avanzar, editarCaso, enviarCaso, reiniciar, servidor, pedir } = useEstado();
  const [id, setId] = useState("s2");
  const estado = (c: Caso) => evaluar(c, reloj, config, { apagados, todos: casos });
  const [ocupado, setOcupado] = useState(false);
  const c = casos.find((x) => x.id === id) ?? casos[0];
  if (!c) return <section className="vidrio panel"><h2>Todavía no hay seguimientos</h2><p className="nota">Aparecerán aquí cuando alguien deje un carrito o haga un pedido.</p></section>;
  const f = flujo(c.flujo), e = estado(c);
  const suyos = envios.filter((x) => x.clave.startsWith(`${c.id}:`));
  const detalle = (x: Estado) => ("motivo" in x ? x.motivo : x.tipo === "espera" ? `Próximo mensaje: ${cuando(x.cuando, reloj)}` : flujo(c.flujo).pasos[x.paso].objetivo);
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
          <h2>Personas en seguimiento</h2>
          <div className="casos">
            {casos.map((x) => {
              const s = estado(x), [t, color, I] = SENAL[s.tipo];
              return (
                <button key={x.id} aria-pressed={x.id === c.id} onClick={() => setId(x.id)}>
                  <span className="muestra"><Dibujo p={producto(x.productoId)} /></span>
                  <span className="crece"><b>{x.persona}</b><small>{flujo(x.flujo).nombre}</small></span>
                  <span className="der"><span className={`ficha ${color}`}><I size={16} />{t}</span><small>{s.tipo === "espera" ? cuando(s.cuando, reloj) : `${x.enviados.length} de ${flujo(x.flujo).pasos.length} enviados`}</small></span>
                </button>
              );
            })}
          </div>
        </section>
        <section className="vidrio panel pila">
          <div><h2>{c.persona}</h2><small>{f.nombre} · {f.canal === "correo" ? "Correo" : "WhatsApp"}</small></div>
          <p>{detalle(e)}</p>
          <ol className="pasos">{f.pasos.map((p, i) => <li key={i}>{c.enviados.length > i ? <Check size={17} /> : <Clock size={17} style={{ color: "var(--suave)" }} />}<span><b>{p.cuando}</b><br />{p.objetivo}</span></li>)}</ol>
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
        </section>
      </div>
    </>
  );
}

function Catalogo() {
  const { apagados, alternarFlujo } = useEstado();
  return (
    <>
      {([["venta", "Para vender", "Solo a quien dio permiso, con tope semanal y nunca con un reclamo abierto."], ["servicio", "Para acompañar", "Información sobre su propio pedido."]] as const).map(([tipo, titulo, sub]) => (
        <section key={tipo} className="vidrio panel">
          <h2>{titulo}</h2><p className="nota">{sub}</p>
          <ul className="lista" style={{ marginTop: 14 }}>
            {FLUJOS.filter((f) => f.tipo === tipo).map((f) => (
              <li key={f.id} className="flujo">
                <div><h3>{f.nombre}</h3><small>Empieza: {f.parte.toLowerCase()}</small></div>
                <ol>{f.pasos.map((p, i) => <li key={i}><b>{p.cuando}</b> {p.objetivo}</li>)}</ol>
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
