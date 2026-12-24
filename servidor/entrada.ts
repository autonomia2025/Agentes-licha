// Revisa y ordena lo que llega por WhatsApp y correo antes de pasárselo al agente.
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { esAutomatico, sinCitas } from "../lib/correo.ts";
import { limpiar } from "../lib/negocio.ts";
import type { Base } from "./base.ts";
import { leerCorreo } from "./canales.ts";
import { escuchar, pensar, type Entrante } from "./conversaciones.ts";
import { cerebroPara } from "./ia.ts";
import { leerConexiones } from "./puertas.ts";
import { recibir } from "./tienda.ts";

const igual = (a: Buffer, b: Buffer) => a.length === b.length && timingSafeEqual(a, b);
export function firmaKapso(cuerpo: Buffer, firma: string | null): boolean {
  const s = process.env.KAPSO_WEBHOOK_SECRET;
  return !!s && igual(createHmac("sha256", s).update(cuerpo).digest(), Buffer.from(firma ?? "", "hex"));
}
/** Firma de Resend (formato svix). Rechaza avisos de hace más de 5 minutos, para que nadie repita uno viejo. */
export function firmaCorreo(cuerpo: string, h: Headers, ahora: number): boolean {
  const s = process.env.CORREO_WEBHOOK_SECRET, id = h.get("svix-id"), t = h.get("svix-timestamp");
  if (!s || !id || !t || !(Math.abs(ahora / 1000 - Number(t)) < 300)) return false;
  const debe = createHmac("sha256", Buffer.from(s.replace(/^whsec_/, ""), "base64")).update(`${id}.${t}.${cuerpo}`).digest();
  return (h.get("svix-signature") ?? "").split(" ").some((x) => x.startsWith("v1,") && igual(debe, Buffer.from(x.slice(3), "base64")));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Nodo = Record<string, any>;
const NOMBRES: Record<string, string> = { image: "una foto", audio: "un audio", video: "un video", document: "un documento", sticker: "un sticker", location: "una ubicación" };
const IDENTIDAD = /^[A-Z]{2}\.[A-Za-z0-9.]{4,150}$/;
export function leerWhatsapp(x: unknown): Entrante[] {
  const d = x as Nodo, lista: Nodo[] = Array.isArray(d?.data) ? d.data : [d];
  return lista.flatMap((e) => {
    const m = e?.message, tel = String(m?.from ?? e?.conversation?.phone_number ?? "").replace(/\D/g, "");
    // WhatsApp permite ocultar el número: entonces llega un identificador, sirve para responder pero no para saber quién es.
    const oculto = String(m?.from_user_id ?? e?.conversation?.business_scoped_user_id ?? "");
    const destino = tel.length >= 8 ? `+${tel}` : IDENTIDAD.test(oculto) ? oculto : "";
    if (!m?.id || !destino || (m.kapso?.direction && m.kapso.direction !== "inbound")) return [];
    // Mensajes viejos importados, o que ya atiende otra aplicación: no se contestan.
    if (m.kapso?.origin === "history_sync" || m.kapso?.passive) return [];
    if (e.phone_number_id && e.phone_number_id !== process.env.KAPSO_PHONE_NUMBER_ID) return [];
    const texto = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title;
    const que = NOMBRES[m.type] ?? "algo que no se puede leer aquí", pie = m[m.type]?.caption ?? m.kapso?.transcript?.text;
    return [{ canal: "whatsapp" as const, destino, externo: `wa-${m.id}`, nombre: e.conversation?.contact_name ?? e.conversation?.username ?? (tel ? undefined : "Cliente de WhatsApp"), ...(typeof texto === "string" && texto.trim() ? { texto } : { texto: `(Envió ${que})${pie ? ` ${pie}` : ""}`, paraPersona: `Envió ${que}` }) }];
  });
}

/** Alguien apretó "Dejar de recibir" en WhatsApp. Volver a aceptar no se toma de aquí: el permiso lo da la tienda. */
export async function recibirPreferencia(b: Base, x: Nodo, ahora: number): Promise<void> {
  const tel = String(x?.contact?.phone_number ?? x?.contact?.wa_id ?? x?.phone_number ?? "").replace(/\D/g, "");
  if (x?.marketing_preference?.status !== "stopped" || tel.length < 8 || x.phone_number_id !== process.env.KAPSO_PHONE_NUMBER_ID) return;
  if ((await leerConexiones(b.q)).real) await recibir(b, { id: `baja-wa-${x.marketing_preference.sequence ?? randomUUID()}`, tema: "chat/baja", ocurrido: ahora, datos: { phone: `+${tel}` } });
}

const BAJA = /^(baja|stop|parar|no molestar|darme de baja|dar de baja|no me escriban( mas)?|no quiero (recibir )?mas (mensajes|correos))[.! ]*$/;
/** Lo que queda por hacer después de contestarle al servicio que avisó. */
export type Despues = (() => Promise<void>) | null;
/** Guarda el mensaje. Responderlo queda para después: si eso se cae, la tarea programada lo retoma. */
export async function recibirMensaje(b: Base, m: Entrante, ahora: number): Promise<Despues> {
  const c = await leerConexiones(b.q);
  if (!c.real) return null;
  const campo = m.canal === "correo" ? "correo" : "telefono";
  // Si dos fichas comparten el número no se sabe cuál es: se trata como alguien nuevo.
  const ps = await b.q(`select id from personas where ${campo} = $1 limit 2`, [m.destino]);
  const personaId = ps.length === 1 ? ps[0].id : undefined;
  const oculto = m.canal === "whatsapp" && !m.destino!.startsWith("+");
  // Pedir la baja no depende de que la IA lo entienda.
  // Con el número oculto solo se sabe quién es si antes comprobó su identidad en esa conversación.
  const conocida = personaId ?? (oculto ? (await b.q("select verificado from conversaciones where canal = 'whatsapp' and destino = $1 and verificado is not null order by actualizada desc limit 1", [m.destino]))[0]?.verificado : undefined);
  if (BAJA.test(limpiar(m.texto).trim()) && (conocida || !oculto)) await recibir(b, { id: `baja-${randomUUID()}`, tema: "chat/baja", ocurrido: ahora, datos: conocida ? { persona: conocida } : m.canal === "correo" ? { email: m.destino } : { phone: m.destino } });
  const r = await escuchar(b, { ...m, personaId, sinVerificar: m.canal === "correo" }, ahora);
  return r?.falta ? () => pensar(b, r.id, ahora, cerebroPara(c)) : null;
}

export async function recibirAvisoCorreo(b: Base, e: { type?: string; data?: Nodo }, ahora: number): Promise<Despues> {
  const d = e.data ?? {};
  if (!(await leerConexiones(b.q)).real) return null;
  if (e.type === "email.bounced" || e.type === "email.complained") {
    // Insistir a una casilla que rebota o que marcó spam daña todos los correos de la tienda.
    for (const para of [d.to].flat().filter((x) => typeof x === "string")) {
      const correo = para.toLowerCase();
      if (e.type === "email.complained") await recibir(b, { id: `baja-${randomUUID()}`, tema: "chat/baja", ocurrido: ahora, datos: { email: correo } });
      else await b.q("update personas set permiso_correo = false, correo_desde = greatest(correo_desde, $2) where correo = $1", [correo, new Date(ahora)]);
      await b.q("insert into registro (quien, accion, detalle, persona_id) select 'Correo', $1, correo, id from personas where correo = $2", [e.type === "email.bounced" ? "Un correo rebotó" : "Marcó un correo como no deseado", correo]);
    }
    return null;
  }
  if (e.type !== "email.received" || !d.email_id) return null;
  const de = /<?([^\s<>"]+@[^\s<>"]+)>?\s*$/.exec(String(d.from))?.[1]?.toLowerCase(), asunto = String(d.subject ?? "").slice(0, 200);
  if (!de || de === /<?([^\s<>]+@[^\s<>]+)>?$/.exec(process.env.CORREO_DESDE ?? "")?.[1]?.toLowerCase()) return null;
  const m = await leerCorreo(String(d.email_id));
  if (esAutomatico(de, asunto, m.headers ?? {})) return null;
  const texto = sinCitas(m.text || String(m.html ?? "").replace(/<(style|script)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>|<\/p>|<\/div>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&"));
  const adjuntos = Array.isArray(d.attachments) && d.attachments.some((a: Nodo) => !/^image\/(gif|svg)/.test(a.content_type ?? ""));
  return recibirMensaje(b, {
    canal: "correo", destino: de, externo: `co-${d.email_id}`, nombre: /^"?([^"<]+?)"?\s*</.exec(String(d.from))?.[1], hilo: { asunto, id: m.message_id ?? d.message_id },
    texto: texto || asunto || "(Correo vacío)", ...(adjuntos && { paraPersona: "Envió un archivo adjunto" }),
  }, ahora);
}
