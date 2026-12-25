"use client";
import { ArrowRight, Check, Info, X } from "lucide-react";
import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { FRENOS, type Freno } from "../lib/agente.ts";
import { FICHA, HABILIDADES, PRODUCTOS, saludo, TIENDA } from "../lib/datos.ts";
import { avisosDe, LARGO_INDICACIONES } from "../lib/indicaciones.ts";
import { descuentoPosible, margenTras } from "../lib/politicas.ts";
import type { Autonomia, Tono } from "../lib/tipos.ts";
import { Conexiones } from "./Conexiones.tsx";
import { Equipo } from "./Equipo.tsx";
import { useEstado } from "./estado.tsx";
import { Dibujo, Interruptor, Segmento, Titulo } from "./piezas.tsx";

export function Mejoras() {
  const { mejoras, aplicarMejora, avisar, chats } = useEstado();
  const frenos = (Object.keys(FRENOS) as Freno[]).map((k) => ({ k, l: chats.filter((c) => c.freno?.motivo === k) })).filter((x) => x.l.length).sort((a, b) => b.l.length - a.l.length);
  return (
    <>
      <header className="cabeza"><div>
        {mejoras.some((m) => m.veces) ? <><h1>Tus clientes ya te dijeron qué arreglar</h1>
          <p>El agente junta las dudas que se repiten y te propone el cambio ya redactado. La mejor pregunta es la que nadie tiene que hacer.</p></>
          : <><h1>Conviene arreglar esto antes de partir</h1><p>Sale de leer tu tienda publicada. Los cambios los haces tú en Shopify. Cuando el agente converse, aquí aparecerán también las dudas que más se repiten.</p></>}
      </div></header>
      {!!frenos.length && (
        <section className="vidrio panel">
          <Titulo t="Por qué no compran" nota="Lo que contaron en las conversaciones." />
          <ul className="lista">{frenos.map(({ k, l }) => {
            const cita = l.find((c) => c.freno!.detalle)?.freno!.detalle;
            return <li key={k} className="motivo"><div><h3>{FRENOS[k]}</h3>{cita && <small>“{cita}”</small>}</div><div className="barra"><i className="pronto" style={{ width: `${(l.length / frenos[0].l.length) * 100}%` }} /></div><b>{l.length} {l.length === 1 ? "persona" : "personas"}</b></li>;
          })}</ul>
        </section>
      )}
      {mejoras.map((m) => (
        <section key={m.id} className="vidrio panel">
          <Titulo t={m.titulo} nota={m.veces ? `${m.veces} personas · ${m.efecto.toLowerCase()}` : m.efecto}>
            {m.aplicada ? <span className="ficha bien"><Check size={14} />{m.veces ? "Aprobada. Se publicará al conectar la tienda." : "Resuelto"}</span>
              : <button className="boton fuerte" onClick={() => { aplicarMejora(m.id, true); avisar(m.veces ? "Mejora aprobada" : "Marcado como resuelto", () => aplicarMejora(m.id, false)); }}>{m.veces ? "Aprobar cambio" : "Ya lo arreglé"}</button>}
          </Titulo>
          <div className="mejora">
            {m.cita && <blockquote>“{m.cita}”</blockquote>}
            <div className="compara"><div className="caja"><small>Hoy dice</small>{m.antes}</div><ArrowRight size={20} /><div className="caja"><small>Propuesta</small>{m.despues}</div></div>
          </div>
        </section>
      ))}
    </>
  );
}

const AUTONOMIA: Record<Autonomia, string> = {
  supervisado: "Consulta y propone. Tú confirmas cada acción.",
  controlado: "Actúa solo. Te pregunta si hay que tocar un pedido, devolver dinero o salirse de las reglas.",
  avanzado: "También cancela o corrige pedidos sin despachar, y devuelve dinero si está dentro del plazo.",
};

