// Los días se manejan como 'YYYY-MM-DD' y se operan como número de día, sin horas
// ni zonas, para que los cambios de hora no rompan rachas ni semanas.

export const dayNum = (date: string): number => {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!) / 864e5;
};

export const fromDayNum = (n: number): string => new Date(n * 864e5).toISOString().slice(0, 10);

export const addDays = (date: string, n: number): string => fromDayNum(dayNum(date) + n);

/** Lunes de la semana de ese día. */
export const weekStart = (date: string): string => {
  const n = dayNum(date);
  return fromDayNum(n - ((n + 3) % 7));
};

// En la web el servidor puede estar en otro huso que quien entrena: el navegador dice
// su zona («Europe/Madrid») y sin ella se usa la del ordenador.
const clocks = new Map<string, Intl.DateTimeFormat>();
/** Lo que marca el reloj de esa zona en ese instante, como si fuera UTC. */
function clockAt(at: number, tz: string): number {
  let f = clocks.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
    });
    clocks.set(tz, f);
  }
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year!, p.month! - 1, p.day!, p.hour!, p.minute!, p.second!);
}

/** Día local para un instante. */
export const localDate = (at: Date, tz?: string): string => {
  if (tz) return new Date(clockAt(at.getTime(), tz)).toISOString().slice(0, 10);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}`;
};

/** Instante en que el reloj de esa zona marca esa hora. El mes empieza en 0. */
export const instant = (tz: string | undefined, y: number, mo: number, d: number, h: number, mi: number, s: number): Date => {
  if (!tz) return new Date(y, mo, d, h, mi, s);
  const wall = Date.UTC(y, mo, d, h, mi, s);
  if (tz === 'UTC' || Number.isNaN(wall)) return new Date(wall);
  const offset = (at: number) => clockAt(at, tz) - at;
  return new Date(wall - offset(wall - offset(wall))); // dos pasadas, por si cae junto a un cambio de hora
};

export const yearOf = (date: string): number => Number(date.slice(0, 4));

export const daysInYear = (y: number): number => dayNum(`${y + 1}-01-01`) - dayNum(`${y}-01-01`);

export const daysInMonth = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();
