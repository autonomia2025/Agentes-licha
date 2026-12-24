"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ACTIVIDAD, CHATS, CONFIG_INICIAL, MEJORAS, PENDIENTES, type Chat, type Mejora, type Pendiente } from "../lib/datos.ts";
import { mensajeriaSimulada, type Envio } from "../lib/conexiones.ts";
import { CASOS, enviarAhora, procesar, RELOJ_INICIAL, type Caso, type FlujoId } from "../lib/seguimientos.ts";
import type { Config } from "../lib/tipos.ts";

export const VISTAS = ["inicio", "conversaciones", "acciones", "pedidos", "clientes", "mejoras", "agente", "tienda"] as const;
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
  casos: Caso[]; reloj: number; envios: Envio[]; apagados: FlujoId[];
  avanzar: (horas: number) => void; editarCaso: (id: string, c: Partial<Caso>) => void;
  enviarCaso: (id: string) => void; alternarFlujo: (id: FlujoId) => void; reiniciar: () => void;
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
  const [seg, setSeg] = useState({ casos: CASOS, reloj: RELOJ_INICIAL, envios: [] as Envio[] });
  const [apagados, setApagados] = useState<FlujoId[]>([]);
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
    ...seg, apagados,
    avanzar: (horas) => {
      const m = mensajeriaSimulada(seg.envios);
      let casos = seg.casos;
      const fin = seg.reloj + horas * 3_600_000;
      for (let t = seg.reloj; t <= fin; t += 900_000) casos = procesar(casos, t, config, m, apagados);
      const nuevos = m.enviados.length - seg.envios.length;
      setSeg({ casos, reloj: fin, envios: m.enviados });
      avisar(nuevos === 0 ? "No había nada que enviar" : nuevos === 1 ? "Se envió 1 mensaje de prueba" : `Se enviaron ${nuevos} mensajes de prueba`);
    },
    editarCaso: (id, c) => setSeg((s) => ({ ...s, casos: s.casos.map((x) => (x.id === id ? { ...x, ...c } : x)) })),
    enviarCaso: (id) => {
      const m = mensajeriaSimulada(seg.envios);
      const r = enviarAhora(seg.casos.find((c) => c.id === id)!, seg.casos, seg.reloj, config, m, apagados);
      setSeg({ ...seg, casos: seg.casos.map((c) => (c.id === id ? r.caso : c)), envios: m.enviados });
      avisar(r.motivo ?? `Mensaje de prueba enviado a ${r.caso.persona}`);
    },
    alternarFlujo: (id) => setApagados((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])),
    reiniciar: () => setSeg({ casos: CASOS, reloj: RELOJ_INICIAL, envios: [] }),
  }), [vista, ir, config, pendientes, chats, actividad, mejoras, avisar, registrar, seg, apagados]);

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