const PARTES = [["voz", "Cómo habla"], ["limites", "Límites"], ["sabe", "Qué sabe"], ["conexiones", "Conexiones"]] as const;
type Parte = (typeof PARTES)[number][0];
export function Agente() {
  const { config: c, cambiar, ir, saber, olvidar, conexiones, parte: pedida, servidor } = useEstado();
  const [parte, setParte] = useState<Parte>(() => PARTES.find(([p]) => p === pedida)?.[0] ?? "voz");
  const [borrador, setBorrador] = useState<string | null>(null);
  const real = conexiones.real;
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
        <Segmento nombre="Ver" valor={parte} alCambiar={setParte} opciones={PARTES.map(([v, t]): [Parte, string] => [v, v === "conexiones" && servidor ? "Conexiones y equipo" : t])} />
      </header>
      {parte === "voz" && (<>
        <div className="iguales">
          <section className="vidrio panel pila">
            <Titulo t="Quién atiende" nota="Con este nombre se presenta en el chat, en los correos y por WhatsApp." />
            <Vendedora />
            <div className="sobre"><h3>Tono</h3><Segmento nombre="Tono" valor={c.tono} alCambiar={(tono) => cambiar({ tono })} opciones={[["cercano", "Cercano"], ["formal", "Formal"], ["experto", "Experto"]]} /></div>
          </section>
          <section className="vidrio panel">
            <Titulo t="Así suena"><button className="boton" onClick={() => ir("tienda")}>Probar el chat</button></Titulo>
            <div className="previa"><header><span className="orbe" /><div className="crece"><b>{c.vendedora}</b><small>{TIENDA}</small></div></header>
              <div className="hoja" style={{ paddingBlock: 24, gap: 10 }}><div className="carta"><p>{saludo(c)}</p></div><div className="globito agente" style={{ justifySelf: "end" }}>{FICHA.ficticia ? "Hola! Quiero algo suave" : "Hola! No sé cuál elegir"}</div><div className="carta" key={c.tono}><p>{FICHA.voz.ejemplo[c.tono]}</p></div></div></div>
          </section>
        </div>
        <Indicaciones borrador={borrador} alEscribir={setBorrador} alIr={setParte} />
      </>)}
      {parte === "limites" && (
        <div className="iguales">
          <div className="columna">
            <section className="vidrio panel">
              <Titulo t="Cuánto decide solo" nota={real && c.autonomia === "avanzado" ? "Con clientes reales, por ahora trabaja con límites: cancelar, cambiar direcciones o devolver dinero siempre lo apruebas tú." : AUTONOMIA[c.autonomia]} />
              <Segmento nombre="Autonomía" valor={c.autonomia} alCambiar={(autonomia) => cambiar({ autonomia })} opciones={[["supervisado", "Supervisado"], ["controlado", "Con límites"], ["avanzado", "Avanzado"]]} />
            </section>
            <section className="vidrio panel">
              <Titulo t="Sus límites" nota="Nunca los pasa, aunque se lo pidan." />
              <div className="pila">
                {slider("descuentoMax", "Descuento máximo", 0, 30, "%")}
                {slider("margenMinimo", "Margen que siempre debe quedar", 10, 50, "%")}
                {slider("maxMensajesSemana", "Mensajes de venta por persona a la semana", 0, 5, "")}
              </div>
            </section>
            <section className="vidrio panel">
              <Titulo t="Lo que de verdad podría rebajar" nota={PRODUCTOS.some((p) => p.costo === null) ? "Sin saber cuánto te cuesta un producto, no lo rebaja. El costo se leerá de Shopify al conectarla, si está cargado ahí." : undefined} />
              <div className="tabla"><table><thead><tr><th>Producto</th><th>Descuento</th><th>Margen que queda</th></tr></thead><tbody>
                {rebajables.map(({ p, d }) => <tr key={p.id}><td>{p.nombre}</td><td>{d ? `hasta ${d}%` : "nada"}</td><td>{p.costo === null ? "falta el costo" : `${Math.round(margenTras(p, d))}%`}</td></tr>)}
              </tbody></table></div>
            </section>
          </div>
          <section className="vidrio panel">
            <Titulo t="Qué sabe hacer" nota="Apaga lo que prefieras llevar tú." />
            <ul className="lista">
              {HABILIDADES.map((h) => (
                <li key={h.id} className="fila"><div className="crece"><h3>{h.nombre}</h3><small>{h.detalle}</small></div>
                  <Interruptor id={`h-${h.id}`} nombre={h.nombre} activo={c.habilidades[h.id]} alCambiar={(v) => cambiar({ habilidades: { ...c.habilidades, [h.id]: v } })} /></li>
              ))}
            </ul>
          </section>
        </div>
      )}
      {parte === "sabe" && (
        <div className="iguales">
          <div className="columna">
            <Informacion />
            <section className="vidrio panel">
              <Titulo t="Lo que le enseñaste" nota={saber.length ? undefined : "Cuando respondas una duda en Conversaciones, puedes dejarla guardada aquí para la próxima vez."} />
              <ul className="lista">
                {saber.map((s) => <li key={s.id} className="fila"><div className="crece"><h3>{s.pregunta}</h3><small>{s.respuesta}</small></div><button className="boton solo redondo" aria-label={`Olvidar: ${s.pregunta}`} onClick={() => olvidar(s.id)}><X size={18} /></button></li>)}
              </ul>
            </section>
          </div>
          <Argumentos />
        </div>
      )}
      {parte === "conexiones" && (servidor ? <div className="iguales"><Conexiones /><Equipo /></div> : <Conexiones />)}
    </>
  );
}

