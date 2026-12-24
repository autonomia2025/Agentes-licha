"use client";
import { useEffect, useRef, useState } from "react";
import { BellRing, Hand, ShieldCheck, ShoppingBag } from "lucide-react";
import { FICHA, numero, pesos, PRODUCTOS } from "../lib/datos.ts";
import type { Experimento } from "../lib/ficha.ts";
import { medirImpacto } from "../lib/impacto.ts";
import { ETAPAS } from "../lib/tienda.ts";
import { useEstado } from "./estado.tsx";
import { Decision } from "./Decision.tsx";
import { Atrasos, cuando } from "./Recorridos.tsx";

const fin = (d: number[]) => d[d.length - 1];
const medir = (x: Experimento) => medirImpacto(
  { personas: x.agente.personas, compras: fin(x.agente.dias) }, { personas: x.control.personas, compras: fin(x.control.dias) },
  { margenPorPedido: x.margenPorPedido, costos: x.costos },
);
const pct = (n: number) => `${numero(n * 100)}%`;

function Grafico({ x: datos }: { x: Experimento }) {
  const A = datos.agente, B = datos.control, impacto = medir(datos);
  const caja = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(640);
  const [dia, setDia] = useState<number | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setAncho(e.contentRect.width));
    ro.observe(caja.current!);
    return () => ro.disconnect();
  }, []);
  const alto = 290, izq = 38, der = ancho - 8, arriba = 30, abajo = alto - 28, tope = 0.2;
  const x = (i: number) => izq + (i / 14) * (der - izq);
  const y = (v: number) => abajo - (v / tope) * (abajo - arriba);
  const linea = (g: typeof A) => g.dias.map((n, i) => `${i ? "L" : "M"}${x(i)} ${y(n / g.personas)}`).join("");
  const vuelta = B.dias.map((n, i) => `L${x(i)} ${y(n / B.personas)}`).reverse().join("");
  const mover = (cx: number) => {
    const r = caja.current!.getBoundingClientRect();
    setDia(Math.max(0, Math.min(14, Math.round(((cx - r.left - izq) / (der - izq)) * 14))));
  };
  return (
    <div className="grafico" ref={caja} onPointerMove={(e) => mover(e.clientX)} onPointerDown={(e) => mover(e.clientX)} onPointerLeave={() => setDia(null)}>
      <svg role="img" aria-label={`Porcentaje que compró en 14 días: con el agente ${pct(impacto.tasaAgente)}, sin contactar ${pct(impacto.tasaControl)}`}>
        {[0, 0.05, 0.1, 0.15].map((v) => <g key={v}><line x1={izq} x2={der} y1={y(v)} y2={y(v)} stroke="var(--linea)" /><text x={izq - 8} y={y(v) + 4} textAnchor="end">{v * 100}%</text></g>)}
        {[1, 7, 14].map((d) => <text key={d} x={x(d)} y={alto - 6} textAnchor={d === 14 ? "end" : "middle"}>{d === 1 ? "día 1" : d}</text>)}
        <path d={`${linea(A)}${vuelta}Z`} fill="var(--serie-a)" opacity=".18" />
        <path d={linea(B)} fill="none" stroke="var(--serie-b)" strokeWidth="2.500" strokeLinejoin="round" />
        <path d={linea(A)} fill="none" stroke="var(--serie-a)" strokeWidth="2.500" strokeLinejoin="round" />
        <text className="directa" x={der} y={y(impacto.tasaAgente) - 12} textAnchor="end">Con el agente {pct(impacto.tasaAgente)}</text>
        <text className="directa" x={der} y={y(impacto.tasaControl) + (ancho < 480 ? 52 : 26)} textAnchor="end">Sin contactar {pct(impacto.tasaControl)}</text>
        {dia !== null && <>
          <line x1={x(dia)} x2={x(dia)} y1={arriba} y2={abajo} stroke="var(--suave)" strokeDasharray="3 4" />
          {[A, B].map((g, i) => <circle key={i} cx={x(dia)} cy={y(g.dias[dia] / g.personas)} r="5" fill={i ? "var(--serie-b)" : "var(--serie-a)"} stroke="light-dark(#fff,#12242e)" strokeWidth="2" />)}
        </>}
      </svg>
      {dia !== null && (
        <div className="globo" style={dia > 7 ? { right: ancho - x(dia) + 14 } : { left: x(dia) + 14 }}>
          <b>Día {dia}</b><br />
          <i className="punto" style={{ background: "var(--serie-a)" }} />Con el agente {pct(A.dias[dia] / A.personas)}<br />
          <i className="punto" style={{ background: "var(--serie-b)" }} />Sin contactar {pct(B.dias[dia] / B.personas)}
        </div>
      )}
    </div>
  );
}

