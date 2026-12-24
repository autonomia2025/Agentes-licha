// Guarda las conversaciones y las hace avanzar. Qué puede hacer el agente está en lib/herramientas.ts.
import { createHash, randomUUID } from "node:crypto";
import { atender, conversacionNueva, type CanalChat, type Cerebro, type Conversacion, type Efecto, type Ficha, type Mensaje, type Mundo, type Solicitud } from "../lib/agente.ts";
import { cerebroSimulado } from "../lib/cerebro-simulado.ts";
import { guiones } from "../lib/conversaciones-simuladas.ts";
import { avisarCarrito } from "../lib/herramientas.ts";
import { MAX_FALLOS } from "../lib/mundo.ts";
import type { Saber } from "../lib/negocio.ts";
import { resolver } from "../lib/resolver.ts";
import type { Caso } from "../lib/seguimientos.ts";
import { fichaPedido, pendienteDe } from "../lib/tienda.ts";
import type { Base, Consulta, Fila } from "./base.ts";
import { entregarRespuestas } from "./canales.ts";
import { hacerGestion } from "./gestiones.ts";
import { enlaceCarrito, enlacePago, enlaceProducto } from "./pagar.ts";
import { leerConexiones } from "./puertas.ts";
import { leerReglas } from "./seguimientos.ts";
import { anotarAviso, despachoDe, pedidoDe, procesarAvisos } from "./tienda.ts";

const DIA = 86_400_000;
const huella = (t: string) => createHash("sha256").update(t).digest("hex");

const mensajeDe = (r: Fila): Mensaje => ({ de: r.de, texto: r.texto, cuando: +r.cuando, ...r.extra, ...((r.salida === "pendiente" || r.salida === "fallido") && { salida: r.salida }) });
const conversacionDe = (r: Fila, mensajes: Mensaje[]): Conversacion => ({
  ...conversacionNueva(r.id, r.canal, +r.creada), ...r.datos, nombre: r.nombre, estado: r.estado, motivo: r.motivo ?? undefined,
  personaId: r.persona_id ?? undefined, verificado: r.verificado ?? undefined, mensajes, creada: +r.creada, actualizada: +r.actualizada,
});
const solicitudDe = (r: Fila): Solicitud => ({ id: r.id, conversacionId: r.conversacion_id, tipo: r.tipo, estado: r.estado, detalle: r.detalle, motivo: r.motivo, pedido: r.pedido ?? undefined, productoId: r.producto ?? undefined, opcion: r.opcion ?? undefined, monto: r.monto === null ? undefined : Number(r.monto), creada: +r.creada, quien: r.quien ?? undefined, ...(r.gestion && { gestion: r.gestion, nota: r.nota ?? undefined }) });

async function leerUna(q: Consulta, id: string): Promise<{ conv: Conversacion; version: number } | null> {
  const [r] = await q("select * from conversaciones where id = $1", [id]);
  if (!r) return null;
  const dichos = await q("select * from dichos where conversacion_id = $1 order by id", [id]);
  return { conv: conversacionDe(r, dichos.map(mensajeDe)), version: r.version };
}

/** Guarda solo si nadie la cambió mientras tanto. */
async function guardar(q: Consulta, c: Conversacion, version: number, nuevos: Mensaje[], quien?: string): Promise<boolean> {
  const { id, canal: _c, nombre, personaId, verificado, estado, motivo, mensajes: _m, creada: _a, actualizada, ...datos } = c;
  const hecho = await q(`update conversaciones set nombre = $3, persona_id = coalesce($4, persona_id), verificado = $5, estado = $6, motivo = $7, datos = $8, actualizada = $9, version = version + 1
    where id = $1 and version = $2 returning 1`, [id, version, nombre, personaId ?? null, verificado ?? null, estado, motivo ?? null, JSON.stringify(datos), new Date(actualizada)]);
  if (!hecho.length) return false;
  for (const { de, texto, cuando, ...extra } of nuevos) await q("insert into dichos (conversacion_id, de, quien, texto, extra, cuando, salida) select $1,$2,$3,$4,$5,$6, case when c.destino is not null then 'pendiente' end from conversaciones c where c.id = $1", [id, de, de === "persona" ? quien ?? null : null, texto, JSON.stringify(extra), new Date(cuando)]);
  return true;
}

