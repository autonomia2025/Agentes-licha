"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Conversacion, Solicitud } from "../lib/agente.ts";
import { CONFIG_INICIAL, FICHA, usarFicha } from "../lib/datos.ts";
import type { Dato, Ficha, Mejora } from "../lib/ficha.ts";
import { mensajeriaSimulada, SIN_CONEXIONES, type Conexiones, type Envio, type Salida } from "../lib/conexiones.ts";
import * as demo_ from "../lib/demostracion.ts";
import type { Saber } from "../lib/negocio.ts";
import { enviarAhora, type Caso, type FlujoId } from "../lib/seguimientos.ts";
import { sincronizar, verTienda, type Vista as VistaTienda } from "../lib/tienda.ts";
import { ultimoQueHizo, type AccionesPanel, type DatosPanel, type Marcas, type Respuesta, type Suceso } from "../lib/panel.ts";
import type { Config } from "../lib/tipos.ts";

export const VISTAS = ["inicio", "conversaciones", "acciones", "pedidos", "clientes", "mejoras", "agente", "tienda"] as const;
export type Vista = (typeof VISTAS)[number];
type Demo = demo_.Demo;

export interface Servidor { datos: DatosPanel; acciones: AccionesPanel }

interface Estado {
  servidor?: Servidor; pedir: (f: (a: AccionesPanel) => Promise<Respuesta>) => Promise<Respuesta | undefined>;
  vista: Vista; ir: (v: Vista, parte?: string) => void;
  /** Con qué pestaña abrir la pantalla, si alguien la pidió. */
  parte: string;
  config: Config; cambiar: (c: Partial<Config>) => void;
  chats: Conversacion[]; solicitudes: Solicitud[]; saber: Saber[]; actividad: Suceso[];
  /** Lo que espera a una persona: decisiones y conversaciones entregadas. */
  esperan: { solicitudes: Solicitud[]; chats: Conversacion[] };
  chatElegido: string; elegirChat: (id: string) => void;
  resolver: (s: Solicitud, acepta: boolean, texto?: string, ensenar?: boolean) => Promise<boolean>;
  responderChat: (id: string, texto: string) => void; estadoChat: (id: string, e: Conversacion["estado"]) => void; olvidar: (id: string) => void;
  /** La conversación de quien prueba la tienda como comprador. */
  miChat?: Conversacion; pensando: string; hablar: (texto: string) => void; quitar: (i: number) => void; otroChat: () => void;
  informacion: Dato[]; informar: (tema: string, respuesta: string) => void;
  mejoras: (Mejora & { aplicada?: boolean })[]; aplicarMejora: (id: string, si: boolean) => void;
  vistaTienda: VistaTienda; tomarAlerta: (pedido: string, tipo: string) => void;
  casoElegido: string; elegirCaso: (id: string) => void;
  casos: Caso[]; reloj: number; envios: Envio[]; apagados: FlujoId[]; salida?: Salida; conexiones: Conexiones;
  avanzar: (horas: number) => void; editarCaso: (id: string, c: Marcas) => void;
  enviarCaso: (id: string) => void; alternarFlujo: (id: FlujoId) => void; reiniciar: () => void;
  avisar: (texto: string, deshacer?: () => void) => void;
}
const Ctx = createContext<Estado | null>(null);
export const useEstado = () => useContext(Ctx)!;

