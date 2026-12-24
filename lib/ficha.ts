// La ficha de la tienda: todo lo que cambia de una tienda a otra. El código no conoce marcas ni productos.
// La ficha real es privada: vive en la base de datos y en un archivo *.privada.json que no se sube al repositorio.
import type { Config, Producto, Tono } from "./tipos.ts";

export interface Dato { tema: string; nombre: string; reconoce: string; respuesta: string | null; /** Es lo que la tienda publica sobre salud. */ salud?: boolean }
export interface Mejora { id: string; titulo: string; veces?: number; cita?: string; antes: string; despues: string; efecto: string }
export interface Experimento { agente: { personas: number; dias: number[] }; control: { personas: number; dias: number[] }; margenPorPedido: number; costos: number }
export interface Plazos { preparar: number; quieto: number; aduana: number; reparto: number; aviso: number; total: number }

export interface Ficha {
  nombre: string;
  /** Una tienda inventada, para la demostración del repositorio. */
  ficticia?: boolean;
  logo?: string;
  fuente?: "Hanken Grotesk" | "DM Sans";
  /** Colores: [modo claro, modo oscuro]. */
  colores?: Partial<Record<Color, [string, string]>>;
  portada: { titulo: string; texto: string; imagen?: string; descripcion?: string };
  productos: Producto[];
  /** Palabras de los nombres que no alcanzan para saber de qué producto se habla. */
  comunes: string[];
  voz: { saludo: Record<Tono, string>; ejemplo: Record<Tono, string>; recomienda: Record<Tono, string> };
  /** Cómo ayuda a elegir. La primera regla que calza gana. */
  asesoria: { pregunta: string; opciones: string[]; empieza: string; reglas: { reconoce: string; producto: string }[] };
  informacion: Dato[];
  plazos: Plazos;
  /** Conversaciones de muestra que dependen del catálogo. */
  muestras: { duda: string; compra: string[]; rebaja: string; simulados: string[] };
  resultados: Experimento | null;
  mejoras: Mejora[];
  config?: Partial<Config>;
}

export const COLORES = ["cielo", "fondo", "sol", "menta", "tinta", "suave", "acento", "boton", "sobre-boton", "serie-a", "serie-b", "burbuja", "luz-a", "luz-b", "orbe-a", "orbe-b", "orbe-c"] as const;
export type Color = (typeof COLORES)[number];

const HEX = /^#[0-9a-f]{6}$/i;
const luz = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contraste = (a: string, b: string) => { const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/** Lo que impide usar una ficha. Vacío si está bien. */
export function revisarFicha(x: unknown): string[] {
  const f = x as Ficha, p: string[] = [];
  const texto = (v: unknown, que: string, max = 400) => { if (typeof v !== "string" || !v.trim() || v.length > max) p.push(`Falta o es muy largo: ${que}.`); };
  const regla = (v: unknown, que: string) => { try { if (typeof v !== "string" || !v) throw 0; new RegExp(v); } catch { p.push(`No se entiende la regla de ${que}.`); } };
  const imagen = (v: unknown, que: string) => { if (v !== undefined && !(typeof v === "string" && v.length < 400_000 && /^data:image\/(webp|png|jpeg|avif);base64,[A-Za-z0-9+/=]+$/.test(v))) p.push(`La imagen de ${que} no sirve.`); };
  if (!f || typeof f !== "object") return ["El archivo no es una ficha."];
  try {
    texto(f.nombre, "nombre de la tienda", 60); texto(f.portada.titulo, "título de portada", 90); texto(f.portada.texto, "texto de portada");
    imagen(f.portada.imagen, "portada"); imagen(f.logo, "logo");
    if (f.fuente && !["Hanken Grotesk", "DM Sans"].includes(f.fuente)) p.push("Esa letra no está disponible.");
    for (const [k, v] of Object.entries(f.colores ?? {})) if (!(COLORES as readonly string[]).includes(k) || !Array.isArray(v) || v.length !== 2 || !v.every((c) => HEX.test(c))) p.push(`Color no válido: ${k}.`);
    if (!p.length && f.colores) for (const [a, b, que] of [["tinta", "fondo", "texto"], ["suave", "fondo", "texto secundario"], ["sobre-boton", "boton", "botones"], ["acento", "fondo", "acento"]] as [Color, Color, string][]) {
      const x = f.colores[a], y = f.colores[b];
      if (x && y) for (const i of [0, 1]) if (contraste(x[i], y[i]) < 4.5) p.push(`No se lee bien (${que}, modo ${i ? "oscuro" : "claro"}).`);
    }
    if (!f.productos.length) p.push("No hay productos.");
    const ids = f.productos.map((q) => q.id);
    if (new Set(ids).size !== ids.length) p.push("Hay productos repetidos.");
    for (const q of f.productos) {
      texto(q.nombre, `nombre de ${q.id}`, 90); imagen(q.imagen, q.nombre);
      if (!/^[a-z0-9-]+$/.test(q.id)) p.push(`Identificador no válido: ${q.id}.`);
      if (!(q.precio > 0)) p.push(`Falta el precio de ${q.nombre}.`);
      if (q.costo !== null && !(q.costo >= 0)) p.push(`El costo de ${q.nombre} debe ser un número o quedar vacío (null).`);
      if (q.stock !== null && !(q.stock >= 0)) p.push(`El stock de ${q.nombre} debe ser un número o quedar vacío (null).`);
      if (q.vende !== undefined) texto(q.vende, `argumento de ${q.nombre}`, 600);
      if (q.combina !== undefined && (q.combina === q.id || !ids.includes(q.combina))) p.push(`${q.nombre} combina con algo que no existe.`);
      if (q.reconoce !== undefined) regla(q.reconoce, q.nombre);
      q.antes?.opciones.forEach((o) => regla(o.reconoce, o.nombre));
    }
    regla(f.asesoria.empieza, "asesoría");
    for (const r of f.asesoria.reglas) { regla(r.reconoce, "asesoría"); if (!ids.includes(r.producto)) p.push(`La asesoría recomienda algo que no existe: ${r.producto}.`); }
    for (const d of f.informacion) { regla(d.reconoce, d.nombre); if (d.respuesta !== null) texto(d.respuesta, d.nombre, 600); }
    for (const id of f.muestras.simulados) if (!ids.includes(id)) p.push(`La simulación usa algo que no existe: ${id}.`);
    if (!Object.values(f.plazos).every((n) => Number.isInteger(n) && n > 0) || f.plazos.aviso > f.plazos.total) p.push("Revisa los plazos.");
    for (const g of [f.voz.saludo, f.voz.ejemplo, f.voz.recomienda]) for (const t of ["cercano", "formal", "experto"] as const) texto(g[t], `voz, tono ${t}`);
  } catch { p.push("A la ficha le faltan partes."); }
  return p;
}

/** Los colores de la tienda como variables de estilo. */
export const estiloDe = (f: Ficha) => `:root{${Object.entries(f.colores ?? {}).map(([k, [a, b]]) => `--${k}:light-dark(${a},${b})`).join(";")}${f.fuente ? `;--fuente:"${f.fuente} Variable","${f.fuente}",system-ui,sans-serif` : ""}}`;