export async function leerSaber(q: Consulta): Promise<Saber[]> {
  return (await q("select id, pregunta, respuesta from respuestas order by creada desc limit 300")).map((r) => ({ id: r.id, pregunta: r.pregunta, respuesta: r.respuesta }));
}

async function fichas(q: Consulta, donde: string, valores: unknown[], ahora: number): Promise<Ficha[]> {
  const ps = await q(`select p.*, x.nombre as persona from pedidos p join personas x on x.id = p.persona_id where ${donde} order by p.creado desc limit 20`, valores);
  const ds = (await q("select * from despachos where pedido = any($1)", [ps.map((p) => p.externo)])).map(despachoDe);
  return ps.map((p) => fichaPedido(pedidoDe(p), ds, p.persona, ahora));
}

async function mundo(b: Base, ahora: number): Promise<Mundo> {
  const { config } = await leerReglas(b.q);
  return {
    ahora, config, saber: await leerSaber(b.q),
    async verificar(numero, correo) {
      const h = huella(correo);
      // El intento se anota antes de mirar: probar muchos a la vez no sirve.
      const n = await b.tx(async (q) => {
        await q("select pg_advisory_xact_lock(7302, hashtext($1))", [h]);
        await q("insert into verificaciones (huella, cuando) values ($1, $2)", [h, new Date(ahora)]);
        return (await q("select count(*)::int as n from verificaciones where huella = $1 and cuando > $2", [h, new Date(ahora - DIA)]))[0].n as number;
      });
      if (n > MAX_FALLOS) return "bloqueado";
      const [f] = await fichas(b.q, "p.numero = $1 and x.correo = $2", [numero, correo], ahora);
      if (f) await b.q("delete from verificaciones where huella = $1", [h]);
      return f ?? null;
    },
    enlacePago: (c) => enlacePago(b, c, ahora),
    enlaceProducto,
    async pendiente(personaId) {
      const cs = await b.q("select referencia, flujo, inicio, compro, cerrado from casos where persona_id = $1 and flujo in ('checkout', 'carrito') and inicio > $2", [personaId, new Date(ahora - 7 * DIA)]);
      const ks = await b.q("select externo, productos, total, enlace from carritos where externo = any($1) and not comprado", [cs.map((c) => c.referencia).filter(Boolean)]);
      return pendienteDe(cs.map((c) => ({ flujo: c.flujo, referencia: c.referencia, inicio: +c.inicio, compro: c.compro, cerrado: c.cerrado }) as Caso),
        (ref) => { const k = ks.find((x) => x.externo === ref); return k && { productos: k.productos, total: +k.total, enlace: k.enlace ?? enlaceCarrito(k.productos) ?? undefined }; }, ahora);
    },
    pedidos: (personaId) => fichas(b.q, "p.persona_id = $1", [personaId], ahora),
  };
}

