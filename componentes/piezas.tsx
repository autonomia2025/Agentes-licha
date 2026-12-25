"use client";
import { useId, type ReactNode } from "react";
import { Globe, Mail, MessageCircle } from "lucide-react";
import { Guia } from "./movimiento.tsx";
import type { Producto } from "../lib/tipos.ts";

const TONOS = ["#bfe3f5", "#ffd3bd", "#d3f2e6", "#ffe6b3", "#d5dff5"];
const CANAL = { web: Globe, whatsapp: MessageCircle, correo: Mail };
export function Cara({ nombre, canal }: { nombre: string; canal?: keyof typeof CANAL }) {
  const I = canal && CANAL[canal];
  const n = [...nombre].reduce((s, l) => s + l.charCodeAt(0), 0);
  return <span className="cara" aria-hidden style={{ background: TONOS[n % TONOS.length] }}>{nombre.split(" ").map((p) => p[0]).join("").slice(0, 2).toUpperCase()}{I && <i><I size={11} strokeWidth={2.4} /></i>}</span>;
}

/** El encabezado de cada panel: título, una línea de apoyo y, a la derecha, lo que se puede hacer. */
export function Titulo({ t, nota, children }: { t: ReactNode; nota?: ReactNode; children?: ReactNode }) {
  return <div className="titulo"><div><h2>{t}</h2>{nota && <p className="nota">{nota}</p>}</div>{children}</div>;
}

export function Interruptor({ id, activo, alCambiar, nombre }: { id: string; activo: boolean; alCambiar: (v: boolean) => void; nombre: string }) {
  return <button id={id} type="button" role="switch" aria-checked={activo} aria-label={nombre} className="interruptor" onClick={() => alCambiar(!activo)} />;
}

export function Segmento<T extends string>({ valor, opciones, alCambiar, nombre }: { valor: T; opciones: [T, string][]; alCambiar: (v: T) => void; nombre: string }) {
  return (
    <div className="segmento" role="group" aria-label={nombre}>
      <Guia />{opciones.map(([v, t]) => <button key={v} aria-pressed={v === valor} onClick={() => alCambiar(v)}>{t}</button>)}
    </div>
  );
}

/** Muestra las direcciones como enlaces. Las de muestra no llevan a ninguna parte. */
export function ConEnlaces({ texto }: { texto: string }) {
  return <>{texto.split(/(https:\/\/[^\s<>"]*[^\s<>".,;:!?)])/).map((t, i) => (i % 2 === 0 ? t : t.startsWith("https://tienda.ejemplo/")
    ? <span key={i} className="link" title="Enlace de muestra">{t.replace("https://", "")}</span>
    : <a key={i} className="link" href={t} target="_blank" rel="noopener noreferrer">{t.replace("https://", "")}</a>))}</>;
}

