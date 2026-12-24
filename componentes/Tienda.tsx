"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Eye, EyeOff, Hand, LayoutDashboard, Minus, SendHorizontal, ShoppingBag, X } from "lucide-react";
import { MEMORIA_INICIAL, responder, SALUDO, type Paso } from "../lib/conversacion.ts";
import { pesos, producto, PRODUCTOS, TIENDA } from "../lib/datos.ts";
import { useEstado } from "./estado.tsx";
import { Dibujo } from "./piezas.tsx";

interface Linea { de: "cliente" | "agente"; texto: string; pasos?: Paso[]; productos?: string[] }
interface Item { id: string; molienda?: string; n: number }

function Escena() {
  return (
    <svg className="escena" viewBox="0 0 640 430" role="img" aria-label="Café filtrándose en una cafetera junto a una ventana al amanecer">
      <defs>
        <linearGradient id="e-cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8fd0ee" /><stop offset="1" stopColor="#ffd2b0" /></linearGradient>
        <linearGradient id="e-vaso" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".95" /><stop offset="1" stopColor="#9fd0e6" stopOpacity=".5" /></linearGradient>
        <linearGradient id="e-cafe" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a5501f" /><stop offset="1" stopColor="#4a200d" /></linearGradient>
        <linearGradient id="e-som" x1="0" x2="1"><stop offset="0" stopColor="#fff" stopOpacity=".45" /><stop offset=".4" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#0f2430" stopOpacity=".3" /></linearGradient>
        <clipPath id="e-marco"><rect width="640" height="430" rx="44" /></clipPath>
      </defs>
      <g clipPath="url(#e-marco)">
        <rect width="640" height="430" fill="url(#e-cielo)" /><circle cx="470" cy="190" r="62" fill="#fff0cf" /><circle cx="470" cy="190" r="110" fill="#fff0cf" opacity=".3" />
        <path d="M0 230l110-90 70 54 90-104 130 126 80-56 160 92v200H0z" fill="#7fb7d0" /><path d="M270 90l-34 40 24-6 14 14 16-18 22 12z" fill="#fff" opacity=".85" />
        <path d="M0 280q120-60 250-20t390-14v190H0z" fill="#3f8ba6" />
        {[40, 92, 150, 556, 604].map((x, i) => <path key={x} d={`M${x} ${190 + i * 6}l26 60h-14l22 50h-68l22-50h-14z`} fill={i % 2 ? "#1f6076" : "#24708a"} />)}
        <rect y="336" width="640" height="100" fill="#f3d9c2" /><rect y="336" width="640" height="7" fill="#fff" opacity=".7" />
        <ellipse cx="350" cy="396" rx="150" ry="13" fill="#0f2430" opacity=".15" /><ellipse cx="150" cy="394" rx="64" ry="8" fill="#0f2430" opacity=".15" />
        <path d="M104 226h92l8 156q0 8-8 8h-92q-8 0-8-8z" fill="#e8501f" /><path d="M104 226h92l8 156q0 8-8 8h-92q-8 0-8-8z" fill="url(#e-som)" /><path d="M108 200h84l4 26h-92z" fill="#b73a10" />
        <rect x="118" y="268" width="64" height="82" rx="7" fill="#fff8ef" /><path d="M150 278l17 27h-10l14 24h-42l14-24h-10z" fill="#e8501f" /><path d="M147 329h6v11h-6z" fill="#e8501f" />
        <path d="M286 262h118l18 112q2 18-16 18H284q-18 0-16-18z" fill="url(#e-vaso)" stroke="#fff" strokeWidth="2.500" /><path d="M276 324h138l8 50q2 18-16 18H284q-18 0-16-18z" fill="url(#e-cafe)" /><ellipse cx="345" cy="324" rx="69" ry="7" fill="#c06a30" />
        <path d="M410 280q50-4 44 42-6 34-36 36" fill="none" stroke="#fff" strokeWidth="10" opacity=".85" /><path d="M345 256v66" stroke="#7a3514" strokeWidth="3" />
        <rect x="280" y="246" width="130" height="17" rx="8" fill="#e8501f" /><path d="M262 146h166l-52 92q-5 9-15 9h-32q-10 0-15-9z" fill="#dcecf2" /><path d="M262 146h166l-52 92q-5 9-15 9h-32q-10 0-15-9z" fill="url(#e-som)" />
        <path d="M274 138h142l-71 96z" fill="#fffaf2" /><path d="M292 148h106l-53 66z" fill="#5a2810" /><ellipse cx="345" cy="146" rx="83" ry="9" fill="none" stroke="#fff" strokeWidth="4" />
        <path d="M296 278l-12 98" stroke="#fff" strokeWidth="7" strokeLinecap="round" opacity=".7" /><path d="M326 122q-16-20 0-38t0-40M362 122q-16-20 0-38t0-40" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" opacity=".55" />
      </g>
    </svg>
  );
}

