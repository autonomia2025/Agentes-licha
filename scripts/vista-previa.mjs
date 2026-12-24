// Empaqueta la misma app en un solo HTML para compartirla sin servidor.
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";

// Con una ficha privada sale con la marca de la tienda: npm run vista-previa -- tienda.privada.json
const privada = process.argv[2], ficha = privada ? JSON.parse(await readFile(privada, "utf8")) : null;
const salida = privada ? "vista-previa/tienda.html" : "vista-previa/index.html";

const r = await build({
  stdin: {
    contents: `import "@fontsource-variable/hanken-grotesk"; ${ficha?.fuente === "DM Sans" ? 'import "@fontsource-variable/dm-sans";' : ""} import "./app/globals.css";
      import { createRoot } from "react-dom/client"; import App from "./componentes/App.tsx";
      createRoot(document.getElementById("raiz")).render(<App ficha={globalThis.__ficha} />);`,
    resolveDir: process.cwd(), loader: "tsx",
  },
  bundle: true, minify: true, write: false, outdir: "x", jsx: "automatic", target: "es2022", charset: "utf8",
  loader: { ".woff2": "dataurl" }, define: { "process.env.NODE_ENV": '"production"' }, logLevel: "error",
});
const de = (ext) => r.outputFiles.find((f) => f.path.endsWith(ext)).text;
await mkdir("vista-previa", { recursive: true });
await writeFile(salida, `<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Agente de tienda</title>
${privada ? "" : `<meta name="claude:search" content="Prototipo interactivo en español de un agente de ventas y atención para una tienda online de café ficticia. Incluye un panel con resultados, conversaciones, seguimientos con un reloj de prueba, pedidos, clientes, mejoras y límites del agente, y una tienda con chat para probarlo como comprador. Estilo de vidrio translúcido sobre luces celestes y naranjas.">`}
<style>${de(".css")}</style></head><body><div id="raiz"></div>
<script>globalThis.__ficha=${JSON.stringify(ficha).replaceAll("<", "\\u003c")}</script><script>${de(".js").replaceAll("</script", "<\\/script")}</script></body></html>`);
console.log(`${salida} listo`);
