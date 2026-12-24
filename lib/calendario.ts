// Horas y días hábiles en Chile.
const ZONA = "America/Santiago";
const HORA = 3_600_000;
const partes = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" });

// Feriados de fecha fija. Los que se mueven cada año se agregan completos (AAAA-MM-DD).
const FIJOS = new Set(["01-01", "05-01", "05-21", "07-16", "08-15", "09-18", "09-19", "11-01", "12-08", "12-25"]);
export const FERIADOS_MOVILES = new Set(["2027-03-26"]);

// Se consulta miles de veces con las mismas horas: se recuerdan las últimas.
const memoria = new Map<number, ReturnType<typeof calcular>>();
export function enChile(t: number) {
  const k = Math.floor(t / 60_000);
  let r = memoria.get(k);
  if (!r) { if (memoria.size > 20_000) memoria.clear(); memoria.set(k, r = calcular(k * 60_000)); }
  return r;
}
function calcular(t: number) {
  const p = Object.fromEntries(partes.formatToParts(t).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, hora: Number(p.hour), minuto: Number(p.minute), dia: p.weekday };
}

export function esFeriado(t: number): boolean {
  const { fecha } = enChile(t);
  return FIJOS.has(fecha.slice(5)) || FERIADOS_MOVILES.has(fecha);
}

export function esHabil(t: number): boolean {
  const { dia } = enChile(t);
  return dia !== "Sat" && dia !== "Sun" && !esFeriado(t);
}

/** Avanza n días hábiles, conservando la hora de Chile aunque cambie el horario de verano. */
export function sumarHabiles(desde: number, n: number): number {
  const inicio = enChile(desde);
  let t = desde;
  while (n > 0) { t += 24 * HORA; if (esHabil(t)) n--; }
  return t + (((inicio.hora - enChile(t).hora + 36) % 24) - 12) * HORA;
}

/** Días hábiles transcurridos, sin contar el día de inicio. */
export function diasHabiles(desde: number, hasta: number): number {
  let n = 0;
  const fin = enChile(hasta).fecha;
  for (let t = desde; enChile(t).fecha < fin;) { t += 24 * HORA; if (esHabil(t) && enChile(t).fecha <= fin) n++; }
  return n;
}

export const ABRE = 9;
export const CIERRA = 21;
/** Si cae de noche, lo mueve a las 9:00 siguientes. Con sinFeriados, también salta los feriados. */
export function enHorario(t: number, sinFeriados = false): number {
  const r = deDia(t);
  return sinFeriados && esFeriado(r) ? enHorario(r + (CIERRA - enChile(r).hora) * HORA, true) : r;
}
function deDia(t: number): number {
  let { hora, minuto } = enChile(t);
  if (hora >= ABRE && hora < CIERRA) return t;
  t -= t % 60_000;
  t += (((ABRE - hora + 24) % 24) * 60 - minuto) * 60_000;
  ({ hora, minuto } = enChile(t));
  return t + (ABRE - hora) * HORA;
}
