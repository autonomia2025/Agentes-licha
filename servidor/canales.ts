// Lo único que envía mensajes de verdad. Vuelve a comprobar la puerta en cada envío: apagarla corta de inmediato.
import { armarCorreo, asuntoDe } from "../lib/correo.ts";
import { comoPlantilla, plantillasDe } from "../lib/plantillas.ts";
import { flujo } from "../lib/seguimientos.ts";
import { contacto } from "../lib/tienda.ts";
import type { Config, FlujoId } from "../lib/tipos.ts";
import { enlaceBaja, enlaceEnvio } from "./baja.ts";
import type { Base } from "./base.ts";
import { ErrorServicio, pedir, sitio, web } from "./pedir.ts";
import { enlaceCarrito, enlaceProducto } from "./pagar.ts";
import { abierta, leerConexiones } from "./puertas.ts";
import { leerAjustes, simulada, type Entrega } from "./seguimientos.ts";

const VENTANA = 24 * 3_600_000;

// ---------- Correo (Resend) ----------
const claveCorreo = () => ({ Authorization: `Bearer ${process.env.CORREO_API_KEY}` });
export async function enviarCorreo(x: { para: string; asunto: string; texto: string; clave: string; boton?: { texto: string; url: string }; baja?: string; porque?: string; firma?: string; responde?: string }): Promise<string> {
  const { text, html } = armarCorreo(x);
  const headers = {
    ...(x.baja && { "List-Unsubscribe": `<${x.baja}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }),
    ...(x.responde && { "In-Reply-To": x.responde, References: x.responde }),
  };
  // La clave evita que un reintento mande dos veces el mismo correo.
  const r = await pedir("El correo", `${sitio("correo")}/emails`, { claves: { ...claveCorreo(), "Idempotency-Key": x.clave.slice(0, 256) }, repetible: true, cuerpo: { from: process.env.CORREO_DESDE, to: [x.para], subject: x.asunto.slice(0, 200), text, html, headers } });
  return r.id;
}
export const leerCorreo = (id: string) => pedir("El correo", `${sitio("correo")}/emails/receiving/${encodeURIComponent(id)}`, { claves: claveCorreo(), repetible: true });
export async function comprobarCorreo(): Promise<{ ok: boolean; nota: string }> {
  const de = /@([\w.-]+)>?$/.exec(process.env.CORREO_DESDE ?? "")?.[1]?.toLowerCase();
  if (!de) return { ok: false, nota: "CORREO_DESDE debe tener la forma: Mi tienda <hola@mitienda.cl>." };
  const d = (await pedir("El correo", `${sitio("correo")}/domains`, { claves: claveCorreo(), repetible: true })).data?.find((x: { name: string }) => x.name === de);
  if (!d) return { ok: false, nota: `El dominio ${de} no está agregado en la cuenta de correo.` };
  return d.status === "verified" ? { ok: true, nota: `Listo para enviar desde ${de}.` } : { ok: false, nota: `El dominio ${de} todavía no está verificado.` };
}

// ---------- WhatsApp (Kapso) ----------
async function whatsapp(cuerpo: Record<string, unknown>): Promise<string> {
  const r = await pedir("WhatsApp", `${sitio("kapso")}/${process.env.KAPSO_PHONE_NUMBER_ID}/messages`, { claves: { "X-API-Key": process.env.KAPSO_API_KEY! }, cuerpo: { messaging_product: "whatsapp", recipient_type: "individual", ...cuerpo } });
  return r.messages?.[0]?.id;
}
const solo = (tel: string) => tel.replace(/\D/g, "");
export const textoWhatsapp = (para: string, texto: string) => whatsapp({ ...(/^\+?\d+$/.test(para) ? { to: solo(para) } : { recipient: para }), type: "text", text: { body: texto, preview_url: true } });
export async function plantillaWhatsapp(para: string, x: { flujo: FlujoId; paso: number; texto: string; enlace?: string; config: Config }): Promise<string> {
  const p = comoPlantilla(plantillasDe(x.config, x.flujo), x.flujo, x.paso, x.texto);
  if (!p) throw new Error("Ese mensaje no tiene una plantilla aprobada.");
  const u = x.enlace ? new URL(x.enlace) : undefined;
  return whatsapp({ to: solo(para), type: "template", template: { name: p.plantilla.nombre, language: { code: "es_CL" }, components: [
    { type: "body", parameters: Object.entries(p.datos).map(([parameter_name, text]) => ({ type: "text", parameter_name, text })) },
    ...(p.plantilla.boton ? [{ type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: (u && (u.pathname + u.search).slice(1)) || "cart" }] }] : []),
  ] } });
}
export async function comprobarWhatsapp(): Promise<{ ok: boolean; nota: string }> {
  const r = await pedir("WhatsApp", `${sitio("kapso")}/${process.env.KAPSO_PHONE_NUMBER_ID}?fields=display_phone_number,verified_name,quality_rating`, { claves: { "X-API-Key": process.env.KAPSO_API_KEY! }, repetible: true });
  return { ok: !!r.display_phone_number, nota: r.display_phone_number ? `Número ${r.display_phone_number} (${r.verified_name ?? "sin nombre visible"}).` : "No encontró ese número." };
}

// ---------- Seguimientos ----------
/** Cómo se entregan los seguimientos hoy: de verdad si hay tienda real, de mentira si no. */
export async function entregaPara(b: Base): Promise<Entrega> {
  const c = await leerConexiones(b.q);
  if (!c.real && !c.problema) return simulada;
  return async (m) => {
    const canal = m.canal === "whatsapp" ? "whatsapp" as const : "correo" as const;
    if (!abierta(await leerConexiones(b.q), canal)) throw new Error("Esa conexión está apagada.");
    const [p] = await b.q("select correo, telefono, permiso_correo, permiso_whatsapp, correo_desde from personas where id = $1", [m.persona]), { config } = await leerAjustes(b.q);
    const f = flujo(m.flujo), venta = f.tipo === "venta", enlace = f.boton && (await enlaceDe(b, m, f.boton.a, canal));
    if (canal === "whatsapp") {
      if (!p?.telefono || !p.permiso_whatsapp) throw new Error("Ya no hay permiso para escribirle por WhatsApp.");
      await plantillaWhatsapp(p.telefono, { flujo: m.flujo, paso: m.paso, texto: m.texto, enlace, config });
    } else {
      // Los permisos pudieron cambiar desde que se preparó.
      const k = p && contacto({ correo: p.correo, permisoCorreo: p.permiso_correo, permisoWhatsapp: false, correoDesde: +p.correo_desde }, m.flujo, m.referencia);
      if (!p?.correo || (venta && !k.permiso && !k.dejoSuCompra)) throw new Error("Ya no hay permiso para escribirle por correo.");
      const baja = venta ? enlaceBaja(m.persona) : undefined;
      if (venta && !baja) throw new Error("Falta CRON_SECRET: sin él no se puede ofrecer la baja.");
      await enviarCorreo({ para: p.correo, asunto: asuntoDe(m.flujo), texto: m.texto, clave: `seguimiento/${m.clave}`, baja, firma: config.vendedora, ...(k.dejoSuCompra && { porque: "Te escribimos porque dejaste este correo al empezar tu compra." }), boton: enlace ? { url: enlace, texto: f.boton!.texto } : undefined });
    }
  };
}
/** A dónde lleva el botón de cada mensaje. */
async function enlaceDe(b: Base, m: { flujo: FlujoId; referencia: string }, a: "compra" | "producto" | "envio", canal: string): Promise<string | undefined> {
  if (a === "envio") {
    if (canal === "whatsapp") return enlaceEnvio(m.referencia);
    return (await b.q("select url from despachos where externo = $1", [m.referencia]))[0]?.url ?? undefined;
  }
  const tienda = web("TIENDA_URL");
  if (a === "compra") {
    const [c] = await b.q("select enlace, productos from carritos where externo = $1", [m.referencia]);
    return c?.enlace ?? (c && enlaceCarrito(c.productos)) ?? tienda;
  }
  const [c] = await b.q("select producto from casos where flujo = $1 and referencia = $2 limit 1", [m.flujo, m.referencia]);
  return (c && enlaceProducto(c.producto)) ?? tienda;
}

// ---------- Respuestas de una conversación ----------
/** Entrega las respuestas pendientes de WhatsApp y correo. Una que quedó a la mitad no se repite sola. */
export async function entregarRespuestas(b: Base, ahora: number, conversacion?: string): Promise<void> {
  for (;;) {
    const [d] = await b.q(`update dichos set salida = 'enviando' where id = (select id from dichos where salida = 'pendiente' ${conversacion ? "and conversacion_id = $1" : ""} order by id limit 1 for update skip locked)
      returning id, conversacion_id, texto, de`, conversacion ? [conversacion] : []);
    if (!d) return;
    const [c] = await b.q("select canal, destino, hilo, (select max(cuando) from dichos where conversacion_id = c.id and de = 'cliente') as ultimo from conversaciones c where id = $1", [d.conversacion_id]);
    try {
      if (!c.destino) throw new Error("No hay a quién responderle.");
      if (!abierta(await leerConexiones(b.q), c.canal)) throw new Error(`Falta encender ${c.canal === "whatsapp" ? "WhatsApp" : "el correo"}.`);
      if (c.canal === "whatsapp") {
        if (ahora - +c.ultimo > VENTANA) throw new Error("Pasaron más de 24 horas: WhatsApp ya no permite responder con texto libre.");
        await textoWhatsapp(c.destino, d.texto);
      } else await enviarCorreo({ para: c.destino, asunto: `Re: ${String(c.hilo?.asunto ?? "Tu consulta").replace(/^(re:\s*)+/i, "")}`, texto: d.texto, clave: `respuesta/${d.id}`, responde: c.hilo?.id, ...(d.de === "agente" && { firma: (await leerAjustes(b.q)).config.vendedora }) });
      await b.q("update dichos set salida = 'enviado' where id = $1", [d.id]);
    } catch (e) {
      const nota = (e instanceof ErrorServicio || e instanceof Error ? e.message : "No se pudo enviar.").slice(0, 200);
      await b.q("update dichos set salida = 'fallido', extra = extra || $2 where id = $1", [d.id, JSON.stringify({ nota })]);
      // Que alguien del equipo lo vea: el cliente se quedó sin respuesta.
      await b.q("update conversaciones set estado = 'persona', motivo = 'No se pudo enviar la respuesta', version = version + 1 where id = $1", [d.conversacion_id]);
    }
  }
}
