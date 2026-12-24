// Comprueba cada conexión. Solo lee: no envía ni cambia nada.
//   npm run conexiones
import { PUERTAS } from "../lib/conexiones.ts";
import { abrirBase, migrar } from "../servidor/base.ts";
import { comprobar } from "../servidor/comprobar.ts";
import { anotarPrueba, leerConexiones } from "../servidor/puertas.ts";

const b = await abrirBase();
await migrar(b);
const c = await leerConexiones(b.q);
console.log(c.problema ?? (c.real ? "Tienda real conectada." : "Sin tienda real: todo es simulado."));
for (const p of PUERTAS) {
  const r = await comprobar(p.id);
  await anotarPrueba(b, p.id, r.ok, r.nota);
  console.log(`${r.ok ? "Bien " : "Falta"}  ${p.nombre}${c.puertas.find((x) => x.id === p.id)!.encendida ? " (encendida)" : ""}: ${r.nota}`);
}
await b.cerrar();
