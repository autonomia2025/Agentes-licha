// Carga la ficha privada de la tienda en la base de datos.
//   npm run ficha -- tienda.privada.json
import { readFile } from "node:fs/promises";
import { abrirBase, migrar } from "../servidor/base.ts";
import { guardarFicha } from "../servidor/ficha.ts";

const archivo = process.argv[2];
if (!archivo) { console.error("Uso: npm run ficha -- tienda.privada.json"); process.exit(1); }
const ficha = JSON.parse(await readFile(archivo, "utf8"));
const b = await abrirBase();
await migrar(b);
const problemas = await guardarFicha(b, ficha);
console.log(problemas.length ? `No se cargó:\n- ${problemas.join("\n- ")}` : `Ficha cargada: ${ficha.productos.length} productos.`);
await b.cerrar();
if (problemas.length) process.exit(1);
