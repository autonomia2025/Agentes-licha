"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ACTIVIDAD, CHATS, CONFIG_INICIAL, MEJORAS, PENDIENTES, type Chat, type Mejora, type Pendiente } from "../lib/datos.ts";
import { mensajeriaSimulada, type Envio } from "../lib/conexiones.ts";
import { avanzar, iniciar, type Demo } from "../lib/demostracion.ts";
import { enviarAhora, type Caso, type FlujoId } from "../lib/seguimientos.ts";
import { sincronizar, verTienda, type Vista as VistaTienda } from "../lib/tienda.ts";
import type { AccionesPanel, DatosPanel, Marcas, Respuesta } from "../lib/panel.ts";
import type { Config } from "../lib/tipos.ts";

export const VISTAS = ["inicio", "conversaciones", "acciones", "pedidos", "clientes", "mejoras", "agente", "tienda"] as const;
export type Vista = (typeof VISTAS)[number];
type Suceso = (typeof ACTIVIDAD)[number];

export interface Servidor { datos: DatosPanel; acciones: AccionesPanel }

interface Estado {
  servidor?: Servidor; pedir: (f: (a: AccionesPanel) => Promise<Respuesta>) => Promise<Respuesta | undefined>;
  vista: Vista; ir: (v: Vista) => void;
  config: Config; cambiar: (c: Partial<Config>) => void;
  pendientes: Pendiente[]; resolver: (p: Pendiente, aceptado: boolean) => void;
  chats: Chat[]; editarChat: (id: string, f: (c: Chat) => Chat) => void;
  actividad: Suceso[]; registrar: (texto: string, tipo: Suceso["tipo"]) => void;
  mejoras: (Mejora & { aplicada?: boolean })[]; aplicarMejora: (id: string, si: boolean) => void;
  preguntarDuda: (texto: string) => void;
  vistaTienda: VistaTienda; tomarAlerta: (pedido: string, tipo: string) => void;
  casoElegido: string; elegirCaso: (id: string) => void;
  casos: Caso[]; reloj: number; envios: Envio[]; apagados: FlujoId[];
  avanzar: (horas: number) => void; editarCaso: (id: string, c: Marcas) => void;
  enviarCaso: (id: string) => void; alternarFlujo: (id: FlujoId) => void; reiniciar: () => void;
  avisar: (texto: string, deshacer?: () => void) => void;
}
const Ctx = createContext<Estado | null>(null);
export const useEstado = () => useContext(Ctx)!;

const hora = () => new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false });

