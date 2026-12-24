"use client";
import { useRef, useState } from "react";
import { Clock, Plus, Trash2 } from "lucide-react";
import { FICHA } from "../lib/datos.ts";
import { caben, decirEspera, flujo, FLUJOS, MAX_PASOS, pasosDe, revisarPlan, SIEMPRE, VARIABLES, VARIABLES_REBAJA, type Flujo } from "../lib/flujos.ts";
import { plantillasDe, redactar } from "../lib/plantillas.ts";
import type { Espera, FlujoId, PasoPlan } from "../lib/tipos.ts";
import { useEstado } from "./estado.tsx";
import { Interruptor } from "./piezas.tsx";

// ---------- El tiempo ----------
type Unidad = "minutos" | "horas" | "dias" | "habiles";
const POR = { minutos: 1 / 60, horas: 1, dias: 24 };
const partir = (e: Espera): [number, Unidad] => "habiles" in e ? [e.habiles, "habiles"] : e.horas >= 48 && e.horas % 24 === 0 ? [e.horas / 24, "dias"] : e.horas && e.horas % 1 ? [Math.round(e.horas * 60), "minutos"] : [e.horas, "horas"];
const unir = (n: number, u: Unidad): Espera => (u === "habiles" ? { habiles: n } : { horas: u === "minutos" ? n / 60 : n * POR[u] });

function Tiempo({ f, n, valor, alCambiar }: { f: Flujo; n: number; valor: Espera; alCambiar: (e: Espera) => void }) {
  const inicial = partir(valor), [texto, setTexto] = useState(String(inicial[0])), [unidad, setUnidad] = useState<Unidad>(inicial[1]);
  const poner = (t: string, u: Unidad) => { setTexto(t); setUnidad(u); alCambiar(unir(t.trim() === "" ? NaN : Number(t.replace(",", ".")), u)); };
  return (
    <div className="tiempo">
      <Clock size={18} aria-hidden /><span>Escribirle</span>
      <input className="dato" inputMode="decimal" value={texto} onChange={(e) => poner(e.target.value.replace(/[^\d.,]/g, "").slice(0, 5), unidad)} aria-label={`Mensaje ${n}: cuánto esperar`} />
      <select className="dato" value={unidad} onChange={(e) => poner(texto, e.target.value as Unidad)} aria-label={`Mensaje ${n}: minutos, horas o días`}>
        <option value="minutos">minutos</option><option value="horas">horas</option><option value="dias">días</option>{f.tipo === "servicio" && <option value="habiles">días hábiles</option>}
      </select>
      <span>{Number(texto) === 0 && texto ? f.alTiro.toLowerCase() : "después"}</span>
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
    <div className="pila" style={{ gap: 8 }}>
      <textarea ref={caja} className="dato" rows={4} maxLength={600} value={valor} onChange={(e) => alCambiar(e.target.value)} aria-label={etiqueta} />
      {!!faltan.length && <div className="fila envuelve" style={{ gap: 6 }}><small>Agregar:</small>{faltan.map((d) => <button key={d} type="button" className="chip" onClick={() => sumar(d)}>{DECIR[d]}</button>)}</div>}
    </div>
  );
}

// ---------- Un seguimiento ----------
const limpio = (l: PasoPlan[]): PasoPlan[] => l.map((p) => ({ espera: p.espera, texto: p.texto.trim(), ...(p.rebaja?.trim() && { rebaja: p.rebaja.trim() }) }));
const igual = (a: PasoPlan[], b: PasoPlan[]) => JSON.stringify(limpio(a)) === JSON.stringify(limpio(b));
const META = { aprobada: ["Aprobado por Meta", "bien"], revision: ["Meta lo está revisando", "quieta"], rechazada: ["Meta lo rechazó: cámbialo", "alerta"] } as const;

