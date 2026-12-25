"use client";
import { useRef, useState, type ReactNode } from "react";
import { ArrowLeft, BadgeCheck, Check, ChevronRight, ExternalLink, Clock3, Plus, SendHorizontal, SquarePen, Trash2, TriangleAlert } from "lucide-react";
import { FICHA, TIENDA } from "../lib/datos.ts";
import { caben, decirEspera, flujo, FLUJOS, MAX_PASOS, pasosDe, revisarPlan, SIEMPRE, VARIABLES, VARIABLES_REBAJA, type Flujo } from "../lib/flujos.ts";
import { plantillasDe, redactar } from "../lib/plantillas.ts";
import type { Espera, FlujoId, PasoPlan } from "../lib/tipos.ts";
import { useEstado } from "./estado.tsx";
import { Guia } from "./movimiento.tsx";
import { Interruptor, Titulo } from "./piezas.tsx";

// ---------- El tiempo ----------
type Unidad = "minutos" | "horas" | "dias" | "habiles";
const POR = { minutos: 1 / 60, horas: 1, dias: 24 };
const partir = (e: Espera): [number, Unidad] => "habiles" in e ? [e.habiles, "habiles"] : e.horas >= 48 && e.horas % 24 === 0 ? [e.horas / 24, "dias"] : e.horas && e.horas % 1 ? [Math.round(e.horas * 60), "minutos"] : [e.horas, "horas"];
const unir = (n: number, u: Unidad): Espera => (u === "habiles" ? { habiles: n } : { horas: u === "minutos" ? n / 60 : n * POR[u] });

function Tiempo({ f, n, valor, alCambiar, children }: { f: Flujo; n: number; valor: Espera; alCambiar: (e: Espera) => void; children?: ReactNode }) {
  const inicial = partir(valor), [texto, setTexto] = useState(String(inicial[0])), [unidad, setUnidad] = useState<Unidad>(inicial[1]);
  const poner = (t: string, u: Unidad) => { setTexto(t); setUnidad(u); alCambiar(unir(t.trim() === "" ? NaN : Number(t.replace(",", ".")), u)); };
  return (
    <div className="tiempo">
      <span>Escribirle</span>
      <input className="dato" inputMode="decimal" value={texto} onChange={(e) => poner(e.target.value.replace(/[^\d.,]/g, "").slice(0, 5), unidad)} aria-label={`Mensaje ${n}: cuánto esperar`} />
      <select className="dato" value={unidad} onChange={(e) => poner(texto, e.target.value as Unidad)} aria-label={`Mensaje ${n}: minutos, horas o días`}>
        <option value="minutos">minutos</option><option value="horas">horas</option><option value="dias">días</option>{f.tipo === "servicio" && <option value="habiles">días hábiles</option>}
      </select>
      <span>{Number(texto) === 0 && texto ? f.alTiro.toLowerCase() : "después"}</span>{children}
    </div>
  );
}

// ---------- El texto ----------
const DECIR: Record<string, string> = { nombre: "Su nombre", producto: "Qué dejó", vendedora: "Quién escribe", tienda: "La tienda", descuento: "Descuento", precio: "Precio rebajado" };
function Texto({ etiqueta, valor, alCambiar, datos }: { etiqueta: string; valor: string; alCambiar: (t: string) => void; datos: readonly string[] }) {
  const caja = useRef<HTMLTextAreaElement>(null);
  const sumar = (d: string) => {
    const c = caja.current!, a = c.selectionStart ?? valor.length, b = c.selectionEnd ?? a;
    alCambiar(`${valor.slice(0, a)}{${d}}${valor.slice(b)}`);
    requestAnimationFrame(() => { c.focus(); c.setSelectionRange(a + d.length + 2, a + d.length + 2); });
  };
  const faltan = datos.filter((d) => !valor.includes(`{${d}}`));
  return (
    <div className="redaccion">
      <textarea ref={caja} className="dato" rows={4} maxLength={600} value={valor} onChange={(e) => alCambiar(e.target.value)} aria-label={etiqueta} />
      {!!faltan.length && <div className="agregar"><small>Agregar</small>{faltan.map((d) => <button key={d} type="button" className="chip" onClick={() => sumar(d)}>{DECIR[d]}</button>)}</div>}
    </div>
  );
}