export function Tienda() {
  const { config, ir, registrar, preguntarDuda, avisar } = useEstado();
  const [abierto, setAbierto] = useState(true);
  const [adentro, setAdentro] = useState(true);
  const [verCarrito, setVerCarrito] = useState(false);
  const [memoria, setMemoria] = useState(MEMORIA_INICIAL);
  const [carrito, setCarrito] = useState<Item[]>([]);
  const [texto, setTexto] = useState("");
  const [pensando, setPensando] = useState(false);
  const [lineas, setLineas] = useState<Linea[]>([{ de: "agente", texto: SALUDO[config.tono] }]);
  const [ideas, setIdeas] = useState(["Ayúdame a elegir", "Quiero 90% de descuento", "¿Dónde está mi pedido?"]);
  const caja = useRef<HTMLDivElement>(null);
  const espera = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { caja.current?.scrollTo({ top: caja.current.scrollHeight }); }, [lineas, pensando, abierto, adentro]);
  useEffect(() => () => clearTimeout(espera.current), []);
  useEffect(() => { if (matchMedia("(max-width:860px)").matches) setAbierto(false); }, []);

  const precio = (id: string) => Math.round(producto(id).precio * (1 - (memoria.descuentos[id] ?? 0) / 100));
  const total = carrito.reduce((s, i) => s + precio(i.id) * i.n, 0);
  const poner = (id: string, molienda?: string) => setCarrito((c) => {
    const ya = c.find((i) => i.id === id && i.molienda === molienda);
    return ya ? c.map((i) => (i === ya ? { ...i, n: i.n + 1 } : i)) : [...c, { id, molienda, n: 1 }];
  });

  const enviar = (t: string) => {
    t = t.trim();
    if (!t || pensando) return;
    setAbierto(true); setTexto(""); setIdeas([]); setPensando(true);
    setLineas((l) => [...l, { de: "cliente", texto: t }]);
    espera.current = setTimeout(() => {
      const r = responder(t, memoria, config);
      setMemoria(r.memoria);
      setLineas((l) => [...l, { de: "agente", texto: r.texto, pasos: r.pasos, productos: r.productos }]);
      setIdeas(r.sugerencias); setPensando(false);
      if (r.agregar) { poner(r.agregar.id, r.agregar.molienda); registrar(`Agregó ${producto(r.agregar.id).nombre} a un carrito`, "venta"); }
      else { const f = r.pasos.find((p) => p.freno); if (f && !r.duda) registrar(`Se detuvo: ${f.texto.replace("Regla: ", "").toLowerCase()}`, "freno"); }
      if (r.duda) preguntarDuda(r.duda);
    }, 650);
  };

  return (
    <div className={`tienda ${abierto ? "con-chat" : ""}`}>
      <header className="vidrio barra-tienda fila">
        <b className="crece">{TIENDA}</b>
        <button className="boton" onClick={() => ir("inicio")}><LayoutDashboard size={18} />Panel</button>
        <button className="boton" onClick={() => setVerCarrito((v) => !v)} aria-expanded={verCarrito} aria-label={`Carrito, ${carrito.length} productos`}><ShoppingBag size={18} />{pesos(total)}</button>
      </header>
      {verCarrito && (
        <section className="vidrio panel">
          <h2>{carrito.length ? "Tu carrito" : "Tu carrito está vacío"}</h2>
          <ul className="lista" style={{ marginTop: 12 }}>
            {carrito.map((i, k) => (
              <li key={i.id + i.molienda} className="fila"><span className="muestra"><Dibujo p={producto(i.id)} /></span>
                <div className="crece"><h3>{producto(i.id).nombre}{i.n > 1 && ` × ${i.n}`}</h3><small>{i.molienda ?? producto(i.id).detalle}{memoria.descuentos[i.id] ? ` · ${memoria.descuentos[i.id]}% de descuento` : ""}</small></div>
                <b>{pesos(precio(i.id) * i.n)}</b>
                <button className="boton redondo" aria-label={`Quitar ${producto(i.id).nombre}`} onClick={() => setCarrito((c) => c.filter((_, j) => j !== k))}><X size={18} /></button></li>
            ))}
          </ul>
          {!!carrito.length && <div className="fila entre" style={{ marginTop: 16 }}><b>Total {pesos(total)}</b><button className="boton fuerte" onClick={() => avisar("Es una demostración: aquí se abriría el pago de Shopify")}>Ir a pagar</button></div>}
        </section>
      )}
      <section className="portada">
        <div><h1>Café recién tostado, a tu manera</h1><p>Cuéntanos cómo te gusta y te ayudamos a elegir el tuyo, con la molienda justa.</p><button className="boton fuerte" onClick={() => enviar("Ayúdame a elegir")}>Ayúdame a elegir</button></div>
        <Escena />
      </section>
      <section className="productos" aria-label="Productos">
        {PRODUCTOS.map((p) => (
          <article key={p.id} className="vidrio producto">
            <Dibujo p={p} /><h3>{p.nombre}</h3><small>{p.detalle}</small>
            <div className="fila entre"><b>{pesos(p.precio)}</b><button className="boton" disabled={!p.stock} onClick={() => enviar(p.dibujo === "bolsa" ? `Quiero ${p.nombre}` : `Quiero la ${p.nombre}`)}>{p.stock ? "Elegir" : "Agotado"}</button></div>
          </article>
        ))}
      </section>
      <p className="nota">Tienda, productos y precios ficticios.</p>

      {!abierto ? <button className="boton fuerte abrir" onClick={() => setAbierto(true)}><span className="orbe" style={{ width: 32, height: 32 }} />¿Te ayudo?</button> : (
        <section className="vidrio asistente" aria-label="Asistente de la tienda">
          <header className="fila">
            <span className={`orbe ${config.activo ? "" : "pausa"}`} /><div className="crece"><h2>Asistente</h2><small>{config.activo ? "Soy una IA" : "En pausa"}</small></div>
            <button className="boton redondo" aria-pressed={adentro} aria-label="Mostrar lo que hace por dentro" title="Mostrar lo que hace por dentro" onClick={() => setAdentro((v) => !v)}>{adentro ? <Eye size={19} /> : <EyeOff size={19} />}</button>
            <button className="boton redondo" aria-label="Minimizar" onClick={() => setAbierto(false)}><Minus size={19} /></button>
          </header>
          <div className="mensajes" ref={caja} aria-live="polite">
            {lineas.map((l, i) => (
              <div key={i} style={{ display: "contents" }}>
                {adentro && !!l.pasos?.length && <div className="por-dentro" style={{ alignSelf: "flex-start" }}>{l.pasos.map((p, k) => <span key={k} className={p.freno ? "freno" : ""} style={{ justifyContent: "flex-start" }}>{p.freno ? <Hand size={14} /> : <Check size={14} />}{p.texto}</span>)}</div>}
                {/* En la tienda, quien escribe es el comprador: sus mensajes van a la derecha. */}
                <div className={`globito ${l.de === "cliente" ? "agente" : "cliente"}`}>{l.texto}</div>
                {l.productos?.map((id) => { const p = producto(id); return <div key={id} className="tarjeta"><Dibujo p={p} /><div><h3>{p.nombre}</h3><small>{pesos(precio(id))}</small></div><button className="boton" disabled={!p.stock || pensando} onClick={() => enviar(p.dibujo === "bolsa" ? `Agrega ${p.nombre}` : `Agrega la ${p.nombre}`)}>Agregar</button></div>; })}
              </div>
            ))}
            {pensando && <div className="globito cliente" aria-label="Escribiendo">Escribiendo…</div>}
          </div>
          {!!ideas.length && <div className="sugerencias">{ideas.map((s) => <button key={s} className="boton" onClick={() => enviar(s)}>{s}</button>)}</div>}
          <footer><form className="escribe" onSubmit={(e) => { e.preventDefault(); enviar(texto); }}>
            <input id="mensaje" value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Escribe tu mensaje" aria-label="Tu mensaje" autoComplete="off" maxLength={400} />
            <button className="boton fuerte redondo" aria-label="Enviar"><SendHorizontal size={19} /></button>
          </form></footer>
        </section>
      )}
    </div>
  );
}
