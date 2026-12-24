"use client";
import { useState } from "react";
import { Copy, LogOut } from "lucide-react";
import { useEstado } from "./estado.tsx";
import { Interruptor, Segmento } from "./piezas.tsx";

export function Equipo() {
  const { servidor, pedir, avisar } = useEstado();
  const [rol, setRol] = useState<"equipo" | "dueno">("equipo");
  const [enlace, setEnlace] = useState<{ url: string; nombre: string }>();
  if (!servidor) return null;
  const { yo, equipo } = servidor.datos;
  const crear = async (correo: string, nombre: string, r: "equipo" | "dueno") => {
    const x = await pedir((a) => a.invitar(correo, nombre, r));
    if (x?.enlace) setEnlace({ url: x.enlace, nombre });
    return !!x?.enlace;
  };
  return (
    <section className="vidrio panel pila">
      <div className="fila entre envuelve">
        <div><h2>Quién puede entrar</h2><small>Entraste como {yo.nombre}, {yo.rol === "dueno" ? "dueño" : "equipo"}</small></div>
        <button className="boton" onClick={() => pedir((a) => a.salir())}><LogOut size={18} />Salir</button>
      </div>
      {yo.rol === "dueno" && (
        <>
          <ul className="lista">
            {equipo.map((m) => (
              <li key={m.id} className="fila envuelve">
                <div className="crece"><h3>{m.nombre}</h3><small style={{ overflowWrap: "anywhere" }}>{m.correo} · {m.rol === "dueno" ? "Dueño" : "Equipo"}</small></div>
                {m.activo && <button className="boton" onClick={() => crear(m.correo, m.nombre, m.rol)}>Nueva clave</button>}
                <Interruptor id={`u-${m.id}`} nombre={`Acceso de ${m.nombre}`} activo={m.activo} alCambiar={(v) => pedir((a) => a.acceso(m.id, v))} />
              </li>
            ))}
          </ul>
          <form className="invitar" onSubmit={async (e) => { e.preventDefault(); const t = e.currentTarget, f = new FormData(t); if (await crear(String(f.get("correo")), String(f.get("nombre")), rol)) t.reset(); }}>
            <h3>Invitar a alguien</h3>
            <label>Nombre<input className="dato" name="nombre" required maxLength={80} autoComplete="off" /></label>
            <label>Correo<input className="dato" name="correo" type="email" required autoComplete="off" /></label>
            <Segmento nombre="Permiso" valor={rol} alCambiar={setRol} opciones={[["equipo", "Equipo"], ["dueno", "Dueño"]]} />
            <small>{rol === "equipo" ? "Atiende seguimientos y puede pausar al agente." : "Puede cambiar los límites y dar acceso a otras personas."}</small>
            <button className="boton fuerte">Crear enlace</button>
          </form>
          {enlace && (
            <div className="pila" role="status" style={{ gap: 8 }}>
              <label>Enlace para {enlace.nombre}<input className="dato" readOnly value={enlace.url} onFocus={(e) => e.target.select()} /></label>
              <div className="fila envuelve"><button className="boton" onClick={() => navigator.clipboard.writeText(enlace.url).then(() => avisar("Enlace copiado"), () => avisar("Selecciona el enlace y cópialo"))}><Copy size={18} />Copiar</button><small>Sirve una vez y vence en 3 días. Compártelo solo con esa persona.</small></div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
