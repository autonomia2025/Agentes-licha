"use client";
import { useActionState, useEffect, useState, useTransition, type ReactNode } from "react";

interface Marca { estilo: string; logo?: string; nombre?: string }
function Hoja({ titulo, texto, marca, children }: { titulo: string; texto: string; marca: Marca; children?: ReactNode }) {
  return (
    <>
      <style>{marca.estilo}</style>
      <div className="fondo" aria-hidden><i /><i /><i /></div>
      <main className="entrada"><section className="vidrio">{marca.logo ? <img className="logo" src={marca.logo} alt={marca.nombre} /> : <span className="orbe" aria-hidden />}<h1>{titulo}</h1><p>{texto}</p>{children}</section></main>
    </>
  );
}
const Problema = ({ texto }: { texto: string | null }) => <p role="alert" className="problema">{texto && <span key={texto}>{texto}</span>}</p>;

export function Entrada({ marca, ingresar }: { marca: Marca; ingresar: (previo: string | null, f: FormData) => Promise<string | null> }) {
  const [error, enviar, espera] = useActionState(ingresar, null);
  const [correo, setCorreo] = useState("");
  return (
    <Hoja marca={marca} titulo="Hola de nuevo" texto="Entra para ver cómo va la tienda.">
      <form action={enviar}>
        <label>Correo<input className="dato" name="correo" type="email" autoComplete="username" required value={correo} onChange={(e) => setCorreo(e.target.value)} /></label>
        <label>Clave<input className="dato" name="clave" type="password" autoComplete="current-password" required maxLength={200} /></label>
        <Problema texto={error} />
        <button className="boton fuerte" disabled={espera}>{espera ? "Entrando…" : "Entrar"}</button>
      </form>
      <small>¿Olvidaste tu clave? Pídele al dueño un enlace nuevo.</small>
    </Hoja>
  );
}

type Invitado = { correo: string; nombre: string };
export function CrearClave({ marca, ver, aceptar }: { marca: Marca; ver: (t: string) => Promise<Invitado | null>; aceptar: (t: string, clave: string) => Promise<string | null> }) {
  const [token, setToken] = useState("");
  const [quien, setQuien] = useState<Invitado | null>();
  const [error, setError] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [espera, empezar] = useTransition();
  useEffect(() => {
    const t = location.hash.slice(1);
    setToken(t);
    ver(t).then(setQuien, () => setQuien(null));
  }, [ver]);

  if (quien === undefined) return <Hoja marca={marca} titulo="Un momento" texto="Revisando tu invitación…" />;
  if (!quien) return <Hoja marca={marca} titulo="Este enlace ya no sirve" texto="Ya se usó o venció. Pide uno nuevo a quien te invitó." />;
  return (
    <Hoja marca={marca} titulo={`Hola, ${quien.nombre.split(" ")[0]}`} texto="Crea tu clave para entrar al panel.">
      <form onSubmit={(e) => { e.preventDefault(); const c = String(new FormData(e.currentTarget).get("clave")); empezar(async () => { const r = await aceptar(token, c); if (r) setError(r); }); }}>
        <label>Correo<input className="dato" type="email" autoComplete="username" value={quien.correo} readOnly /></label>
        <label>Clave nueva<input className="dato" name="clave" type={visible ? "text" : "password"} autoComplete="new-password" required minLength={12} maxLength={200} aria-describedby="consejo" /></label>
        <small id="consejo">Mínimo 12 caracteres. Una frase corta es fácil de recordar.</small>
        <label className="fila marcar"><input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />Mostrar la clave</label>
        <Problema texto={error} />
        <button className="boton fuerte" disabled={espera}>{espera ? "Guardando…" : "Crear clave y entrar"}</button>
      </form>
    </Hoja>
  );
}

export function Instalar({ marca, instalar }: { marca: Marca; instalar: (x: { clave: string; correo: string; nombre: string; ficha: string }) => Promise<{ token: string } | { error: string }> }) {
  const [error, setError] = useState<string | null>(null);
  const [espera, empezar] = useTransition();
  return (
    <Hoja marca={marca} titulo="Primera vez" texto="Esto se hace una sola vez, al publicar el panel.">
      <form onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget), dato = (k: string) => String(f.get(k) ?? ""), archivo = f.get("ficha") as File;
        empezar(async () => {
          const r = await instalar({ clave: dato("instalacion"), correo: dato("correo"), nombre: dato("nombre"), ficha: archivo?.size ? await archivo.text() : "" }).catch(() => ({ error: "No se pudo completar. Inténtalo de nuevo." }));
          if ("error" in r) setError(r.error); else location.assign(`/invitacion#${r.token}`);
        });
      }}>
        <label>Clave de instalación<input className="dato" name="instalacion" type="password" autoComplete="off" required aria-describedby="cual" /></label>
        <small id="cual">Es el valor de CRON_SECRET en el hosting.</small>
        <label>Tu nombre<input className="dato" name="nombre" autoComplete="name" required maxLength={80} /></label>
        <label>Tu correo<input className="dato" name="correo" type="email" autoComplete="username" required /></label>
        <label>Ficha de la tienda<input className="dato" style={{ paddingTop: 11 }} name="ficha" type="file" accept=".json,application/json" /></label>
        <Problema texto={error} />
        <button className="boton fuerte" disabled={espera}>{espera ? "Preparando…" : "Instalar"}</button>
      </form>
    </Hoja>
  );
}