/** Anota en la misma operación lo que el agente decidió. Devuelve los avisos que falta aplicar. */
async function anotarEfectos(q: Consulta, c: Conversacion, efectos: Efecto[], ahora: number): Promise<string[]> {
  const avisos: string[] = [];
  for (const e of efectos) {
    if (e.tipo === "solicitud") {
      const s = e.solicitud;
      await q("insert into solicitudes (id, conversacion_id, tipo, estado, detalle, motivo, pedido, producto, opcion, monto, creada, quien) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
        [randomUUID(), c.id, s.tipo, s.estado, s.detalle, s.motivo, s.pedido ?? null, s.productoId ?? null, s.opcion ?? null, s.monto ?? null, new Date(ahora), s.estado === "aprobada" ? "Agente" : null]);
      await q("insert into registro (quien, accion, detalle, persona_id) values ('Agente', $1, $2, $3)", [s.estado === "aprobada" ? "Hizo una gestión" : "Pidió una decisión", s.detalle, c.verificado ?? null]);
    } else {
      const id = `chat-${randomUUID()}`;
      await anotarAviso({ q } as Base, { id, tema: e.tema, ocurrido: ahora, datos: JSON.parse(JSON.stringify(e.datos)) });
      avisos.push(id);
    }
  }
  return avisos;
}
async function aplicarAvisos(b: Base, c: Conversacion, avisos: string[]) {
  for (const id of avisos) await procesarAvisos(b, id);
  // Recién ahora existe la ficha de quien dejó su contacto. Sirve para ordenar, no prueba identidad.
  if (avisos.length && !c.verificado && (c.contacto.correo || c.contacto.telefono)) {
    const tel = c.contacto.telefono && (c.contacto.telefono.length === 9 ? `+56${c.contacto.telefono}` : `+${c.contacto.telefono}`);
    await b.q("update conversaciones set persona_id = (select id from personas where correo = $2 or ($2::text is null and telefono = $3) limit 1) where id = $1 and verificado is null", [c.id, c.contacto.correo ?? null, tel ?? null]);
  }
}

export interface Entrante {
  id?: string; canal: CanalChat; texto: string; externo?: string;
  /** Persona dueña del número de WhatsApp desde donde escribe. El canal ya comprobó quién es. */
  personaId?: string;
  /** El correo del remitente se puede falsificar: orienta, pero no prueba quién es. */
  sinVerificar?: boolean;
  /** A dónde se responde: teléfono o correo. */
  destino?: string; hilo?: { asunto?: string; id?: string }; nombre?: string;
  /** Esto lo tiene que ver una persona, por ejemplo una foto o un audio. */
  paraPersona?: string;
}

const MES = 30 * DIA;
/** La conversación de ese número o correo. Dos mensajes a la vez no abren dos. */
async function abrir(b: Base, m: Entrante, ahora: number): Promise<string> {
  return b.tx(async (q) => {
    await q("select pg_advisory_xact_lock(7303, hashtext($1))", [`${m.canal}:${m.destino}`]);
    const [c] = await q("select id from conversaciones where canal = $1 and destino = $2 and actualizada > $3 order by actualizada desc limit 1", [m.canal, m.destino, new Date(ahora - MES)]);
    if (c) { if (m.hilo) await q("update conversaciones set hilo = $2 where id = $1", [c.id, JSON.stringify(m.hilo)]); return c.id; }
    const id = randomUUID(), [p] = m.personaId ? await q("select nombre from personas where id = $1", [m.personaId]) : [];
    const contacto = m.canal === "correo" ? { correo: m.destino } : m.destino!.startsWith("+") ? { telefono: m.destino!.replace(/\D/g, "") } : {};
    await q("insert into conversaciones (id, canal, persona_id, verificado, nombre, estado, datos, creada, actualizada, destino, hilo) values ($1,$2,$3,$4,$5,'agente',$6,$7,$7,$8,$9)",
      [id, m.canal, p ? m.personaId : null, p && !m.sinVerificar ? m.personaId : null, p?.nombre ?? (m.nombre?.slice(0, 60) || m.destino), JSON.stringify({ contacto }), new Date(ahora), m.destino, m.hilo ? JSON.stringify(m.hilo) : null]);
    return id;
  });
}

/** Recibe un mensaje, deja que el agente responda y guarda todo. */
export async function hablar(b: Base, m: Entrante, ahora: number, cerebro: Cerebro | null = cerebroSimulado): Promise<string | null> {
  const r = await escuchar(b, m, ahora);
  if (r?.falta) await pensar(b, r.id, ahora, cerebro);
  return r?.id ?? null;
}

