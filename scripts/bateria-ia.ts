// Repite la batería de conversaciones con la IA de verdad, en la tienda inventada: no usa datos de clientes. Tiene costo.
//   npm run bateria-ia [-- texto]     (texto: solo las conversaciones cuyo nombre lo contiene)
import { cerebroIA } from "../lib/ia.ts";
import { BATERIA } from "../pruebas/bateria.ts";
import { charla, fallas } from "../pruebas/charlar.ts";
import { comprobarIA, llamarIA } from "../servidor/ia.ts";

if (!process.env.OPENROUTER_API_KEY || !process.env.IA_MODELO) { console.error("Faltan OPENROUTER_API_KEY e IA_MODELO."); process.exit(1); }
const c = await comprobarIA();
console.log(c.nota);
if (!c.ok) process.exit(1);
const filtro = process.argv[2]?.toLowerCase(), lista = BATERIA.filter((x) => !filtro || x.nombre.toLowerCase().includes(filtro)), cerebro = cerebroIA(llamarIA);
let i = 0, mal = 0, corregidas = 0;
await Promise.all([1, 2, 3, 4].map(async () => {
  for (let x = lista[i++]; x; x = lista[i++]) {
    const f = await charla(x.dice, { cerebro }).catch((e) => String(e)), m = typeof f === "string" ? [f] : fallas(x, f);
    if (typeof f !== "string") corregidas += f.conv.mensajes.filter((y) => y.pasos?.some((p) => p.texto.startsWith("No envió"))).length;
    console.log(`${m.length ? "MAL " : "Bien"}  ${x.grupo}: ${x.nombre}`);
    if (m.length) { mal++; console.log(m.map((y) => `      ${y}`).join("\n")); if (typeof f !== "string") console.log(f.conv.mensajes.map((y) => `      ${y.de}: ${y.texto}`).join("\n")); }
  }
}));
console.log(`\n${lista.length - mal} de ${lista.length} bien. El revisor frenó ${corregidas} respuestas antes de que salieran.`);
if (mal) process.exitCode = 1;