/** Ilustraciones propias: luz desde arriba a la izquierda. */
export function Dibujo({ p }: { p: Pick<Producto, "dibujo" | "color" | "nombre" | "imagen"> }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  if (p.imagen) return <img className="foto" src={p.imagen} alt={p.nombre} />;
  const luz = `url(#l${id})`;
  const vidrio = `url(#v${id})`;
  return (
    <svg viewBox="0 0 120 120" role="img" aria-label={p.nombre}>
      <defs>
        <linearGradient id={`l${id}`} x1="0" x2="1"><stop offset="0" stopColor="#fff" stopOpacity=".5" /><stop offset=".35" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#0f2430" stopOpacity=".28" /></linearGradient>
        <linearGradient id={`v${id}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".95" /><stop offset="1" stopColor="#a9d3e6" stopOpacity=".55" /></linearGradient>
      </defs>
      <ellipse cx="62" cy="111" rx="36" ry="5" fill="#0f2430" opacity=".16" />
      {p.dibujo === "bolsa" && <>
        <path d="M34 26h52l4 80q0 4-4 4H34q-4 0-4-4z" fill={p.color} /><path d="M34 26h52l4 80q0 4-4 4H34q-4 0-4-4z" fill={luz} />
        <path d="M36 12h48l2 14H34z" fill={p.color} /><path d="M36 12h48l2 14H34z" fill="#0f2430" opacity=".2" />
        <rect x="42" y="46" width="36" height="42" rx="4" fill="#fff8ef" />
        <path d="M60 52l8 13h-5l7 11H50l7-11h-5z" fill={p.color} /><path d="M58.500 76h3v6h-3z" fill={p.color} />
        <circle cx="60" cy="36" r="3" fill="#0f2430" opacity=".3" />
      </>}
      {p.dibujo === "v60" && <>
        <path d="M34 70h52l5 34q0 6-6 6H35q-6 0-6-6z" fill={vidrio} stroke="#7fb0c6" strokeWidth="1.500" /><path d="M31.500 88h57l2.500 16q0 6-6 6H35q-6 0-6-6z" fill="#6b3216" opacity=".85" />
        <path d="M89 78q16 0 13 13-2 9-12 9" fill="none" stroke="#7fb0c6" strokeWidth="4" />
        <rect x="32" y="62" width="56" height="8" rx="4" fill="#e8501f" />
        <path d="M24 18h72L72 58q-2 4-6 4H54q-4 0-6-4z" fill={p.color} /><path d="M24 18h72L72 58q-2 4-6 4H54q-4 0-6-4z" fill={luz} />
        <path d="M31 14h58L60 54z" fill="#fffaf2" /><ellipse cx="60" cy="18" rx="36" ry="5" fill="none" stroke="#fff" strokeWidth="2" />
      </>}
      {p.dibujo === "moka" && <>
        <path d="M40 66h40l8 44H32z" fill={p.color} /><path d="M40 66h40l8 44H32z" fill={luz} />
        <path d="M34 24h50l-6 38H42z" fill={p.color} /><path d="M34 24h50l-6 38H42z" fill={luz} /><path d="M34 24l-10 5 14 12z" fill={p.color} />
        <rect x="38" y="60" width="44" height="8" rx="2" fill="#33505e" /><path d="M38 24l6-10h28l8 10z" fill={p.color} /><circle cx="59" cy="10" r="5" fill="#22343d" />
        <path d="M82 28h16q4 0 3 5l-5 27" fill="none" stroke="#22343d" strokeWidth="7" strokeLinecap="round" />
        <path d="M56 68h8l3 42H53zM55 24h9l-2 36h-5z" fill="#fff" opacity=".25" />
      </>}
      {p.dibujo === "prensa" && <>
        <rect x="58" y="4" width="4" height="24" fill={p.color} /><circle cx="60" cy="7" r="6" fill="#22343d" />
        <rect x="36" y="30" width="46" height="76" rx="6" fill={vidrio} stroke="#7fb0c6" strokeWidth="1.500" /><path d="M36 54h46v46q0 6-6 6H42q-6 0-6-6z" fill="#6b3216" opacity=".85" />
        <rect x="32" y="24" width="54" height="9" rx="4" fill={p.color} /><path d="M32 84h54v7H32z" fill={p.color} /><path d="M82 42q22 2 19 24-2 18-19 20" fill="none" stroke="#22343d" strokeWidth="6" />
        <path d="M42 36h5v62h-5z" fill="#fff" opacity=".5" />
      </>}
      {p.dibujo === "molino" && <>
        <path d="M60 14l34-6" stroke="#8fa6b2" strokeWidth="5" strokeLinecap="round" /><path d="M94 2v12" stroke="#b5662f" strokeWidth="10" strokeLinecap="round" />
        <rect x="55" y="12" width="10" height="12" fill="#8fa6b2" /><path d="M42 30q0-8 18-8t18 8v36H42z" fill={p.color} /><path d="M42 30q0-8 18-8t18 8v36H42z" fill={luz} />
        <rect x="40" y="66" width="40" height="6" rx="2" fill="#c7d6de" /><path d="M43 72h34v32q0 6-6 6H49q-6 0-6-6z" fill="#b5662f" /><path d="M43 72h34v32q0 6-6 6H49q-6 0-6-6z" fill={luz} />
      </>}
      {p.dibujo === "taza" && <>
        <path d="M82 52q24-4 22 16-2 18-28 20" fill="none" stroke={p.color} strokeWidth="8" /><path d="M24 42h62v34q0 32-31 32T24 76z" fill={p.color} /><path d="M24 42h62v34q0 32-31 32T24 76z" fill={luz} />
        <ellipse cx="55" cy="42" rx="31" ry="8" fill="#fff1e6" /><ellipse cx="55" cy="43" rx="26" ry="5.500" fill="#6b3216" />
        <path d="M46 30q-6-7 0-13t0-13M62 30q-6-7 0-13t0-13" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity=".7" />
      </>}
    </svg>
  );
}
