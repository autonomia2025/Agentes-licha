"use client";
// Todo lo que se mueve y no se puede hacer solo con estilos. Las curvas y los tiempos están en app/globals.css, en "Movimiento".
import { useEffect, useLayoutEffect, useRef, useState } from "react";

const CURVA = "cubic-bezier(.22,1,.36,1)";
/** Hay personas a las que el movimiento les hace mal: si lo pidieron en su equipo, nada se mueve. */
export const quieto = () => typeof matchMedia === "undefined" || matchMedia("(prefers-reduced-motion:reduce)").matches;

/** La pastilla que marca lo elegido y viaja de una opción a otra. Va dentro del menú, las pestañas o la lista. */
export function Guia() {
  const yo = useRef<HTMLElement>(null), donde = useRef("");
  const poner = (viaja: boolean) => {
    const g = yo.current, caja = g?.parentElement;
    if (!g || !caja) return;
    const a = caja.querySelector<HTMLElement>("[aria-current],[aria-pressed=true]");
    if (!a?.offsetWidth) { caja.removeAttribute("data-guia"); g.style.opacity = "0"; donde.current = ""; return; }
    let x = 0, y = 0;
    for (let n: HTMLElement | null = a; n && n !== caja; n = n.offsetParent as HTMLElement | null) { x += n.offsetLeft; y += n.offsetTop; }
    const lugar = [x, y, a.offsetWidth, a.offsetHeight].join();
    if (lugar === donde.current) return;
    const salta = !viaja || !donde.current;
    if (salta) g.style.transition = "none";
    Object.assign(g.style, { opacity: "1", transform: `translate(${x}px,${y}px)`, width: `${a.offsetWidth}px`, height: `${a.offsetHeight}px` });
    if (salta) { void g.offsetWidth; g.style.transition = ""; }
    if (caja.scrollWidth > caja.clientWidth) caja.scrollTo({ left: x - (caja.clientWidth - a.offsetWidth) / 2, behavior: salta || quieto() ? "auto" : "smooth" });
    donde.current = lugar;
    caja.setAttribute("data-guia", "");
  };
  useLayoutEffect(() => poner(true));
  useEffect(() => {
    const ro = new ResizeObserver(() => poner(false));
    ro.observe(yo.current!.parentElement!);
    void document.fonts?.ready.then(() => poner(false));
    return () => ro.disconnect();
  }, []);
  return <i ref={yo} className="guia" aria-hidden />;
}

/** Cuando algo se va de una lista, se desvanece y lo demás se acomoda sin saltos. */
export function useAcomodo<T extends HTMLElement>() {
  const caja = useRef<T>(null), antes = useRef<{ ventana: number; m: Map<HTMLElement, [number, number, number]> }>(undefined);
  useLayoutEffect(() => {
    const c = caja.current;
    if (!c) { antes.current = undefined; return; }
    const m = new Map([...c.children].filter((e): e is HTMLElement => e instanceof HTMLElement && !e.matches(".guia,[data-sale]")).map((e) => [e, [e.offsetLeft, e.offsetTop, e.offsetWidth] as [number, number, number]]));
    const a = antes.current;
    if (a && a.ventana === innerWidth && !quieto()) {
      for (const [e, [x, y]] of m) {
        const p = a.m.get(e);
        if (p && (p[0] !== x || p[1] !== y)) e.animate([{ transform: `translate(${p[0] - x}px,${p[1] - y}px)` }, { transform: "none" }], { duration: 380, easing: CURVA });
      }
      const idos = [...a.m].filter(([e]) => !e.isConnected);
      if (idos.length <= 2) for (const [e, [x, y, w]] of idos) {
        const f = e.cloneNode(true) as HTMLElement;
        for (const n of [f, ...f.querySelectorAll("[id]")]) n.removeAttribute("id");
        f.setAttribute("data-sale", ""); f.setAttribute("aria-hidden", "true"); f.inert = true;
        Object.assign(f.style, { position: "absolute", left: `${x}px`, top: `${y}px`, width: `${w}px`, margin: "0" });
        c.append(f);
        const fin = f.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.97)" }], { duration: 200, easing: "ease-out", fill: "forwards" });
        fin.onfinish = fin.oncancel = () => f.remove();
      }
    }
    antes.current = { ventana: innerWidth, m };
  });
  return caja;
}

const vistos = new Map<string, number>();
/** Una cifra que llega contando. Solo la primera vez, o cuando cambia: volver a la pantalla no la repite. */
export function Numero({ id, n, f }: { id: string; n: number; f: (n: number) => string }) {
  const yo = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const e = yo.current!, desde = vistos.get(id) ?? 0;
    if (desde === n || quieto()) { vistos.set(id, n); return; }
    let r = 0, t0 = 0;
    const paso = (t: number) => {
      t0 ||= t;
      const p = Math.min(1, (t - t0) / 800);
      e.textContent = f(desde + (n - desde) * (1 - (1 - p) ** 4));
      if (p < 1) r = requestAnimationFrame(paso); else { e.textContent = f(n); vistos.set(id, n); }
    };
    e.textContent = f(desde);
    r = requestAnimationFrame(paso);
    return () => { cancelAnimationFrame(r); e.textContent = f(n); };
  }, [id, n]);
  return <span ref={yo}>{f(n)}</span>;
}

/** Mantiene algo en pantalla el rato que tarda en irse: [está, se está yendo]. */
export function usePresencia(abierto: boolean, ms = 190): [boolean, boolean] {
  const [esta, setEsta] = useState(abierto);
  if (abierto && !esta) setEsta(true);
  useEffect(() => {
    if (abierto || !esta) return;
    const t = setTimeout(() => setEsta(false), quieto() ? 0 : ms);
    return () => clearTimeout(t);
  }, [abierto, esta, ms]);
  return [esta || abierto, esta && !abierto];
}

/** La luz de los botones y productos sigue al cursor. Un solo oído para toda la página. */
export function useBrillo() {
  useEffect(() => {
    if (quieto() || !matchMedia("(hover:hover)").matches) return;
    let r = 0;
    const mover = (ev: PointerEvent) => {
      cancelAnimationFrame(r);
      r = requestAnimationFrame(() => {
        const e = (ev.target as Element | null)?.closest?.<HTMLElement>(".boton,.producto");
        if (!e) return;
        const c = e.getBoundingClientRect();
        e.style.setProperty("--mx", `${ev.clientX - c.left}px`); e.style.setProperty("--my", `${ev.clientY - c.top}px`);
      });
    };
    addEventListener("pointermove", mover, { passive: true });
    return () => { cancelAnimationFrame(r); removeEventListener("pointermove", mover); };
  }, []);
}
