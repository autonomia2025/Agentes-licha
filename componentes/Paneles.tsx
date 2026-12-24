"use client";
import { Check, X } from "lucide-react";
import { CONEXIONES, HABILIDADES, PRODUCTOS } from "../lib/datos.ts";
import { descuentoPosible, margenTras } from "../lib/politicas.ts";
import type { Autonomia, Tono } from "../lib/tipos.ts";
import { Equipo } from "./Equipo.tsx";
import { useEstado } from "./estado.tsx";
import { Interruptor, Segmento } from "./piezas.tsx";

export function Mejoras() {
  const { mejoras, aplicarMejora, avisar } = useEstado();
  return (
    <>
      <header className="cabeza"><div>
        <h1>Tus clientes ya te dijeron qué arreglar</h1>
        <p>El agente junta las dudas que se repiten y te propone el cambio ya redactado. La mejor pregunta es la que nadie tiene que hacer.</p>
      </div></header>
      {mejoras.map((m) => (
        <section key={m.id} className="vidrio panel pila">
          <div className="fila entre envuelve"><h2>{m.titulo}</h2><small>{m.veces} personas · {m.efecto.toLowerCase()}</small></div>
          <blockquote>“{m.cita}”</blockquote>
          <div className="compara"><p><small>Hoy dice</small><br />{m.antes}</p><p><small>Propuesta</small><br />{m.despues}</p></div>
          <div>
            {m.aplicada ? <span className="ficha bien" style={{ minHeight: 44 }}><Check size={17} />Aprobada. Se publicará al conectar la tienda.</span>
              : <button className="boton fuerte" onClick={() => { aplicarMejora(m.id, true); avisar("Mejora aprobada", () => aplicarMejora(m.id, false)); }}>Aprobar cambio</button>}
          </div>
        </section>
      ))}
    </>
  );
}

const FRASES: Record<Tono, string> = {
  cercano: "¡Hola! Si te gusta suave, el Huila te va a encantar. ¿En qué lo preparas?",
  formal: "Buenos días. Para un perfil suave le sugiero el Huila. ¿Qué método de preparación utiliza?",
  experto: "Para una taza limpia y floral, Huila en V60 con molienda media. ¿Usas filtro?",
};
const AUTONOMIA: Record<Autonomia, string> = {
  supervisado: "Consulta y propone. Tú confirmas cada acción.",
  controlado: "Actúa solo. Te pregunta si hay que tocar un pedido, devolver dinero o salirse de las reglas.",
  avanzado: "También cancela o corrige pedidos sin despachar, y devuelve dinero si está dentro del plazo.",
};

export function Agente() {
  const { config: c, cambiar, ir, saber, olvidar } = useEstado();
  const rebajables = PRODUCTOS.map((p) => ({ p, d: descuentoPosible(p, c) }));
  const slider = (id: "descuentoMax" | "margenMinimo" | "maxMensajesSemana", nombre: string, min: number, max: number, sufijo: string) => (
    <div>
      <div className="fila entre"><label htmlFor={id}>{nombre}</label><b>{c[id]}{sufijo}</b></div>
      <input id={id} type="range" min={min} max={max} value={c[id]} onChange={(e) => cambiar({ [id]: Number(e.target.value) })} style={{ ["--v" as string]: `${((c[id] - min) / (max - min)) * 100}%` }} />
    </div>
  );
  return (
    <>
      <header className="cabeza">
        <div><h1>Enséñale a trabajar</h1><p>Como a alguien que entra a tu equipo: cómo habla, qué puede hacer y hasta dónde.</p></div>
        <button className="boton fuerte" onClick={() => ir("tienda")}>Probarlo en la tienda</button>
      </header>
      <div className="iguales">
        <div className="pila" style={{ gap: 20 }}>
          <section className="vidrio panel pila">
            <h2>Cómo habla</h2>
            <Segmento nombre="Tono" valor={c.tono} alCambiar={(tono) => cambiar({ tono })} opciones={[["cercano", "Cercano"], ["formal", "Formal"], ["experto", "Experto"]]} />
            <div className="globito agente" key={c.tono} style={{ alignSelf: "start", maxWidth: "100%" }}>{FRASES[c.tono]}</div>
          </section>
          <section className="vidrio panel pila">
            <h2>Cuánto decide solo</h2>
            <Segmento nombre="Autonomía" valor={c.autonomia} alCambiar={(autonomia) => cambiar({ autonomia })} opciones={[["supervisado", "Supervisado"], ["controlado", "Con límites"], ["avanzado", "Avanzado"]]} />
            <p className="nota">{AUTONOMIA[c.autonomia]}</p>
          </section>
          <section className="vidrio panel pila">
            <h2>Sus límites</h2>
            {slider("descuentoMax", "Descuento máximo", 0, 30, "%")}
            {slider("margenMinimo", "Margen que siempre debe quedar", 10, 50, "%")}
            {slider("maxMensajesSemana", "Mensajes de venta por persona a la semana", 0, 5, "")}
            <div>
              <h3>Lo que de verdad podría rebajar</h3>
              <div className="tabla" style={{ marginTop: 8 }}><table><tbody>
                {rebajables.map(({ p, d }) => <tr key={p.id}><td>{p.nombre}</td><td>{d ? `hasta ${d}%` : "nada"}</td><td>{Math.round(margenTras(p, d))}% de margen</td></tr>)}
              </tbody></table></div>
            </div>
          </section>
        </div>
        <div className="pila" style={{ gap: 20 }}>
          <Equipo />
          <section className="vidrio panel">
            <h2>Qué sabe hacer</h2>
            <ul className="lista" style={{ marginTop: 14 }}>
              {HABILIDADES.map((h) => (
                <li key={h.id} className="fila"><div className="crece"><h3>{h.nombre}</h3><small>{h.detalle}</small></div>
                  <Interruptor id={`h-${h.id}`} nombre={h.nombre} activo={c.habilidades[h.id]} alCambiar={(v) => cambiar({ habilidades: { ...c.habilidades, [h.id]: v } })} /></li>
              ))}
            </ul>
          </section>
          <section className="vidrio panel">
            <h2>Lo que le enseñaste</h2>
            {!saber.length && <p className="nota" style={{ marginTop: 8 }}>Cuando respondas una duda en Conversaciones, puedes dejarla guardada aquí para la próxima vez.</p>}
            <ul className="lista" style={{ marginTop: 14 }}>
              {saber.map((s) => <li key={s.id} className="fila"><div className="crece"><h3>{s.pregunta}</h3><small>{s.respuesta}</small></div><button className="boton redondo" aria-label={`Olvidar: ${s.pregunta}`} onClick={() => olvidar(s.id)}><X size={18} /></button></li>)}
            </ul>
          </section>
          <section className="vidrio panel">
            <h2>Conexiones</h2>
            <ul className="lista" style={{ marginTop: 14 }}>
              {CONEXIONES.map((x) => <li key={x.nombre} className="fila entre"><div className="crece"><h3>{x.nombre}</h3><small>{x.detalle}</small></div><small>{x.estado}</small></li>)}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}