export function Pendientes() {
  const { esperan, chats, elegirChat, reloj, conexiones } = useEstado();
  const cuantos = esperan.solicitudes.length + esperan.chats.length;
  return (
    <section className="vidrio panel">
      <h2>{cuantos ? "Te necesita para esto" : "No te necesita ahora"}</h2>
      {!cuantos && <p className="nota" style={{ marginTop: 8 }}>{conexiones.real && !conexiones.puertas.some((p) => p.encendida && p.id !== "shopify") ? "Cuando algo requiera tu decisión, aparece aquí." : "Todo lo demás lo está resolviendo el agente."}</p>}
      <ul className="lista" style={{ marginTop: 14 }}>
        {esperan.solicitudes.slice(0, 4).map((s) => <li key={s.id}><Decision s={s} nombre={chats.find((c) => c.id === s.conversacionId)?.nombre} /></li>)}
        {esperan.chats.slice(0, 4).map((c) => (
          <li key={c.id}><h3>{c.motivo ?? "Espera tu respuesta"}</h3><small>{c.nombre} · {cuando(c.actualizada, reloj)}</small>
            <div style={{ marginTop: 10 }}><button className="boton" onClick={() => elegirChat(c.id)}>Abrir conversación</button></div></li>
        ))}
      </ul>
      {cuantos > 8 && <button className="boton" style={{ marginTop: 12 }} onClick={() => elegirChat(esperan.chats[0]?.id ?? esperan.solicitudes[0].conversacionId)}>Ver todo en Conversaciones</button>}
    </section>
  );
}

const ICONO = { venta: ShoppingBag, aviso: BellRing, cuidado: ShieldCheck, freno: Hand };

function Resultados({ x }: { x: Experimento }) {
  const A = x.agente, B = x.control, impacto = medir(x);
  return (
          <section className="vidrio panel">
            <h2>Carritos abandonados que terminaron en compra</h2>
            <p className="nota">Últimos 60 días. A 1 de cada 5 personas, elegidas al azar, no se les escribe: así se ve la diferencia real.</p>
            <Grafico x={x} />
            <dl className="cifras" style={{ marginTop: 18 }}>
              <div><dt>Ganancia extra, ya sin costos</dt><dd>{pesos(impacto.beneficio)}</dd></div>
              <div><dt>Mejora real</dt><dd>+{numero(impacto.diferencia * 100)} puntos</dd></div>
              <div><dt>Certeza</dt><dd>{impacto.concluyente ? "Alta" : "Faltan datos"}</dd></div>
            </dl>
            <details>
              <summary>Ver los datos</summary>
              <div className="tabla"><table>
                <thead><tr><th>Grupo</th><th>Personas</th><th>Compraron</th><th>Tasa</th></tr></thead>
                <tbody>
                  <tr><td>Con el agente</td><td>{pesos(A.personas).slice(1)}</td><td>{fin(A.dias)}</td><td>{pct(impacto.tasaAgente)}</td></tr>
                  <tr><td>Sin contactar</td><td>{B.personas}</td><td>{fin(B.dias)}</td><td>{pct(impacto.tasaControl)}</td></tr>
                </tbody>
              </table></div>
              <p className="nota" style={{ marginTop: 10 }}>Con 95% de confianza, la mejora está entre {numero(impacto.minimo * 100)} y {numero(impacto.maximo * 100)} puntos. La ganancia usa un margen de {pesos(x.margenPorPedido)} por pedido y resta {pesos(x.costos)} en mensajes y descuentos.</p>
            </details>
          </section>
  );
}