export function Proveedor({ servidor: inicial, children }: { servidor?: Servidor; children: ReactNode }) {
  const [vista, setVista] = useState<Vista>("inicio");
  const [config, setConfig] = useState(inicial?.datos.config ?? CONFIG_INICIAL);
  const [pendientes, setPendientes] = useState(PENDIENTES);
  const [chats, setChats] = useState(CHATS);
  const [actividad, setActividad] = useState(ACTIVIDAD);
  const [mejoras, setMejoras] = useState<Estado["mejoras"]>(MEJORAS);
  const [demo, setDemo] = useState<Demo | null>(() => (inicial ? null : iniciar(CONFIG_INICIAL)));
  const [casoElegido, setCasoElegido] = useState("");
  const [apagados, setApagados] = useState<FlujoId[]>(inicial?.datos.apagados ?? []);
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

  // Con servidor, cada cambio se guarda en la base y la pantalla muestra lo que quedó guardado.
  const [datos, setDatos] = useState(inicial?.datos);
  const porGuardar = useRef<Partial<Config>>({});
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined);
  const acciones = inicial?.acciones;
  const recibir = useCallback((d: DatosPanel) => {
    setDatos(d); setApagados(d.apagados);
    setConfig({ ...d.config, ...porGuardar.current });
  }, []);
  const pedir = useCallback(async (f: (a: AccionesPanel) => Promise<Respuesta>) => {
    if (!acciones) return;
    try {
      const r = await f(acciones);
      if (r?.datos) recibir(r.datos);
      if (r?.error ?? r?.hecho) avisar((r.error ?? r.hecho)!);
      return r;
    } catch { avisar("Sin conexión. El cambio no se guardó."); }
  }, [acciones, avisar, recibir]);
  const guardar = useCallback((c: Partial<Config>) => {
    porGuardar.current = { ...porGuardar.current, ...c };
    clearTimeout(reloj.current);
    reloj.current = setTimeout(async () => {
      const x = porGuardar.current;
      porGuardar.current = {};
      const r = await pedir((a) => a.config(x));
      if (!r || r.error) pedir((a) => a.refrescar());
    }, "activo" in c ? 0 : 600);
  }, [pedir]);
  useEffect(() => {
    if (!acciones) return;
    const t = setInterval(() => { if (!document.hidden) acciones.refrescar().then((r) => r?.datos && recibir(r.datos), () => {}); }, 60_000);
    return () => clearInterval(t);
  }, [acciones, recibir]);

  const seg = useMemo(() => {
    if (datos) return { casos: datos.casos, reloj: datos.reloj, envios: datos.envios, vistaTienda: datos.tienda };
    const d = demo!;
    return { casos: d.tienda.casos, reloj: d.reloj, envios: d.envios, vistaTienda: verTienda(d.tienda, d.reloj, d.tomadas) };
  }, [datos, demo]);

  const valor = useMemo<Estado>(() => ({
    vista, ir, config, pendientes, chats, actividad, mejoras, avisar, registrar,
    servidor: acciones && datos && { datos, acciones }, pedir,
    cambiar: (c) => { setConfig((x) => ({ ...x, ...c })); if (acciones) guardar(c); },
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
    ...seg, apagados, casoElegido,
    elegirCaso: (id) => { setCasoElegido(id); if (id && vista !== "acciones") ir("acciones"); },
    tomarAlerta: (pedido, tipo) => {
      if (acciones) return void pedir((a) => a.tomar(pedido, tipo));
      setDemo((d) => d && { ...d, tomadas: { ...d.tomadas, [`${pedido}:${tipo}`]: "ti" } });
      avisar("Anotado: lo llevas tú");
    },
    avanzar: (horas) => {
      const d = avanzar(demo!, demo!.reloj + horas * 3_600_000, config, apagados);
      const nuevos = d.envios.length - demo!.envios.length;
      setDemo(d);
      avisar(nuevos === 0 ? "No había nada que enviar" : nuevos === 1 ? "Se envió 1 mensaje de prueba" : `Se enviaron ${nuevos} mensajes de prueba`);
    },
    editarCaso: (id, c) => acciones ? void pedir(async (a) => { let r: Respuesta = {}; for (const [k, v] of Object.entries(c)) r = await a.marcar(id, k as keyof Marcas, v); return r; }) : setDemo((d) => {
      const tienda = structuredClone(d!.tienda), { reclamo, baja, ...resto } = c;
      const caso = tienda.casos.find((x) => x.id === id)!, p = tienda.personas.find((x) => x.id === caso.personaId);
      Object.assign(caso, resto);
      if (p) { p.reclamo = reclamo ?? p.reclamo; p.baja = baja ?? p.baja; } // vale para todo lo de esa persona
      sincronizar(tienda, { nuevoId: () => crypto.randomUUID() });
      return { ...d!, tienda };
    }),
    enviarCaso: (id) => {
      if (acciones) return void pedir((a) => a.enviar(id));
      const m = mensajeriaSimulada(seg.envios);
      const r = enviarAhora(seg.casos.find((c) => c.id === id)!, seg.casos, seg.reloj, config, m, apagados);
      setDemo((d) => ({ ...d!, tienda: { ...d!.tienda, casos: d!.tienda.casos.map((c) => (c.id === id ? r.caso : c)) }, envios: m.enviados }));
      avisar(r.motivo ?? `Mensaje de prueba enviado a ${r.caso.persona}`);
    },
    alternarFlujo: (id) => acciones ? void pedir((a) => a.flujo(id)) : setApagados((l) => (l.includes(id) ? l.filter((x) => x !== id) : [...l, id])),
    reiniciar: () => { setDemo(iniciar(config)); setCasoElegido(""); },
  }), [vista, ir, config, pendientes, chats, actividad, mejoras, avisar, registrar, seg, apagados, acciones, datos, pedir, guardar, demo, casoElegido]);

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
