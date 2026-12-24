// Prepara la base y entrega el enlace para que el dueño cree su clave.
//   npm run preparar -- correo@tienda.cl "Nombre" [--prueba]
import { correoValido, invitar, limpiarCorreo } from "../servidor/acceso.ts";
import { abrirBase, migrar } from "../servidor/base.ts";
import { CONFIG_INICIAL } from "../lib/datos.ts";
import { sembrarConversaciones } from "../servidor/conversaciones.ts";
import { ponerFicha } from "../servidor/ficha.ts";
import { alimentarSimulacion } from "../servidor/tienda.ts";

const args = process.argv.slice(2);
const [correo = "", nombre = "Dueño"] = args.filter((a) => !a.startsWith("--"));
if (!correoValido(limpiarCorreo(correo))) { console.error('Uso: npm run preparar -- correo@tienda.cl "Nombre" [--prueba]'); process.exit(1); }

const b = await abrirBase();
const nuevas = await migrar(b);
console.log(nuevas.length ? `Tablas creadas: ${nuevas.join(", ")}` : "La base ya estaba al día.");
if (args.includes("--prueba")) {
  if (process.env.SHOPIFY_TIENDA) { console.error("Ya hay una tienda conectada: no se cargan datos inventados."); process.exit(1); }
  await b.q("insert into ajustes (config, simulacion) values ($1, now()) on conflict (id) do update set simulacion = coalesce(ajustes.simulacion, now())", [JSON.stringify(CONFIG_INICIAL)]);
  const ahora = Date.now();
  await ponerFicha(b);
  await alimentarSimulacion(b, ahora);
  await sembrarConversaciones(b, ahora);
  console.log("Tienda simulada en marcha, con personas inventadas.");
}
const token = await invitar(b, "Instalación", limpiarCorreo(correo), nombre, "dueno");
console.log(`\nAbre este enlace para crear la clave. Sirve una vez y vence en 3 días:\n${process.env.PANEL_URL ?? "http://localhost:3000"}/invitacion#${token}\n`);
await b.cerrar();
