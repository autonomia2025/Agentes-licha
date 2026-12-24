// Trae productos, checkouts y pedidos de Shopify, y pide los avisos de cada cambio. No le escribe a nadie.
// Es lo mismo que el botón "Traer la tienda" del panel.
//   npm run importar [-- 60]     (días hacia atrás; Shopify entrega hasta 60 sin un permiso especial)
import { abrirBase, migrar } from "../servidor/base.ts";
import { traerTienda } from "../servidor/shopify.ts";

const b = await abrirBase();
try {
  await migrar(b);
  console.log((await traerTienda(b, Math.min(Math.max(Number(process.argv[2]) || 60, 1), 365), (t) => console.log(`  ${t}`))).nota);
} catch (e) { console.error(e instanceof Error ? e.message : e); process.exitCode = 1; } finally { await b.cerrar(); }