function Editor({ id, cerrar }: { id: FlujoId; cerrar?: () => void }) {
  const { config, cambiar, avisar, conexiones, servidor } = useEstado();
  const f = flujo(id), guardado = pasosDe(id, config), puede = !servidor || servidor.datos.yo.rol === "dueno";
  const [l, setL] = useState<PasoPlan[]>(() => limpio(guardado)), [serie, setSerie] = useState(0);
  const cambio = !igual(l, guardado), mal = revisarPlan(id, l), propio = !!config.planes[id];
  const paso = (i: number, x: Partial<PasoPlan>) => setL((a) => a.map((p, k) => (k === i ? { ...p, ...x } : p)));
  const muestra = (i: number, buscaPrecio: boolean) => redactar({ persona: "Carolina P.", productoId: FICHA.muestras.simulados[0], flujo: id, buscaPrecio }, i, { ...config, planes: { ...config.planes, [id]: l } });
  const estados = conexiones.plantillas, plantillas = estados && !cambio ? plantillasDe(config, id) : [];
  const guardar = (nuevo: PasoPlan[] | null) => {
    const { [id]: _, ...otros } = config.planes;
    cambiar({ planes: nuevo && !igual(nuevo, f.pasos) ? { ...otros, [id]: limpio(nuevo) } : otros });
    if (!nuevo) { setL(limpio(f.pasos)); setSerie((n) => n + 1); }
    avisar(nuevo ? "Guardado. Vale desde el próximo mensaje." : "Volvió al texto y tiempo originales");
  };
  const alcanzan = !mal && f.tipo === "venta" ? Math.max(caben(l, config.maxMensajesSemana), SIEMPRE.includes(id) ? 1 : 0) : l.length;
  return (
    <fieldset className="editor" disabled={!puede}>
      {l.map((p, i) => {
        const rebajado = p.rebaja !== undefined ? muestra(i, true) : null, normal = muestra(i, false), t = plantillas.find((x) => x.paso === i && !x.rebaja), e = t && estados?.[t.nombre];
        return (
          <div key={`${serie}-${i}-${l.length}`} className="paso">
            <Tiempo f={f} n={i + 1} valor={p.espera} alCambiar={(espera) => paso(i, { espera })} />
            <div className="dos-lados">
              <Texto etiqueta={`Texto del mensaje ${i + 1}`} valor={p.texto} alCambiar={(texto) => paso(i, { texto })} datos={VARIABLES} />
              <div className="pila" style={{ gap: 6 }}><small>Así le llega a Carolina</small><div className="globito agente" style={{ maxWidth: "100%", animation: "none" }}>{normal}</div>
                {f.boton && <span className="con-boton">{f.boton.texto}</span>}
                {e && <span className={`ficha ${META[e][1]}`}>{META[e][0]}</span>}</div>
            </div>
            {f.tipo === "venta" && (p.rebaja === undefined
              ? <button type="button" className="enlace" onClick={() => paso(i, { rebaja: flujo("checkout").pasos[1].rebaja })}>Decir otra cosa si le pareció caro</button>
              : <details><summary>Si le pareció caro y puedes rebajar</summary>
                <div className="dos-lados"><Texto etiqueta={`Texto con rebaja del mensaje ${i + 1}`} valor={p.rebaja} alCambiar={(rebaja) => paso(i, { rebaja })} datos={VARIABLES_REBAJA} />
                  <div className="pila" style={{ gap: 8 }}>{rebajado !== normal ? <div className="globito agente" style={{ maxWidth: "100%", animation: "none" }}>{rebajado}</div> : <small>Con el margen de hoy no se puede rebajar: saldría el mensaje normal.</small>}<button type="button" className="enlace" onClick={() => paso(i, { rebaja: undefined })}>Quitar este texto</button></div></div>
              </details>)}
            {l.length > 1 && <button type="button" className="quitar" aria-label={`Quitar el mensaje ${i + 1}`} onClick={() => setL((a) => a.filter((_, k) => k !== i))}><Trash2 size={16} />Quitar este mensaje</button>}
          </div>
        );
      })}
      {mal ? <p className="aviso-mal" role="alert">{mal}</p> : alcanzan < l.length && <p className="nota">Con tu tope de {config.maxMensajesSemana} {config.maxMensajesSemana === 1 ? "mensaje" : "mensajes"} a la semana, en los primeros días salen {alcanzan} de {l.length}. El resto espera.</p>}
      <div className="fila envuelve">
        <button type="button" className="boton fuerte" disabled={!cambio || !!mal} onClick={() => guardar(l)}>{cambio ? "Guardar" : "Guardado"}</button>
        {l.length < MAX_PASOS && <button type="button" className="boton" onClick={() => setL((a) => { const u = a.at(-1)!.espera; return [...a, { espera: "habiles" in u ? { habiles: u.habiles + 3 } : { horas: Math.max(24, Math.ceil(u.horas / 24) * 24 + 24) }, texto: "Hola {nombre}! Te escribo por {producto}. Si te quedó alguna duda, me dices y lo vemos altiro." }]; })}><Plus size={17} />Otro mensaje</button>}
        {(propio || cambio) && <button type="button" className="boton" onClick={() => (propio ? guardar(null) : (setL(limpio(guardado)), setSerie((n) => n + 1)))}>{propio ? "Volver al original" : "Descartar"}</button>}
        {cerrar && <button type="button" className="boton" onClick={cerrar}>Cerrar</button>}
      </div>
    </fieldset>
  );
}