// ---------- Un seguimiento ----------
const limpio = (l: PasoPlan[]): PasoPlan[] => l.map((p) => ({ espera: p.espera, texto: p.texto.trim(), ...(p.rebaja?.trim() && { rebaja: p.rebaja.trim() }) }));
const igual = (a: PasoPlan[], b: PasoPlan[]) => JSON.stringify(limpio(a)) === JSON.stringify(limpio(b));
const META = { aprobada: ["Aprobado por Meta", "bien", BadgeCheck], revision: ["En revisión de Meta", "", Clock3], rechazada: ["Meta lo rechazó: cámbialo", "alerta", TriangleAlert] } as const;

/** El mensaje como lo ve la persona en su teléfono. */
function Previa({ texto, boton }: { texto: string; boton?: string }) {
  const { config } = useEstado();
  return (
    <div className="previa" aria-label="Así le llega a Carolina">
      <header><span className="orbe" /><div className="crece"><b>{config.vendedora}</b><small>{TIENDA}</small></div></header>
      <div className="hoja"><div className="carta"><p>{texto}</p>{boton && <span><ExternalLink size={15} />{boton}</span>}</div></div>
    </div>
  );
}

function Editor({ f, volver }: { f: Flujo; volver: () => void }) {
  const { config, cambiar, avisar, conexiones, servidor, apagados, alternarFlujo } = useEstado(), id = f.id;
  const guardado = pasosDe(id, config), puede = !servidor || servidor.datos.yo.rol === "dueno", siempre = SIEMPRE.includes(id);
  const [l, setL] = useState<PasoPlan[]>(() => limpio(guardado)), [serie, setSerie] = useState(0);
  const cambio = !igual(l, guardado), mal = revisarPlan(id, l), propio = !!config.planes[id];
  const paso = (i: number, x: Partial<PasoPlan>) => setL((a) => a.map((p, k) => (k === i ? { ...p, ...x } : p)));
  const muestra = (i: number, buscaPrecio: boolean) => redactar({ persona: "Carolina P.", productoId: FICHA.muestras.simulados[0], flujo: id, buscaPrecio }, i, { ...config, planes: { ...config.planes, [id]: l } }) ?? "";
  const plantillas = cambio ? [] : plantillasDe(config, id);
  // En la demostración no hay Meta: los textos de fábrica figuran aprobados y los propios, en revisión.
  const estado = (i: number, rebaja: boolean) => {
    const t = plantillas.find((x) => x.paso === i && !!x.rebaja === rebaja);
    const e = !t ? undefined : servidor ? conexiones.plantillas?.[t.nombre] : (rebaja ? l[i].rebaja === f.pasos[i]?.rebaja : l[i].texto === f.pasos[i]?.texto) ? "aprobada" as const : "revision" as const;
    if (!e) return null;
    const [t2, color, I] = META[e];
    return <span className={`ficha ${color}`}><I size={14} />{t2}</span>;
  };
  const guardar = (nuevo: PasoPlan[] | null) => {
    const { [id]: _, ...otros } = config.planes;
    cambiar({ planes: nuevo && !igual(nuevo, f.pasos) ? { ...otros, [id]: limpio(nuevo) } : otros });
    if (!nuevo) { setL(limpio(f.pasos)); setSerie((n) => n + 1); }
    avisar(nuevo ? "Guardado. Vale desde el próximo mensaje." : "Volvió al texto y tiempo originales");
  };
  const sumar = () => setL((a) => { const u = a.at(-1)!.espera; return [...a, { espera: "habiles" in u ? { habiles: u.habiles + 3 } : { horas: Math.max(24, Math.ceil(u.horas / 24) * 24 + 24) }, texto: "Hola {nombre}! Te escribo por {producto}. Si te quedó alguna duda, me dices y lo vemos altiro." }]; });
  const alcanzan = !mal && f.tipo === "venta" ? Math.max(caben(l, config.maxMensajesSemana), siempre ? 1 : 0) : l.length;
  return (
    <section className="vidrio panel detalle">
      <button type="button" className="boton solo volver" style={{ marginBottom: 12, marginLeft: -10 }} onClick={volver}><ArrowLeft size={18} />Todos los mensajes</button>
      <Titulo t={f.nombre} nota={`Cuando ${f.parte.charAt(0).toLowerCase() + f.parte.slice(1)}. Termina cuando ${f.termina.charAt(0).toLowerCase() + f.termina.slice(1)}.`}>
        {siempre ? <span className="ficha bien lisa">Se envía siempre</span> : <Interruptor id={`f-${id}`} nombre={f.nombre} activo={!apagados.includes(id)} alCambiar={() => alternarFlujo(id)} />}
      </Titulo>
      <fieldset className="editor" disabled={!puede}>
        {l.map((p, i) => {
          const normal = muestra(i, false), rebajado = p.rebaja !== undefined ? muestra(i, true) : null;
          return (
            <div key={`${serie}-${i}-${l.length}`} className="paso">
              <span className="numero" aria-hidden>{i + 1}</span>
              <Tiempo f={f} n={i + 1} valor={p.espera} alCambiar={(espera) => paso(i, { espera })}>{estado(i, false)}</Tiempo>
              <div className="dos-lados">
                <Texto etiqueta={`Texto del mensaje ${i + 1}`} valor={p.texto} alCambiar={(texto) => paso(i, { texto })} datos={VARIABLES} />
                <Previa texto={normal} boton={f.boton?.texto} />
              </div>
              {p.rebaja !== undefined && (
                <details className="extra"><summary>Qué le dice si lo encontró caro{estado(i, true)}</summary>
                  <div className="dos-lados">
                    <Texto etiqueta={`Texto con rebaja del mensaje ${i + 1}`} valor={p.rebaja} alCambiar={(rebaja) => paso(i, { rebaja })} datos={VARIABLES_REBAJA} />
                    {rebajado !== normal ? <Previa texto={rebajado ?? ""} boton={f.boton?.texto} /> : <p className="caja nota">Con el margen de hoy no se puede rebajar: saldría el mensaje normal.</p>}
                  </div>
                  <button type="button" className="boton solo" style={{ marginTop: 8 }} onClick={() => paso(i, { rebaja: undefined })}>Quitar este texto</button>
                </details>)}
              {(l.length > 1 || (f.tipo === "venta" && p.rebaja === undefined)) && (
                <div className="herramientas" style={{ marginLeft: -10 }}>
                  {f.tipo === "venta" && p.rebaja === undefined && <button type="button" className="boton solo" onClick={() => paso(i, { rebaja: flujo("checkout").pasos[1].rebaja })}><Plus size={16} />Otro texto si lo encontró caro</button>}
                  {l.length > 1 && <button type="button" className="boton solo" aria-label={`Quitar el mensaje ${i + 1}`} onClick={() => setL((a) => a.filter((_, k) => k !== i))}><Trash2 size={15} />Quitar mensaje</button>}
                </div>)}
            </div>
          );
        })}
        {l.length < MAX_PASOS && <div className="paso sumar"><span className="numero" aria-hidden><Plus size={16} /></span><button type="button" className="boton" onClick={sumar}>Agregar otro mensaje</button></div>}
        <div className="guardar">
          <button type="button" className="boton fuerte" disabled={!cambio || !!mal} onClick={() => guardar(l)}>{!cambio && <Check size={16} className="palomita" />}{cambio ? "Guardar" : "Guardado"}</button>
          {cambio ? <button type="button" className="boton" onClick={() => { setL(limpio(guardado)); setSerie((n) => n + 1); }}>Descartar</button> : propio && <button type="button" className="boton" onClick={() => guardar(null)}>Volver al original</button>}
          {mal ? <p className="aviso-mal crece" role="alert">{mal}</p> : alcanzan < l.length && <p className="nota crece">Con tu tope de {config.maxMensajesSemana} {config.maxMensajesSemana === 1 ? "mensaje" : "mensajes"} a la semana, en los primeros días salen {alcanzan} de {l.length}. El resto espera.</p>}
        </div>
      </fieldset>
    </section>
  );
}

