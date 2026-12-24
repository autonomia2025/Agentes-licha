// Botón y ventana de chat para la página de la tienda. Un solo archivo, sin dependencias.
// Vive aislado (Shadow DOM): no cambia ni hereda los estilos de la tienda.
(() => {
  const yo = document.currentScript;
  if (!yo || window.__agenteChat) return;
  window.__agenteChat = true;
  const API = new URL("/api/chat", yo.src).href, CAJA = "agente-chat";
  const leer = () => { try { return localStorage.getItem(CAJA); } catch { return null; } };
  const anotar = (v) => { try { v ? localStorage.setItem(CAJA, v) : localStorage.removeItem(CAJA); } catch { /* sin memoria: igual funciona */ } };
  const el = (tag, x = {}, ...hijos) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(x)) k.startsWith("on") ? e.addEventListener(k.slice(2), v) : k in e ? (e[k] = v) : e.setAttribute(k, v); e.append(...hijos); return e; };
  const pedir = async (url, x) => { const r = await fetch(url, x), d = await r.json().catch(() => ({})); return r.ok ? d : Promise.reject(Object.assign(new Error(d.error || "No pudimos conectar. Inténtalo de nuevo."), { estado: r.status })); };
  const HEX = /^#[0-9a-f]{3,8}$/i;

  let id = leer(), cargado = false, ocupado = false, reloj, mensajes = [], persona = false, info;

  /** El texto nunca se interpreta como HTML. Solo las direcciones https se vuelven enlaces. */
  const conEnlaces = (t) => t.split(/(https:\/\/[^\s<>"]+)/).flatMap((x, i) => {
    if (i % 2 === 0) return x ? [x] : [];
    const cola = /[.,;:!?)]*$/.exec(x)[0], url = cola ? x.slice(0, -cola.length) : x;
    return [el("a", { href: url, textContent: /\/cart\//.test(url) ? "Ir a pagar" : url.replace(/^https:\/\//, "").slice(0, 48), target: "_top", rel: "noopener" }), cola];
  });

  pedir(API).then((x) => { if (x.abierto) { info = x; montar(); } }).catch(() => {});

  function montar() {
    const c = info.colores, par = (k) => (c[k].every((v) => HEX.test(v)) ? `light-dark(${c[k][0]},${c[k][1]})` : "#1d5c78");
    const casa = el("div", { id: CAJA }), raiz = casa.attachShadow({ mode: "open" });
    // Sigue el tema de la tienda: si es siempre clara, el chat también.
    const oscura = /dark/.test(getComputedStyle(document.documentElement).colorScheme);
    raiz.append(el("style", { textContent: `
:host{all:initial!important;color-scheme:${oscura ? "light dark" : "light"}!important;--boton:${par("boton")};--sobre:${par("sobre")};--acento:${par("acento")};--tinta:light-dark(#10222c,#eaf3f7);--suave:light-dark(#4b606b,#a9bec8)}
*{box-sizing:border-box}button,input{font:inherit;color:inherit}button{border:0;background:none;padding:0;cursor:pointer}:focus-visible{outline:2.5px solid var(--acento);outline-offset:2px}
.todo{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:max(16px,env(safe-area-inset-bottom));z-index:2147483000;font:16px/1.45 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--tinta)}
.abrir{display:flex;align-items:center;gap:10px;min-height:56px;padding:0 22px 0 18px;border-radius:28px;background:var(--boton);color:var(--sobre);font-weight:600;box-shadow:0 14px 34px -12px rgb(0 0 0/.45),inset 0 1px 0 rgb(255 255 255/.35)}
.ventana{position:absolute;right:0;bottom:0;width:min(392px,calc(100vw - 32px));height:min(620px,calc(100dvh - 32px));display:flex;flex-direction:column;overflow:hidden;border-radius:30px;background:linear-gradient(150deg,light-dark(rgb(255 255 255/.92),rgb(28 52 64/.92)),light-dark(rgb(244 249 252/.86),rgb(14 32 42/.9)));-webkit-backdrop-filter:blur(28px) saturate(180%);backdrop-filter:blur(28px) saturate(180%);box-shadow:0 28px 70px -24px rgb(0 0 0/.5),inset 0 0 0 1px light-dark(rgb(255 255 255/.9),rgb(255 255 255/.16))}
[hidden]{display:none!important}
header{display:flex;align-items:center;gap:12px;padding:16px 12px 12px 20px}header div{flex:1;min-width:0}header b{display:block;font-size:17px;line-height:1.25}header small{color:var(--suave);font-size:13.5px}
.cerrar{width:44px;height:44px;border-radius:22px;display:grid;place-items:center}
.hilo{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:8px 16px 14px;display:flex;flex-direction:column;gap:8px}
.m{max-width:86%;padding:10px 15px;border-radius:21px;white-space:pre-wrap;overflow-wrap:anywhere;align-self:flex-start;background:light-dark(rgb(255 255 255/.92),rgb(255 255 255/.11));box-shadow:0 1px 2px rgb(0 0 0/.06)}
.m.yo{align-self:flex-end;background:var(--boton);color:var(--sobre)}.m a{display:inline-block;color:var(--acento);font-weight:600;text-underline-offset:3px}.m.yo a{color:inherit}
.p{align-self:flex-start;display:flex;justify-content:space-between;gap:14px;width:86%;padding:12px 15px;border-radius:18px;text-decoration:none;color:inherit;background:light-dark(rgb(255 255 255/.7),rgb(255 255 255/.07));box-shadow:inset 0 0 0 1px light-dark(rgb(0 0 0/.07),rgb(255 255 255/.12))}.p b{font-weight:600}
.ideas{display:flex;flex-wrap:wrap;gap:8px}.ideas button{min-height:44px;padding:8px 16px;border-radius:22px;box-shadow:inset 0 0 0 1.5px var(--acento);color:var(--acento);font-weight:600}
.nota{color:var(--suave);font-size:14px;padding:2px 4px}.punto i{display:inline-block;width:7px;height:7px;margin-right:5px;border-radius:50%;background:currentColor;opacity:.35}
form{display:flex;gap:8px;padding:10px 12px 6px}input{flex:1;min-width:0;height:48px;padding:0 18px;border:0;border-radius:24px;background:light-dark(rgb(255 255 255/.95),rgb(255 255 255/.1));box-shadow:inset 0 0 0 1px light-dark(rgb(0 0 0/.14),rgb(255 255 255/.2))}input::placeholder{color:var(--suave);opacity:1}
.enviar{flex:none;width:48px;height:48px;border-radius:24px;display:grid;place-items:center;background:var(--boton);color:var(--sobre)}.enviar:disabled{opacity:.5;cursor:default}
.pie{padding:2px 20px max(12px,env(safe-area-inset-bottom));font-size:12.5px;color:var(--suave)}
@media(max-width:520px){.todo:has(.ventana:not([hidden])){inset:auto 8px 8px}.ventana{width:100%;height:min(720px,calc(100dvh - 24px))}}
@media(prefers-reduced-motion:no-preference){.ventana{animation:s .25s ease both}@keyframes s{from{opacity:0;transform:translateY(14px)}}.punto i{animation:t 1s infinite}.punto i:nth-child(2){animation-delay:.15s}.punto i:nth-child(3){animation-delay:.3s}@keyframes t{50%{opacity:1}}}
@media(prefers-reduced-transparency:reduce){.ventana{background:light-dark(#fff,#12242e);backdrop-filter:none;-webkit-backdrop-filter:none}}` }));
    const dibujo = (d) => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); for (const [k, v] of Object.entries({ viewBox: "0 0 24 24", width: 22, height: 22, fill: "none", stroke: "currentColor", "stroke-width": 2, "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" })) s.setAttribute(k, v); const p = document.createElementNS(s.namespaceURI, "path"); p.setAttribute("d", d); s.append(p); return s; };
    const abrir = el("button", { className: "abrir", type: "button", onclick: () => mostrar(true) }, dibujo("M4 5h16v11H9l-5 4z"), "¿Te ayudo?");
    const hilo = el("div", { className: "hilo", role: "log", "aria-live": "polite", "aria-label": "Conversación" });
    const campo = el("input", { type: "text", placeholder: "Escribe tu mensaje", "aria-label": "Tu mensaje", maxLength: 1000, autocomplete: "off" });
    const enviar = el("button", { className: "enviar", type: "submit", "aria-label": "Enviar" }, dibujo("M12 19V5M5 12l7-7 7 7"));
    const estado = el("small", {});
    const ventana = el("section", { className: "ventana", hidden: true, role: "dialog", "aria-label": `Chat de ${info.nombre}`, onkeydown: (e) => { if (e.key === "Escape") mostrar(false); } },
      el("header", {}, el("div", {}, el("b", { textContent: info.nombre }), estado), el("button", { className: "cerrar", type: "button", "aria-label": "Cerrar el chat", onclick: () => mostrar(false) }, dibujo("M6 6l12 12M18 6L6 18"))),
      hilo, el("form", { onsubmit: (e) => { e.preventDefault(); decir(campo.value); } }, campo, enviar), el("div", { className: "pie", textContent: "No escribas claves ni datos de tarjetas." }));
    raiz.append(el("div", { className: "todo" }, ventana, abrir));
    document.body.append(casa);

    function pintar(aviso) {
      estado.textContent = persona ? "Te responde una persona del equipo" : "Asistente con inteligencia artificial";
      const todos = [{ de: "tienda", texto: info.saludo, ...(!mensajes.length && { ideas: info.ideas }) }, ...mensajes];
      hilo.replaceChildren(...todos.flatMap((m, i) => [
        el("div", { className: `m ${m.de === "cliente" ? "yo" : ""}` }, ...conEnlaces(m.texto)),
        ...(m.productos || []).map((p) => el(p.url ? "a" : "div", { className: "p", ...(p.url && { href: p.url, target: "_top" }) }, el("b", { textContent: p.nombre }), el("span", { textContent: p.precio }))),
        ...(i === todos.length - 1 && !ocupado && m.ideas ? [el("div", { className: "ideas" }, ...m.ideas.map((t) => el("button", { type: "button", textContent: t, onclick: () => decir(t) })))] : []),
      ]), ...(ocupado ? [el("div", { className: "m punto", "aria-label": "Escribiendo" }, el("i"), el("i"), el("i"))] : []), ...(aviso ? [el("p", { className: "nota", role: "alert", textContent: aviso })] : []));
      hilo.scrollTop = hilo.scrollHeight;
      enviar.disabled = ocupado;
    }
    const recibir = (d) => { mensajes = d.mensajes; persona = d.persona; };
    async function decir(t) {
      t = t.trim();
      if (!t || ocupado) return;
      const antes = mensajes;
      campo.value = ""; ocupado = true; mensajes = [...mensajes, { de: "cliente", texto: t }]; pintar();
      try {
        const d = await pedir(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, texto: t }) });
        id = d.id; anotar(id); recibir(d); ocupado = false; pintar();
      } catch (e) { ocupado = false; mensajes = antes; campo.value = t; pintar(e.estado ? e.message : "No pudimos conectar. Inténtalo de nuevo."); }
      campo.focus();
    }
    async function actualizar() {
      if (!id || ocupado) return;
      const n = mensajes.length, p = persona;
      try { const d = await pedir(`${API}?id=${encodeURIComponent(id)}`); if (!ocupado) { recibir(d); if (mensajes.length !== n || persona !== p) pintar(); } }
      catch (e) { if (e.estado === 404) { id = null; anotar(null); mensajes = []; persona = false; pintar(); } }
    }
    async function mostrar(si) {
      ventana.hidden = !si; abrir.hidden = si; clearInterval(reloj);
      if (!si) return abrir.focus();
      pintar(); campo.focus();
      if (!cargado) { cargado = true; await actualizar(); }
      // Si contesta una persona, su respuesta aparece sola.
      reloj = setInterval(() => { if (!document.hidden) actualizar(); }, 6000);
    }
  }
})();