/** Solo guarda el mensaje. `falta` dice si el agente todavía tiene que responderlo. */
export async function escuchar(b: Base, m: Entrante, ahora: number): Promise<{ id: string; falta: boolean } | null> {
  const texto = m.texto.trim().slice(0, 1000);
  if (!texto) return null;
  const id = m.destino ? await abrir(b, m, ahora) : m.id ?? randomUUID();
  const nueva = await b.tx(async (q) => {
    if (m.externo && (await q("select 1 from dichos where externo = $1", [m.externo])).length) return false;
    const [p] = m.personaId ? await q("select nombre from personas where id = $1", [m.personaId]) : [];
    await q("insert into conversaciones (id, canal, persona_id, verificado, nombre, estado, creada, actualizada) values ($1,$2,$3,$3,$4,'agente',$5,$5) on conflict (id) do nothing",
      [id, m.canal, p ? m.personaId : null, p?.nombre ?? "Visita web", new Date(ahora)]);
    // Si contesta un mensaje de la tienda, el agente tiene que saber qué le dijeron.
    if (p && m.canal !== "web") await q(`insert into dichos (conversacion_id, externo, de, texto, cuando) select $1, 'seg-' || m.clave, 'agente', m.texto, m.cuando from mensajes m join casos c on c.id = m.caso_id
      where c.persona_id = $2 and m.canal = $3 and m.estado = 'enviado' and m.cuando between $4 and $5 and m.cuando > coalesce((select max(cuando) from dichos where conversacion_id = $1), 'epoch') order by m.cuando desc limit 1 on conflict do nothing`,
      [id, m.personaId, m.canal, new Date(ahora - 7 * DIA), new Date(ahora)]);
    const puesto = await q("insert into dichos (conversacion_id, externo, de, texto, cuando) values ($1,$2,'cliente',$3,$4) on conflict (externo) do nothing returning 1", [id, m.externo ?? null, texto, new Date(ahora)]);
    if (!puesto.length) return false; // repetido: no debe tocar nada, o anularía la respuesta en curso
    // Al volver a escribir, una conversación cerrada se abre de nuevo con el agente.
    // El tope de respuestas seguidas es por conversación: después de un día sin hablar, parte de cero.
    await q(`update conversaciones set datos = datos || '{"turno":0}' where id = $1 and actualizada < $2`, [id, new Date(ahora - DIA)]);
    await q("update conversaciones set version = version + 1, actualizada = $2, estado = case when estado = 'cerrada' then 'agente' else estado end, motivo = case when estado = 'cerrada' then null else motivo end where id = $1", [id, new Date(ahora)]);
    if (p) await anotarAviso({ q } as Base, { id: `chat-resp-${id}-${ahora}`, tema: "chat/respuesta", ocurrido: ahora, datos: { persona: m.personaId } });
    return true;
  });
  if (!nueva) return { id, falta: false };
  if (m.personaId) await procesarAvisos(b, `chat-resp-${id}-${ahora}`);
  if (m.paraPersona) await b.q("update conversaciones set estado = 'persona', motivo = $2, version = version + 1 where id = $1", [id, m.paraPersona]);
  return { id, falta: !m.paraPersona };
}

export async function pensar(b: Base, id: string, ahora: number, cerebro: Cerebro | null): Promise<void> {
  const antes = await leerUna(b.q, id);
  if (!antes) return;
  if (!cerebro) return void await b.q("update conversaciones set estado = 'persona', motivo = 'La inteligencia artificial está apagada', version = version + 1 where id = $1 and estado = 'agente'", [id]);
  const r = await atender(antes.conv, await mundo(b, ahora), cerebro);
  if (r.conv === antes.conv) return;
  // Si mientras pensaba llegó otro mensaje o una persona tomó el caso, esta respuesta ya no vale.
  const avisos = await b.tx(async (q) => (await guardar(q, r.conv, antes.version, r.conv.mensajes.slice(antes.conv.mensajes.length))) ? anotarEfectos(q, r.conv, r.efectos, ahora) : null);
  if (avisos) { await aplicarAvisos(b, r.conv, avisos); await entregarRespuestas(b, ahora, id); }
}