const GRUPOS: { titulo: string; nota: string; ids: FlujoId[] }[] = [
  { titulo: "Recuperar carritos", nota: "Se les escribe siempre", ids: SIEMPRE },
  { titulo: "Acompañar el pedido", nota: "Desde que pagan hasta que reciben", ids: FLUJOS.filter((f) => f.tipo === "servicio").map((f) => f.id) },
  { titulo: "Volver a vender", nota: "Solo a quien aceptó recibir mensajes", ids: FLUJOS.filter((f) => f.tipo === "venta" && !SIEMPRE.includes(f.id)).map((f) => f.id) },
];

/** Cómo se aprueba un texto de WhatsApp, y en qué va. */
function Aprobacion() {
  const { conexiones, pedir, servidor } = useEstado(), [ocupado, setOcupado] = useState(false);
  const wsp = !!servidor && conexiones.puertas.find((p) => p.id === "whatsapp")?.encendida, estados = Object.values(conexiones.plantillas ?? {}), van = estados.filter((e) => e === "aprobada").length;
  return (
    <section className="vidrio panel meta">
      <div className="pila junta">
        <Titulo t={wsp && estados.length ? `Meta aprobó ${van} de ${estados.length} mensajes` : "La aprobación de Meta es automática"} nota={wsp ? "Mientras revisa un texto nuevo, sale el original." : "Se activa al conectar el WhatsApp de la tienda. Los correos no necesitan aprobación."} />
        {wsp && servidor!.datos.yo.rol === "dueno" && <button className="boton" style={{ justifySelf: "start" }} disabled={ocupado} onClick={async () => { setOcupado(true); await pedir((a) => a.plantillas()); setOcupado(false); }}>{ocupado ? "Revisando…" : "Revisar ahora"}</button>}
      </div>
      <ol>
        <li><span className="icono venta"><SquarePen size={16} /></span><div><h3>Guardas el texto</h3><small>Aquí mismo, sin entrar a Meta</small></div></li>
        <li><span className="icono aviso"><SendHorizontal size={16} /></span><div><h3>Se manda solo a Meta</h3><small>A través de Kapso, y se revisa cada hora</small></div></li>
        <li><span className="icono cuidado"><BadgeCheck size={16} /></span><div><h3>Aprobado, se envía</h3><small>Si lo rechazan, lo ves aquí mismo</small></div></li>
      </ol>
    </section>
  );
}