/** Lo que la tienda informa. El dueño completa aquí lo que falta, sin tocar código. */
function Informacion() {
  const { informacion, informar, servidor } = useEstado();
  const [edita, setEdita] = useState(""), [texto, setTexto] = useState("");
  const puede = !servidor || servidor.datos.yo.rol === "dueno", faltan = informacion.filter((d) => !d.respuesta).length;
  return (
    <section className="vidrio panel" id="informa">
      <Titulo t="Lo que responde sobre la tienda" nota={faltan ? `Faltan ${faltan}. Mientras tanto el agente no inventa: te pregunta.` : "Todo respondido."} />
      <ul className="lista">
        {[...informacion].sort((a, b) => Number(!!a.respuesta) - Number(!!b.respuesta)).map((d) => (
          <li key={d.tema}>
            <div className="fila"><div className="crece"><h3>{d.nombre}</h3>{edita !== d.tema && <small>{d.respuesta ?? "Sin definir"}</small>}</div>
              {puede && edita !== d.tema && <button className={`boton ${d.respuesta ? "solo" : "tenue"}`} aria-label={`${d.respuesta ? "Cambiar" : "Completar"} ${d.nombre}`} onClick={() => { setEdita(d.tema); setTexto(d.respuesta ?? ""); }}>{d.respuesta ? "Cambiar" : "Completar"}</button>}</div>
            {edita === d.tema && (
              <form style={{ marginTop: 14 }} onSubmit={(e) => { e.preventDefault(); informar(d.tema, texto); setEdita(""); }}>
                <textarea className="dato" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label={d.nombre} rows={3} maxLength={600} autoFocus placeholder="Escríbelo como se lo dirías a un cliente" />
                <div className="fila" style={{ marginTop: 10 }}><button className="boton fuerte">Guardar</button><button type="button" className="boton" onClick={() => setEdita("")}>Cancelar</button></div>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Con qué nombre se presenta. */
function Vendedora() {
  const { config, cambiar } = useEstado(), [nombre, setNombre] = useState(config.vendedora);
  const vale = /^\p{L}[\p{L} ]{0,18}\p{L}$/u.test(nombre.trim());
  return (
    <>
      <label>Nombre<input className="dato" value={nombre} maxLength={20} autoComplete="off" onChange={(e) => setNombre(e.target.value)} onBlur={() => { if (!vale) setNombre(config.vendedora); else if (nombre.trim() !== config.vendedora) cambiar({ vendedora: nombre.trim() }); }} /></label>
      <p className="nota">Dice que es {vale ? nombre.trim() : config.vendedora}, de {TIENDA}. No anda contando que es una inteligencia artificial, pero si se lo preguntan dice la verdad.</p>
    </>
  );
}

const PARTIDAS: [string, string][] = [
  ["Cómo tratar", "Trata a la gente "], ["Palabras que sí", "Usa palabras como "], ["Palabras que no", "Nunca digas "], ["Cómo despedirse", "Despídete con algo como "],
  ["Ejemplo de respuesta", "Si te dicen: \nResponde parecido a: "],
];
/** Las instrucciones del dueño, con sus palabras. El borrador vive en Agente para no perderlo al cambiar de pestaña. */
function Indicaciones({ borrador, alEscribir, alIr }: { borrador: string | null; alEscribir: (t: string | null) => void; alIr: (p: Parte) => void }) {
  const { config: c, cambiar, avisar, pedir, servidor, conexiones, ir } = useEstado(), caja = useRef<HTMLTextAreaElement>(null), [guardando, setGuardando] = useState(false);
  const puede = !servidor || servidor.datos.yo.rol === "dueno", texto = borrador ?? c.indicaciones, cambio = texto.trim() !== c.indicaciones, avisos = avisosDe(texto);
  const responde = conexiones.puertas.some((p) => p.id === "ia" && p.encendida && !p.faltan.length);
  const guardar = async () => {
    const indicaciones = texto.trim(), antes = c.indicaciones;
    if (servidor) {
      setGuardando(true);
      const r = await pedir((a) => a.config({ indicaciones }));
      setGuardando(false);
      if (!r || r.error) return; // lo escrito se queda en pantalla
    } else cambiar({ indicaciones });
    alEscribir(null);
    avisar(responde ? `Guardado. ${c.vendedora} responde así desde ahora.` : "Guardado. Se usará cuando se conecte la IA.", () => cambiar({ indicaciones: antes }));
  };
  const sumar = (t: string) => {
    const nuevo = `${texto.trimEnd()}${texto.trim() ? "\n" : ""}${t}`.slice(0, LARGO_INDICACIONES), corte = nuevo.length - t.length + (t.includes("\n") ? t.indexOf("\n") : t.length);
    // Al tiro: si el foco se queda en el botón, el primer espacio que escriba lo vuelve a apretar.
    flushSync(() => alEscribir(nuevo));
    caja.current?.focus(); caja.current?.setSelectionRange(corte, corte);
  };
  return (
    <section className="vidrio panel">
      <Titulo t={`Tus instrucciones para ${c.vendedora}`} nota="Escríbele como a alguien que parte hoy en tu equipo: cómo tratar a la gente, qué decir y qué no." />
      <div className="instrucciones">
        <div className="pila" style={{ gap: 12 }}>
          <textarea ref={caja} className="dato" aria-label={`Instrucciones para ${c.vendedora}`} value={texto} maxLength={LARGO_INDICACIONES} readOnly={!puede} onChange={(e) => alEscribir(e.target.value)}
            placeholder={"Por ejemplo:\nTrata a la gente de tú, con cariño y sin apurarla.\nNunca digas “estimada”.\nSi te dicen que lo van a pensar, respóndeles: “dale, tranqui, acá estoy si te surge algo”."} />
          {puede && <div className="agregar"><small>Agregar</small>{PARTIDAS.map(([n, t]) => <button key={n} type="button" className="chip" onClick={() => sumar(t)}>{n}</button>)}</div>}
          {avisos.includes("dato") && <p className="ojo"><Info size={17} /><span>Aquí hay datos, como precios, plazos o garantía. {c.vendedora} no los puede prometer desde aquí: los precios salen de tu tienda y lo demás se escribe en <button className="enlace" onClick={() => alIr("sabe")}>Qué sabe</button>.</span></p>}
          {avisos.includes("identidad") && <p className="ojo"><Info size={17} /><span>{c.vendedora} no anda contando que es una IA, pero si se lo preguntan siempre dice la verdad. Eso no se puede cambiar.</span></p>}
        </div>
        <ul className="lista">
          <li><h3>Mandan sobre el tono</h3><small>Si chocan con “cercano” o con su manera de vender, ganan tus instrucciones.</small></li>
          <li><h3>No pasan tus límites</h3><small>Los descuentos y permisos se cambian solo en <button className="enlace" onClick={() => alIr("limites")}>Límites</button>.</small></li>
          <li><h3>Son para conversar</h3><small>Los mensajes de carritos y pedidos se escriben en <button className="enlace" onClick={() => ir("acciones", "flujos")}>Tiempos y mensajes</button>.</small></li>
        </ul>
      </div>
      {puede && <div className="guardar">
        <button className="boton fuerte" disabled={!cambio || guardando} aria-busy={guardando} onClick={guardar}>{!cambio && !!c.indicaciones && <Check size={16} className="palomita" />}{cambio || !c.indicaciones ? "Guardar" : "Guardado"}</button>
        {cambio && <button className="boton" onClick={() => alEscribir(null)}>Descartar</button>}
        <small>{!responde ? "En esta demo el chat usa respuestas de ejemplo. Tus instrucciones se notarán cuando se conecte la IA." : `${texto.length.toLocaleString("es-CL")} de ${LARGO_INDICACIONES.toLocaleString("es-CL")} letras`}</small>
      </div>}
    </section>
  );
}

/** Con qué vende cada producto. Solo puede prometer lo que diga aquí. */
function Argumentos() {
  const { informar, servidor } = useEstado(), [edita, setEdita] = useState(""), [texto, setTexto] = useState(""), [con, setCon] = useState("");
  const puede = !servidor || servidor.datos.yo.rol === "dueno", nombre = (id?: string) => PRODUCTOS.find((p) => p.id === id)?.nombre;
  return (
    <section className="vidrio panel">
      <Titulo t="Cómo vende cada producto" nota="Cuéntale por qué conviene y qué ofrecer junto. Solo promete lo que esté escrito aquí." />
      <ul className="lista">
        {PRODUCTOS.map((p) => (
          <li key={p.id}>
            <div className="fila"><span className="muestra"><Dibujo p={p} /></span><div className="crece"><h3>{p.nombre}</h3>{edita !== p.id && <small>{p.vende ?? "Falta contar por qué conviene"}{nombre(p.combina) && <><br />Combina con {nombre(p.combina)}</>}</small>}</div>
              {puede && edita !== p.id && <button className={`boton ${p.vende ? "solo" : "tenue"}`} aria-label={`${p.vende ? "Cambiar" : "Completar"} ${p.nombre}`} onClick={() => { setEdita(p.id); setTexto(p.vende ?? ""); setCon(p.combina ?? ""); }}>{p.vende ? "Cambiar" : "Completar"}</button>}</div>
            {edita === p.id && (
              <form className="pila" style={{ marginTop: 14, gap: 14 }} onSubmit={(e) => { e.preventDefault(); if (texto !== (p.vende ?? "")) informar(`vende:${p.id}`, texto); if (con !== (p.combina ?? "")) informar(`combina:${p.id}`, con); setEdita(""); }}>
                <textarea className="dato" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label={`Por qué conviene ${p.nombre}`} rows={3} maxLength={600} autoFocus placeholder="Como se lo contarías a una amiga, sin exagerar" />
                <label>Combina con<select className="dato" value={con} onChange={(e) => setCon(e.target.value)}><option value="">Nada en especial</option>{PRODUCTOS.filter((q) => q.id !== p.id).map((q) => <option key={q.id} value={q.id}>{q.nombre}</option>)}</select></label>
                <div className="fila"><button className="boton fuerte">Guardar</button><button type="button" className="boton" onClick={() => setEdita("")}>Cancelar</button></div>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