/** Si el servidor se cayó justo al responder, nadie queda hablando solo. */
export async function atenderPendientes(b: Base, ahora: number, cerebro: Cerebro | null = cerebroSimulado): Promise<void> {
  const lista = await b.q(`select id from conversaciones c where estado = 'agente' and actualizada between $1 and $2
    and (select de from dichos d where d.conversacion_id = c.id order by d.id desc limit 1) = 'cliente' limit 50`, [new Date(ahora - DIA), new Date(ahora - 120_000)]);
  for (const { id } of lista) await pensar(b, id, ahora, cerebro);
}

// ---------- Lo que hace el equipo ----------
async function cambiar(b: Base, id: string, f: (c: Conversacion, q: Consulta) => Promise<{ conv: Conversacion; efectos?: Efecto[] } | string>, ahora: number, quien: string): Promise<string | null> {
  const r = await b.tx(async (q) => {
    const [ok] = await q("select id from conversaciones where id = $1 for update", [id]);
    const x = ok && (await leerUna(q, id));
    if (!x) return "Esa conversación ya no existe.";
    const h = await f(x.conv, q);
    if (typeof h === "string") return h;
    await guardar(q, h.conv, x.version, h.conv.mensajes.slice(x.conv.mensajes.length), quien);
    return { conv: h.conv, avisos: await anotarEfectos(q, h.conv, h.efectos ?? [], ahora) };
  });
  if (typeof r === "string") return r;
  await aplicarAvisos(b, r.conv, r.avisos);
  await entregarRespuestas(b, ahora, id);
  return null;
}
const anotar = (q: Consulta, quien: string, accion: string, detalle: string, persona?: string) => q("insert into registro (quien, accion, detalle, persona_id) values ($1,$2,$3,$4)", [quien, accion, detalle.slice(0, 500), persona ?? null]);

export const responderPersona = (b: Base, quien: string, id: string, texto: string, ahora: number) => cambiar(b, id, async (c, q) => {
  await anotar(q, quien, "Respondió una conversación", c.nombre, c.personaId);
  return { conv: { ...c, estado: "persona", motivo: undefined, actualizada: ahora, mensajes: [...c.mensajes, { de: "persona", texto, cuando: ahora }] } };
}, ahora, quien);

export type EstadoChat = Conversacion["estado"];
export const cambiarEstado = (b: Base, quien: string, id: string, estado: EstadoChat, ahora: number) => cambiar(b, id, async (c, q) => {
  await anotar(q, quien, { agente: "Devolvió una conversación al agente", persona: "Tomó una conversación", cerrada: "Cerró una conversación" }[estado], c.nombre, c.personaId);
  const resuelto = estado === "cerrada" && c.reclamo && c.verificado;
  return { conv: { ...c, estado, motivo: undefined, ...(resuelto && { reclamo: false }) }, efectos: resuelto ? [{ tipo: "evento", tema: "chat/resuelto", datos: { persona: c.verificado } }] : [] };
}, ahora, quien);

export async function resolverSolicitud(b: Base, quien: string, id: string, acepta: boolean, texto: string, ensenar: boolean, ahora: number): Promise<string | null> {
  const [s] = await b.q("select conversacion_id from solicitudes where id = $1", [id]);
  if (!s) return "Eso ya no existe.";
  const real = (await leerConexiones(b.q)).real;
  const error = await cambiar(b, s.conversacion_id, async (c, q) => {
    const sol = solicitudDe((await q("select * from solicitudes where id = $1", [id]))[0]);
    const [pedido] = sol.pedido && c.verificado ? await fichas(q, "p.numero = $1 and p.persona_id = $2", [sol.pedido, c.verificado], ahora) : [];
    const r = resolver(c, sol, acepta, texto, quien, (await leerReglas(q)).config, ahora, pedido);
    if (typeof r === "string") return r;
    // Con la tienda real, aprobar no es hacer: queda anotado lo que falta en Shopify.
    const gestion = real && acepta && ["cancelacion", "direccion", "devolucion"].includes(sol.tipo) ? "pendiente" : null;
    await q("update solicitudes set estado = $2, quien = $3, resuelta = $4, gestion = $5 where id = $1", [id, r.solicitud.estado, quien, new Date(ahora), gestion]);
    if (sol.tipo === "duda" && ensenar) await q("insert into respuestas (pregunta, respuesta, quien) values ($1,$2,$3)", [sol.detalle, texto.trim(), quien]);
    await anotar(q, quien, sol.tipo === "duda" ? "Respondió una duda" : acepta ? "Aprobó una solicitud" : "Rechazó una solicitud", sol.detalle, c.personaId);
    return r;
  }, ahora, quien);
  if (!error && real) await hacerGestion(b, id, ahora);
  return error;
}