/** Sin datos de verdad no se muestra un resultado: se dice qué hay hoy y qué falta para medir. */
function PorMedir() {
  const { vistaTienda: { recorridos, anonimos }, ir, config } = useEstado();
  return (
    <section className="vidrio panel">
      <h2>Tus clientes ahora</h2>
      <div className="etapas ocho">
        {ETAPAS.map((e) => {
          const g = recorridos.filter((r) => r.etapa === e.id), sin = e.id === "carrito" || e.id === "checkout" ? anonimos[e.id] : 0, mal = g.filter((r) => r.alerta).length;
          return <button key={e.id} className="etapa" onClick={() => ir("clientes")}><b>{g.length + sin}</b><span>{e.nombre}</span>{!!mal && <span className="riesgo">{mal} con problemas</span>}</button>;
        })}
      </div>
      <p className="nota" style={{ marginTop: 16 }}>Las ventas que consiga el agente aparecerán aquí cuando haya datos reales. A 1 de cada {Math.round(100 / Math.max(1, config.grupoControl))} personas no se le escribe: así se sabe cuánto vendió de verdad y cuánto se habría vendido igual.</p>
    </section>
  );
}

/** Lo que el dueño tiene que completar antes de encender el agente. */
function Faltan() {
  const { informacion, ir } = useEstado();
  const datos = informacion.filter((d) => !d.respuesta), costos = PRODUCTOS.filter((p) => p.costo === null).length;
  if (FICHA.ficticia || (!datos.length && !costos)) return null;
  return (
    <section className="vidrio panel">
      <h2>Para encenderlo falta</h2>
      <ul className="lista" style={{ marginTop: 14 }}>
        {datos.map((d) => <li key={d.tema}><h3>{d.nombre}</h3><small>El agente te pregunta cada vez</small></li>)}
        {!!costos && <li><h3>Costo de {costos === 1 ? "1 producto" : `${costos} productos`}</h3><small>Sin eso no ofrece descuentos</small></li>}
      </ul>
      {!!datos.length && <button className="boton fuerte" style={{ marginTop: 14 }} onClick={() => ir("agente")}>Completar</button>}
    </section>
  );
}

export function Inicio() {
  const { actividad, reloj, esperan, conexiones } = useEstado();
  // Con la tienda real jamás se muestran cifras de ejemplo.
  const mirando = conexiones.real && !conexiones.puertas.some((p) => p.encendida && p.id !== "shopify");
  const x = conexiones.real ? undefined : FICHA.resultados, cuantos = esperan.solicitudes.length + esperan.chats.length;
  return (
    <>
      <header className="cabeza">
        <div>
          {x ? <><h1>{medir(x).pedidosExtra} pedidos que sin el agente no existirían</h1>
            <p>Un panel normal te diría {fin(x.agente.dias)}. Pero parte de esa gente iba a comprar igual, así que la descontamos.</p></>
            : <><h1>{cuantos ? `${cuantos} ${cuantos === 1 ? "cosa necesita" : "cosas necesitan"} tu decisión` : "Todo en orden por ahora"}</h1><p>{mirando ? "Por ahora el agente solo mira tu tienda: no escribe ni cambia nada." : "Lo demás lo está resolviendo el agente."}</p></>}
        </div>
      </header>
      <div className={`dos ${x ? "" : "decide-primero"}`}>
        <div className="pila" style={{ gap: 20 }}>
          {x ? <Resultados x={x} /> : <PorMedir />}
          <section className="vidrio panel">
            <h2>Lo último que hizo</h2>
            <ul className="lista" style={{ marginTop: 14 }}>
              {!actividad.length && <li>Todavía nada.</li>}
              {actividad.map((a, i) => {
                const I = ICONO[a.tipo];
                return <li key={`${a.cuando}${i}${a.texto}`} className="fila"><span className={`icono ${a.tipo}`}><I size={18} /></span><span className="crece">{a.texto}</span><small>{cuando(a.cuando, reloj).replace("hoy ", "")}</small></li>;
              })}
            </ul>
          </section>
        </div>
        <div className="pila" style={{ gap: 20 }}>
          {x ? <><Atrasos /><Pendientes /></> : <><Pendientes /><Atrasos /></>}
          <Faltan />
        </div>
      </div>
    </>
  );
}
