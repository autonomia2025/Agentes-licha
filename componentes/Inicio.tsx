"use client";
import { useEffect, useRef, useState } from "react";
import { BellRing, Hand, ShieldCheck, ShoppingBag } from "lucide-react";
import { FICHA, numero, pesos, PRODUCTOS } from "../lib/datos.ts";
import type { Experimento } from "../lib/ficha.ts";
import { medirImpacto } from "../lib/impacto.ts";
import { ETAPAS } from "../lib/tienda.ts";
import { useEstado } from "./estado.tsx";
import { Decision } from "./Decision.tsx";
import { Numero, quieto, useAcomodo } from "./movimiento.tsx";
import { Cara, Titulo } from "./piezas.tsx";
import { Atrasos, cuando } from "./Recorridos.tsx";

const fin = (d: number[]) => d[d.length - 1];
const medir = (x: Experimento) => medirImpacto(
  { personas: x.agente.personas, compras: fin(x.agente.dias) }, { personas: x.control.personas, compras: fin(x.control.dias) },
  { margenPorPedido: x.margenPorPedido, costos: x.costos },
);
const pct = (n: number) => `${numero(n * 100)}%`;

/** Une los puntos con una curva suave que nunca sube ni baja más que los datos. */
function curva(p: [number, number][]) {
  const d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0])), n = p.length;
  const m = p.map((_, i) => {
    const a = d[i - 1] ?? d[0], b = d[i] ?? d[n - 2];
    return a * b <= 0 ? 0 : Math.sign(a) * Math.min(Math.abs(a + b) / 2, 3 * Math.min(Math.abs(a), Math.abs(b)));
  });
  return p.map(([x, y], i) => { if (!i) return `${x} ${y}`; const [x0, y0] = p[i - 1], h = (x - x0) / 3; return `C${x0 + h} ${y0 + m[i - 1] * h} ${x - h} ${y - m[i] * h} ${x} ${y}`; }).join("");
}

let dibujado = false; // el gráfico se dibuja la primera vez; volver a Inicio no lo repite
function Grafico({ x: datos }: { x: Experimento }) {
  const [dibuja] = useState(() => !dibujado && !quieto());
  useEffect(() => { const t = setTimeout(() => { dibujado = true; }, 400); return () => clearTimeout(t); }, []);
  const A = datos.agente, B = datos.control, impacto = medir(datos);
  const caja = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(640);
  const [dia, setDia] = useState<number | null>(null);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setAncho(e.contentRect.width));
    ro.observe(caja.current!);
    return () => ro.disconnect();
  }, []);
  const alto = 280, izq = 38, der = ancho - 6, arriba = 22, abajo = alto - 28, tope = 0.2;
  const x = (i: number) => izq + (i / 14) * (der - izq);
  const y = (v: number) => abajo - (v / tope) * (abajo - arriba);
  const puntos = (g: typeof A) => g.dias.map((n, i): [number, number] => [x(i), y(n / g.personas)]);
  const mover = (cx: number) => {
    const r = caja.current!.getBoundingClientRect();
    setDia(Math.max(0, Math.min(14, Math.round(((cx - r.left - izq) / (der - izq)) * 14))));
  };
  return (
    <div className={`grafico ${dibuja ? "dibuja" : ""}`} ref={caja} onPointerMove={(e) => mover(e.clientX)} onPointerDown={(e) => mover(e.clientX)} onPointerLeave={() => setDia(null)}>
      <svg role="img" aria-label={`Porcentaje que compró en 14 días: con el agente ${pct(impacto.tasaAgente)}, sin contactar ${pct(impacto.tasaControl)}`}>
        {[0, 0.05, 0.1, 0.15].map((v) => <g key={v}><line x1={izq} x2={der} y1={y(v)} y2={y(v)} stroke="var(--linea)" /><text x={izq - 8} y={y(v) + 4} textAnchor="end">{v * 100}%</text></g>)}
        {[1, 7, 14].map((d) => <text key={d} x={x(d)} y={alto - 6} textAnchor={d === 14 ? "end" : "middle"}>{d === 1 ? "día 1" : d}</text>)}
        <defs><linearGradient id="extra" x1="0" x2="1"><stop offset="0" stopColor="var(--serie-a)" stopOpacity=".04" /><stop offset="1" stopColor="var(--serie-a)" stopOpacity=".22" /></linearGradient></defs>
        <path d={`M${curva(puntos(A))}L${curva(puntos(B).reverse())}Z`} fill="url(#extra)" className="area" />
        <path className="trazo" pathLength={1} d={`M${curva(puntos(B))}`} fill="none" stroke="var(--serie-b)" strokeWidth="2.5" strokeLinecap="round" />
        <path className="trazo" pathLength={1} d={`M${curva(puntos(A))}`} fill="none" stroke="var(--serie-a)" strokeWidth="2.5" strokeLinecap="round" />
        {dia === null && [A, B].map((g, i) => <circle key={i} className="final" cx={x(14)} cy={y(fin(g.dias) / g.personas)} r="4.5" fill={i ? "var(--serie-b)" : "var(--serie-a)"} stroke="light-dark(#fff,#12242e)" strokeWidth="2" />)}
        <text className="directa" x={der} y={y(impacto.tasaAgente) - 14} textAnchor="end">Con el agente {pct(impacto.tasaAgente)}</text>
        <text className="directa" x={der} y={y(impacto.tasaControl) + (ancho < 480 ? 46 : 28)} textAnchor="end">Sin contactar {pct(impacto.tasaControl)}</text>
        {dia !== null && <>
          <line x1={x(dia)} x2={x(dia)} y1={arriba} y2={abajo} stroke="var(--suave)" strokeDasharray="3 4" />
          {[A, B].map((g, i) => <circle key={i} cx={x(dia)} cy={y(g.dias[dia] / g.personas)} r="5" fill={i ? "var(--serie-b)" : "var(--serie-a)"} stroke="light-dark(#fff,#12242e)" strokeWidth="2" />)}
        </>}
      </svg>
      {dia !== null && (
        <div className="globo" style={{ transform: `translateX(${x(dia)}px) translateX(${dia > 7 ? "calc(-100% - 14px)" : "14px"})` }}>
          <b>Día {dia}</b><br />
          <i className="punto" style={{ background: "var(--serie-a)" }} />Con el agente {pct(A.dias[dia] / A.personas)}<br />
          <i className="punto" style={{ background: "var(--serie-b)" }} />Sin contactar {pct(B.dias[dia] / B.personas)}
        </div>
      )}
    </div>
  );
}