/** Le cuenta al cliente que lo aprobado ya está hecho. */
export const contarHecho = (b: Base, quien: string, conversacion: string, texto: string, ahora: number) => cambiar(b, conversacion, async (c) => ({ conv: { ...c, actualizada: ahora, mensajes: [...c.mensajes, { de: "persona", texto, cuando: ahora }] } }), ahora, quien);

export const quitarDelCarrito = (b: Base, id: string, i: number, ahora: number) => cambiar(b, id, async (c) => {
  const conv = { ...c, carrito: c.carrito.filter((_, k) => k !== i) };
  return { conv, efectos: [avisarCarrito(conv, ahora)] };
}, ahora, "Cliente");

export async function olvidar(b: Base, id: string): Promise<void> { await b.q("delete from respuestas where id = $1", [id]); }

export async function leerConversaciones(q: Consulta, ahora: number): Promise<{ chats: Conversacion[]; solicitudes: Solicitud[] }> {
  const filas = await q(`select * from conversaciones where actualizada > $1 or estado = 'persona' or id in (select conversacion_id from solicitudes where estado = 'espera' or gestion = 'a_mano')
    order by actualizada desc limit 200`, [new Date(ahora - 30 * DIA)]);
  const ids = filas.map((c) => c.id);
  const dichos = await q("select * from (select d.*, row_number() over (partition by conversacion_id order by id desc) as n from dichos d where conversacion_id = any($1)) x where n <= 80 order by id", [ids]);
  const de = Map.groupBy(dichos, (d) => d.conversacion_id);
  return {
    // Lo que el agente usa por dentro no hace falta en la pantalla.
    chats: filas.map((r) => ({ ...conversacionDe(r, (de.get(r.id) ?? []).map(mensajeDe)), hechos: [], memoria: {} })),
    solicitudes: (await q(`select s.*, p.externo from solicitudes s join conversaciones c on c.id = s.conversacion_id left join pedidos p on s.gestion is not null and p.numero = s.pedido and p.persona_id = c.verificado
      where s.conversacion_id = any($1) order by s.creada desc`, [ids])).map((r) => ({ ...solicitudDe(r), ...(r.externo && process.env.SHOPIFY_TIENDA && { enlace: `https://admin.shopify.com/store/${process.env.SHOPIFY_TIENDA.replace(".myshopify.com", "")}/orders/${r.externo}` }) })),
  };
}

/** Una visita que nunca dijo quién era se borra a los 90 días. */
export async function limpiarConversaciones(b: Base, ahora: number): Promise<void> {
  await b.q("delete from conversaciones where persona_id is null and actualizada < $1", [new Date(ahora - 90 * DIA)]);
  await b.q("delete from verificaciones where cuando < $1", [new Date(ahora - 2 * DIA)]);
}

/** Conversaciones de muestra para la tienda simulada. */
export async function sembrarConversaciones(b: Base, ahora: number, base = ahora): Promise<void> {
  if ((await b.q("select 1 from conversaciones limit 1")).length) return;
  for (const g of guiones(ahora, base).filter((x) => !x.carrito)) {
    const [p] = g.correo ? await b.q("select id from personas where correo = $1", [g.correo]) : [];
    const id = randomUUID();
    for (const [k, texto] of g.dice.entries()) await hablar(b, { id, canal: g.canal, texto, personaId: p?.id }, ahora - (g.hace - k) * 60_000);
  }
}
