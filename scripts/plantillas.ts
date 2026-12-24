// Muestra los mensajes de WhatsApp que Meta debe aprobar. Con WhatsApp encendido, el sistema los manda solo.
//   npm run plantillas [-- tienda.privada.json]
import { readFile } from "node:fs/promises";
import { CONFIG_INICIAL, FICHA, usarFicha } from "../lib/datos.ts";
import { plantillasDe } from "../lib/plantillas.ts";

if (process.argv[2]) usarFicha(JSON.parse(await readFile(process.argv[2], "utf8")));
const lista = plantillasDe({ ...CONFIG_INICIAL, ...FICHA.config });
console.log(`${lista.length} plantillas. Idioma: Spanish (CHL), código es_CL.\n`);
for (const p of lista) console.log([`${p.nombre}  [${p.categoria}]`, p.texto, `Ejemplos: ${Object.entries(p.ejemplo).map(([k, v]) => `${k} = ${v}`).join(", ")}`, p.boton && `Botón: ${p.boton}`].filter(Boolean).join("\n"), "\n");