export function Pendientes() {
  const { esperan, chats, elegirChat, conexiones } = useEstado(), lista = useAcomodo<HTMLUListElement>();
  const cuantos = esperan.solicitudes.length + esperan.chats.length;
  return (
    <section className="vidrio panel">
      <Titulo t={cuantos ? "Te necesita para esto" : "No te necesita ahora"} nota={cuantos ? undefined : conexiones.real && !conexiones.puertas.some((p) => p.encendida && p.id !== "shopify") ? "Cuando algo requiera tu decisión, aparece aquí." : "Todo lo demás lo está resolviendo el agente."}>{!!cuantos && <span className="cuenta">{cuantos}</span>}</Titulo>
      <ul className="lista" ref={lista}>
        {esperan.solicitudes.slice(0, 3).map((s) => <li key={s.id}><Decision s={s} nombre={chats.find((c) => c.id === s.conversacionId)?.nombre} /></li>)}
        {esperan.chats.slice(0, 3).map((c) => (
          <li key={c.id} className="fila"><Cara nombre={c.nombre} canal={c.canal} /><div className="crece"><h3>{c.nombre}</h3><small>{c.motivo ?? "Espera tu respuesta"}</small></div>
            <button className="boton" aria-label={`Abrir la conversación con ${c.nombre}`} onClick={() => elegirChat(c.id)}>Abrir</button></li>
        ))}
      </ul>
      {(esperan.solicitudes.length > 3 || esperan.chats.length > 3) && <button className="boton mas" onClick={() => elegirChat(esperan.chats[0]?.id ?? esperan.solicitudes[0].conversacionId)}>Ver las {cuantos} en Conversaciones</button>}
    </section>
  );
}

const ICONO = { venta: ShoppingBag, aviso: BellRing, cuidado: ShieldCheck, freno: Hand };

function Cifras({ x }: { x: Experimento }) {
  const { vistaTienda: { recorridos }, ir } = useEstado(), impacto = medir(x);
  const vivos = recorridos.filter((r) => ETAPAS.find((e) => e.id === r.etapa)?.antes);
  return (
    <dl className="vidrio cifras">
      <div><dt>Ganancia extra</dt><dd><Numero id="ganancia" n={impacto.beneficio} f={pesos} /></dd><small>Ya descontados los costos</small></div>
      <div><dt>Terminan su compra</dt><dd><Numero id="terminan" n={impacto.tasaAgente} f={pct} /></dd><small>Sin el agente, {pct(impacto.tasaControl)}</small></div>
      <div><dt>Certeza del resultado</dt><dd>{impacto.concluyente ? "Alta" : "Faltan datos"}</dd><small>Comparado con quienes no recibieron nada</small></div>
      <div><dt>Por recuperar ahora</dt><dd><Numero id="recuperar" n={vivos.reduce((s, r) => s + r.total, 0)} f={pesos} /></dd><small><button className="enlace" style={{ minHeight: 0 }} onClick={() => ir("acciones", "carritos")}>{vivos.length} compras a medias</button></small></div>
    </dl>
  );
}

