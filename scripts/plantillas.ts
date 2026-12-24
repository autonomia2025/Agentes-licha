// Muestra los mensajes de WhatsApp que Meta debe aprobar antes de usarlos. Se registran en la cuenta del dueño.
//   npm run plantillas [-- tienda.privada.json]
import { readFile } from "node:fs/promises";
import { usarFicha } from "../lib/datos.ts";
import { PLANTILLAS } from "../lib/plantillas.ts";
import { web } from "../servidor/pedir.ts";

if (process.argv[2]) usarFicha(JSON.parse(await readFile(process.argv[2], "utf8")));
console.log(`${PLANTILLAS.length} plantillas. Idioma: Spanish (CHL), código es_CL.\n`);
for (const p of PLANTILLAS) console.log([`${p.nombre}  [${p.categoria}]`, p.texto, `Ejemplos: ${p.ejemplo.map((e, i) => `{{${i + 1}}} = ${e}`).join(", ")}`, p.boton && `Botón con dirección variable: "${p.boton}" → ${web("TIENDA_URL") ?? "https://TU-TIENDA"}/{{1}}`].filter(Boolean).join("\n"), "\n");
