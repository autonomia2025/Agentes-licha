// Toma 20 pedidos y 10 checkouts al azar y los compara con Shopify, campo por campo. Es lo mismo que el botón "Comparar" del panel.
//   npm run comparar
import { abrirBase } from "../servidor/base.ts";
import { ponerFicha } from "../servidor/ficha.ts";
import { compararYAnotar } from "../servidor/shopify.ts";

const b = await abrirBase();
try {
  await ponerFicha(b);
  const r = await compararYAnotar(b);
  for (const x of r.malos) console.log(`Distinto  ${x.tipo} ${x.id}: ${x.difiere.join(", ")}`);
  console.log(r.nota);
  if (!r.ok) process.exitCode = 1;
} catch (e) { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; } finally { await b.cerrar(); }