function Resultados({ x }: { x: Experimento }) {
  const A = x.agente, B = x.control, impacto = medir(x);
  return (
    <section className="vidrio panel">
      <Titulo t="Carritos abandonados que terminaron en compra" nota="Últimos 60 días. A 1 de cada 5 personas, elegidas al azar, no se les escribió: así se ve la diferencia real." />
      <Grafico x={x} />
      <details style={{ marginTop: 12 }}>
        <summary>Ver los datos</summary>
        <div className="tabla"><table>
          <thead><tr><th>Grupo</th><th>Personas</th><th>Compraron</th><th>Tasa</th></tr></thead>
          <tbody>
            <tr><td>Con el agente</td><td>{pesos(A.personas).slice(1)}</td><td>{fin(A.dias)}</td><td>{pct(impacto.tasaAgente)}</td></tr>
            <tr><td>Sin contactar</td><td>{B.personas}</td><td>{fin(B.dias)}</td><td>{pct(impacto.tasaControl)}</td></tr>
          </tbody>
        </table></div>
        <p className="nota" style={{ marginTop: 12 }}>Con 95% de confianza, la mejora está entre {numero(impacto.minimo * 100)} y {numero(impacto.maximo * 100)} puntos. La ganancia usa un margen de {pesos(x.margenPorPedido)} por pedido y resta {pesos(x.costos)} en mensajes y descuentos.</p>
      </details>
    </section>
  );
}

/** Sin datos de verdad no se muestra un resultado: se dice qué hay hoy y qué falta para medir. */
function PorMedir() {
  const { vistaTienda: { recorridos, anonimos }, ir, config } = useEstado();
  return (
    <section className="vidrio panel">
      <Titulo t="Tus clientes ahora" />
      <div className="etapas ocho">
        {ETAPAS.map((e) => {
          const g = recorridos.filter((r) => r.etapa === e.id), sin = e.id === "carrito" || e.id === "checkout" ? anonimos[e.id] : 0, mal = g.filter((r) => r.alerta).length;
          return <button key={e.id} className="etapa" onClick={() => ir("clientes")}><b>{g.length + sin}</b><span>{e.nombre}</span>{!!mal && <span className="riesgo">{mal} con problemas</span>}</button>;
        })}
      </div>
      <p className="nota mas">Las ventas que consiga el agente aparecerán aquí cuando haya datos reales. A 1 de cada {Math.round(100 / Math.max(1, config.grupoControl))} personas no se le escribe: así se sabe cuánto vendió de verdad y cuánto se habría vendido igual.</p>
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
      <Titulo t="Para encenderlo falta" />
      <ul className="lista">
        {datos.map((d) => <li key={d.tema} className="crece"><h3>{d.nombre}</h3><small>El agente te pregunta cada vez</small></li>)}
        {!!costos && <li className="crece"><h3>Costo de {costos === 1 ? "1 producto" : `${costos} productos`}</h3><small>Sin eso no ofrece descuentos</small></li>}
      </ul>
      {!!datos.length && <button className="boton fuerte mas" onClick={() => ir("agente", "sabe")}>Completar</button>}
    </section>
  );
}

export function Inicio() {
  const { actividad, reloj, esperan, conexiones } = useEstado(), izquierda = useAcomodo<HTMLDivElement>(), derecha = useAcomodo<HTMLDivElement>();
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
      {x && <Cifras x={x} />}
      <div className="dos primero-lo-tuyo">
        <div className="columna" ref={izquierda}>
          {x ? <Resultados x={x} /> : <PorMedir />}
          <section className="vidrio panel">
            <Titulo t="Lo último que hizo" />
            <ul className="lista actividad">
              {!actividad.length && <li>Todavía nada.</li>}
              {actividad.slice(0, 8).map((a, i) => {
                const I = ICONO[a.tipo];
                return <li key={`${a.cuando}${i}${a.texto}`} className="fila"><span className={`icono ${a.tipo}`}><I size={18} /></span><span className="crece">{a.texto}</span><small>{cuando(a.cuando, reloj).replace("hoy ", "")}</small></li>;
              })}
            </ul>
          </section>
        </div>
        <div className="columna" ref={derecha}>
          <Pendientes /><Atrasos />
          <Faltan />
        </div>
      </div>
    </>
  );
}