export function Proveedor({ servidor: inicial, ficha, children }: { servidor?: Servidor; ficha?: Ficha | null; children: ReactNode }) {
  const [informado, setInformado] = useState(inicial?.datos.informado ?? {});
  usarFicha(ficha, informado);
  const [vista, setVista] = useState<Vista>("inicio");
  const [parte, setParte] = useState("");
  const [config, setConfig] = useState<Config>(inicial?.datos.config ?? { ...CONFIG_INICIAL, ...ficha?.config });
  const [chatElegido, setChatElegido] = useState("");
  const [miId, setMiId] = useState("");
  const [pensando, setPensando] = useState("");
  const [resueltas, setResueltas] = useState<string[]>(inicial?.datos.resueltas ?? []);
  const mejoras = useMemo<Estado["mejoras"]>(() => FICHA.mejoras.map((m) => ({ ...m, aplicada: resueltas.includes(m.id) })), [resueltas, ficha]);
  const [demo, setDemo] = useState<Demo | null>(() => (inicial ? null : demo_.iniciar({ ...CONFIG_INICIAL, ...ficha?.config })));
  const [casoElegido, setCasoElegido] = useState("");
  const [apagados, setApagados] = useState<FlujoId[]>(inicial?.datos.apagados ?? []);
  const [aviso, setAviso] = useState<{ texto: string; deshacer?: () => void; n: number; sale?: boolean } | null>(null);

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
    const t = setTimeout(() => setAviso((x) => (aviso.sale ? null : x && { ...x, sale: true })), aviso.sale ? 220 : 5800);
    return () => clearTimeout(t);
  }, [aviso]);

  const ir = useCallback((v: Vista, p = "") => { location.hash = v; setVista(v); setParte(p); scrollTo(0, 0); }, []);
  const avisar = useCallback((texto: string, deshacer?: () => void) => setAviso({ texto, deshacer, n: Date.now() }), []);
  const ultima = useRef(demo);
  ultima.current = demo;
  // Las conversaciones de muestra las responde el agente al abrir la demostración.
  const muestra = demo && !demo.chats.length ? demo : null;
  useEffect(() => {
    if (!muestra) return;
    let sigue = true;
    demo_.sembrar(muestra, { ...CONFIG_INICIAL, ...FICHA.config }).then((d) => sigue && setDemo((x) => (x === muestra ? d : x)));
    return () => { sigue = false; };
  }, [muestra]);

  // Con servidor, cada cambio se guarda en la base y la pantalla muestra lo que quedó guardado.
  const [datos, setDatos] = useState(inicial?.datos);
  const porGuardar = useRef<Partial<Config>>({});
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined);
  const acciones = inicial?.acciones;
  const recibir = useCallback((d: DatosPanel) => {
    setInformado(d.informado);
    setResueltas(d.resueltas);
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
    const t = setInterval(() => { if (!document.hidden) acciones.refrescar().then((r) => r?.datos && recibir(r.datos), () => {}); }, vista === "conversaciones" || vista === "tienda" ? 10_000 : 60_000);
    return () => clearInterval(t);
  }, [acciones, recibir, vista]);

  const seg = useMemo(() => {
    if (datos) return { casos: datos.casos, reloj: datos.reloj, envios: datos.envios, vistaTienda: datos.tienda, chats: datos.chats, solicitudes: datos.solicitudes, saber: datos.saber, conexiones: datos.conexiones, salida: datos.salida };
    const d = demo!;
    return { conexiones: SIN_CONEXIONES, casos: d.tienda.casos, reloj: d.reloj, envios: d.envios, vistaTienda: verTienda(d.tienda, d.reloj, d.tomadas), chats: d.chats, solicitudes: d.solicitudes, saber: d.saber };
  }, [datos, demo]);
  const actividad = useMemo(() => ultimoQueHizo(seg.chats, seg.envios), [seg]);
  const esperan = useMemo(() => ({
    solicitudes: seg.solicitudes.filter((s) => s.estado === "espera" || s.gestion === "a_mano"),
    chats: seg.chats.filter((c) => c.estado === "persona" && c.mensajes.at(-1)?.de !== "persona"),
  }), [seg]);
  const cambiarDemo = useCallback((f: (d: Demo) => Demo) => setDemo((d) => d && f(d)), []);

  const hablar = useCallback(async (texto: string) => {
    if (pensando) return;
    setPensando(texto);
    if (acciones) {
      const r = await pedir((a) => a.hablar(miId || null, texto));
      if (r?.chat) setMiId(r.chat);
    } else {
      const id = miId || `chat${Date.now()}`;
      setMiId(id);
      const d = demo_.decir(ultima.current!, id, texto);
      setDemo(d);
      const [aplica] = await Promise.all([demo_.pensar(d, id, config), new Promise((r) => setTimeout(r, 650))]);
      cambiarDemo(aplica);
    }
    setPensando("");
  }, [acciones, cambiarDemo, config, miId, pedir, pensando]);

  const valor = useMemo<Estado>(() => ({
    vista, parte, ir, config, actividad, esperan, mejoras, avisar, chatElegido, pensando, hablar,
    miChat: seg.chats.find((c) => c.id === miId), otroChat: () => setMiId(""),
    elegirChat: (id) => { setChatElegido(id); if (id && vista !== "conversaciones") ir("conversaciones"); },
    quitar: (i) => acciones ? void pedir((a) => a.quitar(miId, i)) : cambiarDemo((d) => demo_.quitar(d, miId, i)),
    responderChat: (id, texto) => acciones ? void pedir((a) => a.responderChat(id, texto)) : cambiarDemo((d) => demo_.responderChat(d, id, texto)),
    estadoChat: (id, e) => {
      if (acciones) return void pedir((a) => a.estadoChat(id, e));
      cambiarDemo((d) => demo_.estadoChat(d, id, e));
      avisar({ agente: "El agente sigue desde aquí", persona: "Ahora respondes tú", cerrada: "Conversación resuelta" }[e]);
    },
    informacion: FICHA.informacion,
    informar: (tema, respuesta) => {
      if (acciones) return void pedir((a) => a.informar(tema, respuesta));
      setInformado((x) => ({ ...x, [tema]: respuesta }));
      avisar(respuesta.trim() ? "Guardado. El agente ya lo sabe." : "El agente volverá a preguntarte por esto.");
    },
    olvidar: (id) => acciones ? void pedir((a) => a.olvidar(id)) : cambiarDemo((d) => ({ ...d, saber: d.saber.filter((s) => s.id !== id) })),
    resolver: async (s, acepta, texto = "", ensenar = false) => {
      if (acciones) { const r = await pedir((a) => a.resolver(s.id, acepta, texto, ensenar)); return !!r && !r.error; }
      const r = demo_.decidirSolicitud(demo!, s.id, acepta, texto, ensenar, config);
      if (typeof r === "string") { avisar(r); return false; }
      setDemo(r);
      avisar(s.tipo === "duda" ? "Respuesta enviada" : acepta ? "Aprobado. Ya se le avisó." : "Rechazado. Ya se le avisó.");
      return true;
    },
    servidor: acciones && datos && { datos, acciones }, pedir,
    cambiar: (c) => { setConfig((x) => ({ ...x, ...c })); if (acciones) guardar(c); },
    aplicarMejora: (id, si) => {
      setResueltas((l) => (si ? [...l, id] : l.filter((x) => x !== id)));
      if (acciones) void pedir((a) => a.resolverMejora(id, si));
    },
    ...seg, apagados, casoElegido,
    elegirCaso: (id) => { setCasoElegido(id); if (id && vista !== "acciones") ir("acciones"); },
    tomarAlerta: (pedido, tipo) => {
      if (acciones) return void pedir((a) => a.tomar(pedido, tipo));
      setDemo((d) => d && { ...d, tomadas: { ...d.tomadas, [`${pedido}:${tipo}`]: "ti" } });
      avisar("Anotado: lo llevas tú");
    },
    avanzar: (horas) => {
      const d = demo_.avanzar(demo!, demo!.reloj + horas * 3_600_000, config, apagados);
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
    reiniciar: () => { setDemo(demo_.iniciar(config)); setCasoElegido(""); setChatElegido(""); setMiId(""); },
  }), [vista, parte, ir, config, actividad, esperan, mejoras, avisar, chatElegido, miId, pensando, hablar, cambiarDemo, seg, apagados, acciones, datos, pedir, guardar, demo, casoElegido, informado]);

  return (
    <Ctx.Provider value={valor}>
      {children}
      <div role="status">
        {aviso && (
          <div className="tostada vidrio fila" key={aviso.n} data-sale={aviso.sale || undefined}>
            <span className="crece">{aviso.texto}</span>
            {aviso.deshacer && <button className="boton" onClick={() => { aviso.deshacer!(); setAviso({ ...aviso, sale: true }); }}>Deshacer</button>}
          </div>
        )}
      </div>
    </Ctx.Provider>
  );
}
