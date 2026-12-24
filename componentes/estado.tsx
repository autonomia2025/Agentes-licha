"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ACTIVIDAD, CHATS, CONFIG_INICIAL, MEJORAS, PENDIENTES, type Chat, type Mejora, type Pendiente } from "../lib/datos.ts";
import type { Config } from "../lib/tipos.ts";

export const VISTAS = ["inicio", "conversaciones", "ventas", "pedidos", "clientes", "mejoras", "agente", "tienda"] as const;
export type Vista = (typeof VISTAS)[number];
type Suceso = (typeof ACTIVIDAD)[number];

interface Estado {
  vista: Vista; ir: (v: Vista) => void;
  config: Config; cambiar: (c: Partial<Config>) => void;
  pendientes: Pendiente[]; resolver: (p: Pendiente, aceptado: boolean) => void;
  chats: Chat[]; editarChat: (id: string, f: (c: Chat) => Chat) => void;
  actividad: Suceso[]; registrar: (texto: string, tipo: Suceso["tipo"]) => void;
  mejoras: (Mejora & { aplicada?: boolean })[]; aplicarMejora: (id: string, si: boolean) => void;
  preguntarDuda: (texto: string) => void;
  avisar: (texto: string, deshacer?: () => void) => void;
}
const Ctx = createContext<Estado | null>(null);
export const useEstado = () => useContext(Ctx)!;

const hora = () => new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false });

export function Proveedor({ children }: { children: ReactNode }) {
  const [vista, setVista] = useState<Vista>("inicio");
  const [config, setConfig] = useState(CONFIG_INICIAL);
  const [pendientes, setPendientes] = useState(PENDIENTES);
  const [chats, setChats] = useState(CHATS);
  const [actividad, setActividad] = useState(ACTIVIDAD);
  const [mejoras, setMejoras] = useState<Estado["mejoras"]>(MEJORAS);
  const [aviso, setAviso] = useState<{ texto: string; deshacer?: () => void; n: number } | null>(null);

  useEffect(() => {
    const leer = () => {
      const h = location.hash.slice(1) as Vista;
      setVista(VISTAS.includes(h) ? h : "inicio");
    };
    leer();
    addEventListener("hashchange", leer);
    return () => removeEventListener("hashchange", leer);
  }, []);
  useEffect(() => {
    if (!aviso) return;
    const t = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(t);
  }, [aviso]);

  const ir = useCallback((v: Vista) => { location.hash = v; setVista(v); scrollTo(0, 0); }, []);
  const avisar = useCallback((texto: string, deshacer?: () => void) => setAviso({ texto, deshacer, n: Date.now() }), []);
  const registrar = useCallback((texto: string, tipo: Suceso["tipo"]) => setActividad((a) => [{ hora: hora(), texto, tipo }, ...a].slice(0, 30)), []);

  const valor = useMemo<Estado>(() => ({
    vista, ir, config, pendientes, chats, actividad, mejoras, avisar, registrar,
    cambiar: (c) => setConfig((x) => ({ ...x, ...c })),
    resolver: (p, aceptado) => {
      setPendientes((l) => l.filter((x) => x.id !== p.id));
      avisar(aceptado ? p.hecho : `${p.titulo}: ${p.rechazar.toLowerCase()}`, () => setPendientes((l) => (l.some((x) => x.id === p.id) ? l : [p, ...l])));
    },
    editarChat: (id, f) => setChats((l) => l.map((c) => (c.id === id ? f(c) : c))),
    aplicarMejora: (id, si) => setMejoras((l) => l.map((m) => (m.id === id ? { ...m, aplicada: si } : m))),
    preguntarDuda: (texto) => setPendientes((l) => l.some((p) => p.detalle === texto) ? l : [{
      id: `d${Date.now()}`, titulo: "No sé qué responder", quien: "1 comprador preguntó", detalle: texto,
      sugerencia: "Lo que respondas lo usaré desde ahora.", aceptar: "Sí", rechazar: "No", hecho: "Respuesta aprendida",
    }, ...l]),
  }), [vista, ir, config, pendientes, chats, actividad, mejoras, avisar, registrar]);

  return (
    <Ctx.Provider value={valor}>
      {children}
      <div role="status">
        {aviso && (
          <div className="tostada vidrio fila" key={aviso.n}>
            <span className="crece">{aviso.texto}</span>
            {aviso.deshacer && <button className="boton" onClick={() => { aviso.deshacer!(); setAviso(null); }}>Deshacer</button>}
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}