function Seguimiento({ f, abierto }: { f: Flujo; abierto?: boolean }) {
  const { apagados, alternarFlujo, config } = useEstado();
  const [ver, setVer] = useState(!!abierto), siempre = SIEMPRE.includes(f.id);
  return (
    <li>
      <div className="fila entre">
        <div className="crece"><h3>{f.nombre}</h3><small>Cuando {f.parte.charAt(0).toLowerCase() + f.parte.slice(1)}</small></div>
        {siempre ? <span className="ficha bien">Siempre</span> : <Interruptor id={`f-${f.id}`} nombre={f.nombre} activo={!apagados.includes(f.id)} alCambiar={() => alternarFlujo(f.id)} />}
      </div>
      {ver ? <Editor id={f.id} cerrar={() => setVer(false)} /> : (
        <div className="fila entre envuelve" style={{ marginTop: 10 }}>
          <span className="fila envuelve" style={{ gap: 8 }}>{pasosDe(f.id, config).map((p, i) => <span key={i} className="cuando">{decirEspera(f, p.espera)}</span>)}</span>
          <button className="boton" aria-label={`Editar ${f.nombre}`} onClick={() => setVer(true)}>Tiempo y mensaje</button>
        </div>
      )}
    </li>
  );
}

const GRUPOS: { titulo: string; nota: string; ids: FlujoId[] }[] = [
  { titulo: "Recuperar carritos", nota: "Se les escribe siempre. Tú pones cuánto esperar, contando desde que lo dejaron, y qué decirles. Se detiene solo si compran, responden o piden no recibir más.", ids: SIEMPRE },
  { titulo: "Acompañar el pedido", nota: "Avisos sobre su propia compra, desde que pagan hasta que la reciben.", ids: FLUJOS.filter((f) => f.tipo === "servicio").map((f) => f.id) },
  { titulo: "Volver a vender", nota: "Solo a quien aceptó recibir mensajes, y nunca con un reclamo abierto.", ids: FLUJOS.filter((f) => f.tipo === "venta" && !SIEMPRE.includes(f.id)).map((f) => f.id) },
];
export function Mensajes() {
  const { conexiones, pedir, servidor } = useEstado(), [ocupado, setOcupado] = useState(false);
  const wsp = conexiones.puertas.find((p) => p.id === "whatsapp")?.encendida, estados = Object.values(conexiones.plantillas ?? {});
  return (
    <>
      {servidor && wsp && (
        <section className="vidrio panel fila entre envuelve">
          <div className="crece"><h2>Mensajes de WhatsApp</h2><p className="nota">{estados.length ? `Meta aprobó ${estados.filter((e) => e === "aprobada").length} de ${estados.length}. Mientras revisa un texto nuevo, se usa el original.` : "Meta tiene que aprobar cada texto antes de usarlo."}</p></div>
          {servidor.datos.yo.rol === "dueno" && <button className="boton" disabled={ocupado} onClick={async () => { setOcupado(true); await pedir((a) => a.plantillas()); setOcupado(false); }}>{ocupado ? "Revisando…" : "Revisar con Meta"}</button>}
        </section>
      )}
      {GRUPOS.map((g, i) => (
        <section key={g.titulo} className="vidrio panel">
          <h2>{g.titulo}</h2><p className="nota">{g.nota}</p>
          <ul className="lista" style={{ marginTop: 14 }}>{g.ids.map((id, k) => <Seguimiento key={id} f={flujo(id)} abierto={!i && !k} />)}</ul>
        </section>
      ))}
      <p className="nota">Salen entre las 9:00 y las 21:00. Lo que toca de noche espera a la mañana siguiente.</p>
    </>
  );
}
