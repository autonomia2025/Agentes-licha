"use client";
import { useState } from "react";
import { Check, Clock, Hand, PackageCheck, Pause, Search, Send, TriangleAlert, Truck, Undo2 } from "lucide-react";
import { enChile } from "../lib/calendario.ts";
import { pesos, producto } from "../lib/datos.ts";
import { evaluar, flujo, pasosDe, type Estado } from "../lib/seguimientos.ts";
import { ETAPAS, type Etapa, type Recorrido } from "../lib/tienda.ts";
import { useEstado } from "./estado.tsx";
import { Guia, Numero, useAcomodo } from "./movimiento.tsx";
import { Cara, Dibujo, Segmento, Titulo } from "./piezas.tsx";

const corto = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const hora = new Intl.DateTimeFormat("es-CL", { timeZone: "America/Santiago", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export const cuando = (t: number, ahora: number) => (enChile(t).fecha === enChile(ahora).fecha ? `hoy ${hora.format(t)}` : corto.format(t));
function hace(t: number, ahora: number) {
  const h = Math.max(0, (ahora - t) / 3_600_000);
  if (h < 1) return `hace ${Math.max(1, Math.round(h * 60))} min`;
  if (h < 24) return `hace ${Math.round(h)} h`;
  const d = Math.round(h / 24);
  return d === 1 ? "hace 1 día" : `hace ${d} días`;
}

export const SENAL: Record<Estado["tipo"], [string, string, typeof Check]> = {
  espera: ["Programado", "quieta", Clock], listo: ["Listo para enviar", "bien", Send], aprobar: ["Espera tu aprobación", "acento", Clock],
  pausado: ["Lo llevas tú", "quieta", Pause], detenido: ["No escribe", "alerta", Hand], terminado: ["Terminado", "bien", Check],
};
const nombreEtapa = (e: Etapa) => ETAPAS.find((x) => x.id === e)?.nombre ?? "Cancelado";
const cosa = (r: Recorrido) => producto(r.productoId).nombre + (r.mas > 0 ? ` y ${r.mas} más` : "");

function Problema({ r }: { r: Recorrido }) {
  const { tomarAlerta } = useEstado();
  if (!r.alerta) return null;
  return (
    <div className="caja">
      <p className="alarma"><TriangleAlert size={17} />{r.alerta.texto}</p>
      <p style={{ margin: "4px 0 14px" }}>{r.alerta.consejo}</p>
      {r.alerta.vista ? <small>Lo está viendo {r.alerta.vista}</small> : <button className="boton fuerte" onClick={() => tomarAlerta(r.id, r.alerta!.tipo)}>Me encargo yo</button>}
    </div>
  );
}

function Avance({ p }: { p: { van: number; de: number } }) {
  return <div className="barra"><i className={p.van >= p.de - 3 ? "pronto" : ""} style={{ width: `${Math.min(100, Math.max(4, (p.van / p.de) * 100))}%` }} /></div>;
}

function Detalle({ r }: { r: Recorrido }) {
  const { casos, reloj, config, apagados, salida, elegirCaso, envios } = useEstado();
  const suyos = casos.filter((c) => c.personaId === r.personaId).map((c) => ({ c, e: evaluar(c, reloj, config, { apagados, todos: casos, salida }) }))
    .filter((x) => x.e.tipo !== "terminado").sort((a, b) => a.c.inicio - b.c.inicio).slice(0, 3);
  const mios = new Set(casos.filter((c) => c.personaId === r.personaId).map((c) => c.id));
  const ultimo = envios.filter((e) => mios.has(e.clave.split(":")[0])).at(-1);
  const final = r.etapa === "entregado" || r.etapa === "cancelado";
  return (
    <>
      <div className="fila"><Cara nombre={r.nombre} /><div className="crece"><h2>{r.nombre}</h2><small>{r.numero ? `Pedido ${r.numero} · ` : ""}{cosa(r)} · {pesos(r.total)}</small></div></div>
      <Problema r={r} />
      {r.plazo && (
        <div className="dias"><div className="fila entre"><small>Días hábiles desde el pago</small><b>{r.plazo.van} de {r.plazo.de}</b></div><Avance p={r.plazo} /></div>
      )}
      <ol className="linea">{r.pasos.map((p, i) => { const ahora = i === r.pasos.length - 1 && !final; return <li key={i}><span className={`nudo ${ahora ? "ahora" : "si"}`}>{ahora ? <i className="punto" style={{ margin: 0, background: "currentColor" }} /> : <Check size={13} strokeWidth={2.6} />}</span>{p.texto}<small>{cuando(p.cuando, reloj)}</small></li>; })}</ol>
      {r.seguimiento && <small>Seguimiento: {r.url ? <a href={r.url} target="_blank" rel="noreferrer">{r.seguimiento}</a> : r.seguimiento}</small>}
      <div>
        <h3 className="sub">Qué hace el agente</h3>
        {!suyos.length && <p className="nota">Nada pendiente con esta persona.</p>}
        <ul className="lista">
          {suyos.map(({ c, e }) => {
            const [t, color, I] = SENAL[e.tipo];
            return (
              <li key={c.id}><button className="fila entre todo" onClick={() => elegirCaso(c.id)}>
                <span><b>{flujo(c.flujo).nombre}</b><br /><small>{"motivo" in e ? e.motivo : e.tipo === "espera" ? `Escribe ${cuando(e.cuando, reloj)}` : pasosDe(c.flujo, config)[e.paso].objetivo}</small></span>
                <span className={`ficha ${color}`}><I size={14} />{t}</span>
              </button></li>
            );
          })}
        </ul>
        {ultimo && <div style={{ marginTop: 12 }}><div className="globito agente ancho">{ultimo.texto}</div><small style={{ display: "block", marginTop: 6 }}>Último mensaje, {cuando(ultimo.cuando, reloj)}</small></div>}
      </div>
    </>
  );
}

export function Clientes() {
  const { vistaTienda: { recorridos, anonimos }, reloj } = useEstado();
  const [etapa, setEtapa] = useState<Etapa>("checkout"); const gente = useAcomodo<HTMLDivElement>();
  const [id, setId] = useState("");
  const [buscar, setBuscar] = useState("");
  const [todo, setTodo] = useState(false);
  const b = buscar.trim().toLowerCase();
  const lista = recorridos.filter((r) => (b ? `${r.nombre} ${r.numero ?? ""}`.toLowerCase().includes(b) : r.etapa === etapa))
    .sort((x, y) => Number(!!y.alerta) - Number(!!x.alerta) || y.cuando - x.cuando);
  const r = lista.find((x) => x.id === id) ?? lista[0];
  const anon = etapa === "carrito" || etapa === "checkout" ? anonimos[etapa] : 0;
  const tablero = (antes: boolean) => (
    <div className={`etapas ${antes ? "tres" : ""}`} style={{ ["--n" as string]: antes ? 3 : 5 }}>
      {ETAPAS.filter((e) => e.antes === antes).map((e) => {
        const g = recorridos.filter((x) => x.etapa === e.id), mal = g.filter((x) => x.alerta).length;
        const sin = e.id === "carrito" || e.id === "checkout" ? anonimos[e.id] : 0;
        return (
          <button key={e.id} className="etapa" aria-pressed={!b && etapa === e.id} onClick={() => { setEtapa(e.id); setBuscar(""); setTodo(false); setId(""); }}>
            <b>{g.length + sin}</b><span>{e.nombre}</span>
            {mal ? <span className="riesgo">{mal === 1 ? "1 con problemas" : `${mal} con problemas`}</span> : <small>{sin ? `${sin} sin contacto` : e.nota}</small>}
          </button>
        );
      })}
    </div>
  );
  return (
    <>
      <header className="cabeza">
        <div><h1>En qué va cada cliente</h1><p>Toca una etapa para ver quién está ahí y qué está haciendo el agente.</p></div>
        <label className="buscador"><span className="solo-lector">Buscar</span><Search size={18} /><input className="dato" value={buscar} placeholder="Buscar nombre o pedido" onChange={(e) => setBuscar(e.target.value)} autoComplete="off" /></label>
      </header>
      <section className="vidrio embudo"><div><h2 className="sub">Antes de pagar</h2>{tablero(true)}</div><div><h2 className="sub">Después de pagar</h2>{tablero(false)}</div></section>
      <div className="dos">
        <section className="vidrio panel">
          <Titulo t={b ? `Resultados para “${buscar.trim()}”` : nombreEtapa(etapa)} nota={!lista.length && (b ? "Nadie coincide con esa búsqueda." : anon ? "Nadie dejó sus datos todavía." : "No hay nadie en esta etapa.")} />
          <div className="casos" ref={gente}>
            <Guia />
            {lista.slice(0, todo ? undefined : 8).map((x) => (
              <button key={x.id} aria-pressed={x === r} onClick={() => setId(x.id)}>
                <span className="muestra"><Dibujo p={producto(x.productoId)} /></span>
                <span className="crece"><b>{x.nombre}</b><small>{cosa(x)} · {pesos(x.total)}</small></span>
                <span className="der">{x.alerta ? <span className="ficha alerta"><TriangleAlert size={14} />{x.alerta.vista ? "En revisión" : "Revisar"}</span> : b ? <span className="ficha lisa">{nombreEtapa(x.etapa)}</span> : null}<small>{hace(x.cuando, reloj)}</small></span>
              </button>
            ))}
          </div>
          {!todo && lista.length > 8 && <button className="boton mas" onClick={() => setTodo(true)}>Ver los {lista.length}</button>}
          {!b && anon > 0 && <p className="nota mas">{anon === 1 ? "Otra persona llegó hasta aquí sin dejar" : `Otras ${anon} personas llegaron hasta aquí sin dejar`} su correo ni teléfono. No se les puede escribir.</p>}
        </section>
        {r && <section className="vidrio panel"><div className="pila cambia" key={r.id}><Detalle r={r} /></div></section>}
      </div>
    </>
  );
}

type Grupo = "problemas" | "curso" | "terminados";
export function Pedidos() {
  const filas = useAcomodo<HTMLUListElement>();
  const { vistaTienda: { recorridos }, tomarAlerta, reloj } = useEstado();
  const pedidos = recorridos.filter((r) => r.numero);
  const grupos: Record<Grupo, Recorrido[]> = {
    problemas: pedidos.filter((r) => r.alerta).sort((a, b) => Number(!!a.alerta!.vista) - Number(!!b.alerta!.vista) || (b.plazo?.van ?? 0) - (a.plazo?.van ?? 0)),
    curso: pedidos.filter((r) => !["entregado", "cancelado"].includes(r.etapa)), terminados: pedidos.filter((r) => ["entregado", "cancelado"].includes(r.etapa)),
  };
  const [g, setG] = useState<Grupo>(grupos.problemas.length ? "problemas" : "curso");
  const [todo, setTodo] = useState(false);
  const mal = grupos.problemas.length;
  return (
    <>
      <header className="cabeza">
        <div>
          <h1>{mal === 0 ? "Todos los pedidos van bien" : mal === 1 ? "1 pedido necesita atención" : `${mal} pedidos necesitan atención`}</h1>
          <p>Cada pedido se compara con sus plazos, para enterarte del atraso antes de que reclamen.</p>
        </div>
        <Segmento nombre="Ver pedidos" valor={g} alCambiar={(v) => { setG(v); setTodo(false); }} opciones={[["problemas", "Con problemas"], ["curso", "En curso"], ["terminados", "Terminados"]]} />
      </header>
      <section className="vidrio panel">
        {!grupos[g].length && <p>{g === "problemas" ? "Ningún atraso por ahora." : "No hay pedidos aquí."}</p>}
        <ul className="lista" ref={filas}>
          {grupos[g].slice(0, todo ? undefined : 12).map((r) => {
            const I = r.etapa === "entregado" ? PackageCheck : r.etapa === "cancelado" ? Undo2 : r.etapa === "preparando" || r.etapa === "por_pagar" ? Clock : Truck;
            return (
              <li key={r.id} className="renglon pedido">
                <div className="fila"><Cara nombre={r.nombre} /><div className="crece"><h3>{r.nombre}</h3><small>Pedido {r.numero} · {pesos(r.total)}</small></div></div>
                <div><span className={`ficha ${r.etapa === "entregado" ? "bien" : ""}`}><I size={14} />{nombreEtapa(r.etapa)}</span></div>
                {r.alerta ? <div><p className="alarma">{r.alerta.texto}</p><small>{r.alerta.consejo}</small></div>
                  : <div className="dias"><span>{r.pasos.at(-1)?.texto}</span>{r.plazo && !["entregado", "cancelado"].includes(r.etapa) ? <><Avance p={r.plazo} /><small>{r.plazo.van} de {r.plazo.de} días hábiles</small></> : <small>{r.etapa === "por_pagar" ? "Falta el pago" : "Cerrado"}</small>}</div>}
                {r.alerta && !r.alerta.vista ? <button className="boton" onClick={() => tomarAlerta(r.id, r.alerta!.tipo)}>Me encargo yo</button> : <small>{r.alerta ? `Lo está viendo ${r.alerta.vista}` : hace(r.cuando, reloj)}</small>}
              </li>
            );
          })}
        </ul>
        {!todo && grupos[g].length > 12 && <button className="boton mas" onClick={() => setTodo(true)}>Ver los {grupos[g].length}</button>}
      </section>
      <p className="nota al-pie">Los plazos son provisorios: 18 días hábiles en total, 2 para despachar y 7 sin movimientos. Se ajustan cuando el dueño confirme los suyos.</p>
    </>
  );
}

export function Atrasos() {
  const { vistaTienda: { recorridos }, ir } = useEstado();
  const l = recorridos.filter((r) => r.alerta && !r.alerta.vista).sort((a, b) => (b.plazo?.van ?? 0) - (a.plazo?.van ?? 0));
  if (!l.length) return null;
  return (
    <section className="vidrio panel">
      <Titulo t={l.length === 1 ? "1 pedido con problemas" : `${l.length} pedidos con problemas`}><button className="boton" onClick={() => ir("pedidos")}>Ver todos</button></Titulo>
      <ul className="lista">{l.slice(0, 3).map((r) => <li key={r.id} className="fila"><Cara nombre={r.nombre} /><div className="crece"><h3>{r.nombre}</h3><small>{r.alerta!.texto}</small></div><small>{r.numero}</small></li>)}</ul>
    </section>
  );
}

export function Carritos() {
  const { vistaTienda: { recorridos, anonimos }, casos, reloj, config, apagados, salida, ir, elegirCaso } = useEstado();
  const filas = recorridos.filter((r) => ETAPAS.find((e) => e.id === r.etapa)?.antes).map((r) => {
    const c = casos.find((x) => x.referencia === r.id && ["carrito", "checkout", "pago"].includes(x.flujo) && !x.cerrado);
    return { r, c, e: c && evaluar(c, reloj, config, { apagados, todos: casos, salida }) };
  });
  const total = filas.reduce((s, f) => s + f.r.total, 0), sin = anonimos.carrito + anonimos.checkout;
  return (
    <>
      <dl className="vidrio cifras tres" style={{ ["--n" as string]: 3 }}>
        <div><dt>Por recuperar</dt><dd><Numero id="carritos" n={total} f={pesos} /></dd><small>En los últimos 7 días</small></div>
        <div><dt>Se les puede escribir</dt><dd><Numero id="escribibles" n={filas.length} f={(n) => String(Math.round(n))} /></dd><small>Dejaron correo o teléfono</small></div>
        <div><dt>Sin contacto</dt><dd><Numero id="sin-contacto" n={sin} f={(n) => String(Math.round(n))} /></dd><small>Se fueron antes de dejar sus datos</small></div>
      </dl>
      <section className="vidrio panel">
        <Titulo t="Compras a medias" nota="Qué dejó cada persona y cuándo le escribe el agente."><button className="boton" onClick={() => ir("acciones", "flujos")}>Cambiar tiempos</button></Titulo>
        {!filas.length && <p className="nota">No hay carritos con contacto.</p>}
        <ul className="lista">
          {filas.map(({ r, c, e }) => {
            const [t, color, I] = e ? SENAL[e.tipo] : SENAL.detenido;
            return (
              <li key={r.id} className="renglon carrito">
                <div className="fila"><span className="muestra"><Dibujo p={producto(r.productoId)} /></span><div className="crece"><h3>{r.nombre}</h3><small>{cosa(r)} · {hace(r.cuando, reloj)}</small></div></div>
                <div><span className="monto">{pesos(r.total)}</span></div>
                <div className="sobre" style={{ gap: 5, justifyItems: "start" }}>
                  <span className={`ficha ${color}`}><I size={14} />{e?.tipo === "espera" ? cuando(e.cuando, reloj) : t}</span>
                  <small>{!e || !c ? "Sin seguimiento" : "motivo" in e ? e.motivo : e.tipo === "espera" ? `Le escribe por ${c.canal === "correo" ? "correo" : "WhatsApp"}` : pasosDe(c.flujo, config)[e.paso].objetivo}</small>
                </div>
                {c ? <button className="boton" aria-label={`Ver el seguimiento de ${r.nombre}`} onClick={() => elegirCaso(c.id)}>Ver</button> : <span />}
              </li>
            );
          })}
        </ul>
      </section>
      <p className="nota al-pie">Estas decisiones cambian al instante según tus límites. <button className="enlace" onClick={() => ir("agente", "limites")}>Ajustar los límites</button></p>
    </>
  );
}
