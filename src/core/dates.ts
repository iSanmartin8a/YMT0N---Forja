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

/** Día local del ordenador para un instante. */
export const localDate = (at: Date): string => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${at.getFullYear()}-${p(at.getMonth() + 1)}-${p(at.getDate())}`;
};

export const yearOf = (date: string): number => Number(date.slice(0, 4));

export const daysInYear = (y: number): number => dayNum(`${y + 1}-01-01`) - dayNum(`${y}-01-01`);

export const daysInMonth = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();