export function Mensajes() {
  const { config, apagados } = useEstado(), [id, setId] = useState<FlujoId>("checkout"), [ver, setVer] = useState(false);
  return (
    <>
      <Aprobacion />
      <div className="taller" data-vista={ver ? "detalle" : "lista"}>
        <nav className="vidrio flujos" aria-label="Mensajes"><Guia />
          {GRUPOS.map((g) => (
            <div key={g.titulo}>
              <p className="sub" title={g.nota}>{g.titulo}</p>
              {g.ids.map((x) => { const f = flujo(x), si = SIEMPRE.includes(x) || !apagados.includes(x); return (
                <button key={x} aria-current={x === id || undefined} onClick={() => { setId(x); setVer(true); scrollTo(0, 0); }}>
                  <span className={`punto ${si ? "" : "no"}`} /><span className="crece"><b>{f.nombre}</b><small>{si ? pasosDe(x, config).map((p) => decirEspera(f, p.espera)).join(" · ") : "Apagado"}</small></span><ChevronRight size={16} style={{ color: "var(--suave)" }} />
                </button>); })}
            </div>
          ))}
        </nav>
        <Editor key={id} f={flujo(id)} volver={() => setVer(false)} />
      </div>
      <p className="nota al-pie">Los mensajes salen entre las 9:00 y las 21:00. Lo que toca de noche espera a la mañana siguiente.</p>
    </>
  );
}
