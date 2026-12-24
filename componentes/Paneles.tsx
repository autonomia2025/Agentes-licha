"use client";
import { Check, Clock, Hand, PackageCheck, RefreshCw, TriangleAlert, Truck } from "lucide-react";
import { CLIENTES, CONEXIONES, HABILIDADES, OPORTUNIDADES, PEDIDOS, pesos, producto, PRODUCTOS, type EstadoPedido } from "../lib/datos.ts";
import { decidir, descuentoPosible, margenTras } from "../lib/politicas.ts";
import type { Autonomia, Tono } from "../lib/tipos.ts";
import { useEstado } from "./estado.tsx";
import { Cara, Dibujo, Interruptor, Segmento } from "./piezas.tsx";

export function Ventas() {
  const { config, ir } = useEstado();
  const filas = OPORTUNIDADES.map((o) => {
    const p = producto(o.productoId);
    return { ...o, p, d: decidir("mensaje_comercial", o.contexto, config), desc: o.usaDescuento ? descuentoPosible(p, config) : 0 };
  });
  const escribe = filas.filter((f) => f.d.resultado === "permitir").length;
  return (
    <>
      <header className="cabeza"><div>
        <h1>{filas.length} carritos abiertos, {escribe === 1 ? "1 mensaje" : `${escribe} mensajes`}</h1>
        <p>El agente entiende por qué no compraron y escribe solo cuando ayuda. No molestar también es vender.</p>
      </div></header>
      <section className="vidrio panel">
        <ul className="lista">
          {filas.map((f) => (
            <li key={f.id} className="oportunidad">
              <span className="muestra"><Dibujo p={f.p} /></span>
              <div>
                <h3>{f.nombre} · {f.p.nombre}</h3>
                <p>{f.motivo}</p>
                <small>{f.pista}</small>
              </div>
              <div>
                {f.d.resultado === "permitir" ? <span className="ficha bien"><Check size={16} />Escribe por {f.canal === "Correo" ? "correo" : f.canal}</span>
                  : f.d.resultado === "aprobar" ? <span className="ficha acento"><Clock size={16} />Espera tu confirmación</span>
                  : <span className="ficha alerta"><Hand size={16} />No escribe</span>}
                <p>{f.d.resultado === "rechazar" ? f.d.motivo : f.usaDescuento && !f.desc ? "Destacar el sabor: no queda margen para rebajar" : f.plan}</p>
                {f.usaDescuento && f.desc > 0 && f.d.resultado !== "rechazar" && <small>{f.desc}% de descuento, queda {Math.round(margenTras(f.p, f.desc))}% de margen</small>}
              </div>
            </li>
          ))}
        </ul>
      </section>
      <p className="nota" style={{ padding: "0 6px" }}>Estas decisiones cambian al instante según tus límites. <button style={{ textDecoration: "underline", minHeight: 44 }} onClick={() => ir("agente")}>Ajustar los límites</button></p>
    </>
  );
}

const PEDIDO: Record<EstadoPedido, [string, string, typeof Truck]> = {
  preparando: ["Preparando", "quieta", Clock], camino: ["En camino", "quieta", Truck], atrasado: ["Atrasado", "alerta", TriangleAlert],
  entregado: ["Entregado", "bien", PackageCheck], cambio: ["Cambio", "acento", RefreshCw],
};
export function Pedidos() {
  return (
    <>
      <header className="cabeza"><div>
        <h1>1 atraso, y la clienta ya lo sabe</h1>
        <p>Cuando un despacho falla, el agente avisa primero y propone una solución.</p>
      </div></header>
      <section className="vidrio panel"><ul className="lista">
        {PEDIDOS.map((p) => {
          const [t, c, I] = PEDIDO[p.estado];
          return (
            <li key={p.id} className="pedido">
              <div><h3>{p.nombre}</h3><small>Pedido {p.id}</small></div>
              <span className={`ficha ${c}`}><I size={17} />{t}</span>
              <div><p>{p.detalle}</p><small>{p.accion}</small></div>
              <b>{pesos(p.total)}</b>
            </li>
          );
        })}
      </ul></section>
    </>
  );
}

export function Clientes() {
  const { config } = useEstado();
  return (
    <>
      <header className="cabeza"><div>
        <h1>A Daniela se le acaba el café mañana</h1>
        <p>Con el ritmo de compra de cada persona, el agente sabe cuándo escribir y cuándo esperar.</p>
      </div></header>
      <section className="vidrio panel"><ul className="lista">
        {CLIENTES.map((c) => (
          <li key={c.nombre} className="persona">
            <Cara nombre={c.nombre} />
            <div><h3>{c.nombre}</h3><small>{c.compras} compras · {pesos(c.gastado)}</small></div>
            <div>
              <div className="fila entre"><span>{c.producto}</span><small>{c.quedan === 1 ? "Queda 1 día" : `Quedan ${c.quedan} días`}</small></div>
              <div className="barra" style={{ marginTop: 6 }}><i className={c.quedan <= 5 ? "pronto" : ""} style={{ width: `${Math.max(3, (c.quedan / c.cada) * 100)}%` }} /></div>
            </div>
            <small style={{ minWidth: 170 }}>{!config.habilidades.recompra ? "Recompra apagada" : c.animo.includes("cambio") ? "Espera a cerrar el cambio" : c.quedan <= 5 ? "Le escribe hoy" : c.animo}</small>
          </li>
        ))}
      </ul></section>
    </>
  );
}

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
  controlado: "Actúa solo. Te pregunta si hay que devolver dinero o salirse de las reglas.",
  avanzado: "También devuelve dinero, si está dentro del plazo.",
};

export function Agente() {
  const { config: c, cambiar, ir } = useEstado();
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
