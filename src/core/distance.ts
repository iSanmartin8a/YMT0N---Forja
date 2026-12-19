import { addDays, dayNum, daysInMonth, daysInYear, yearOf } from './dates.ts';
import { goalAt } from './goals.ts';
import type { GoalPeriod, KmGoal, KmKind, Workout } from './types.ts';

/** Metas de partida al elegir un deporte. */
export const KM_GOALS: Record<KmKind, KmGoal> = {
  run: { kind: 'run', week: 25, month: 100, year: 1000 },
  ride: { kind: 'ride', week: 75, month: 300, year: 3000 },
  swim: { kind: 'swim', week: 3, month: 12, year: 120 },
  walk: { kind: 'walk', week: 20, month: 80, year: 800 },
};
export const KM_KINDS = Object.keys(KM_GOALS) as KmKind[];
export const KM_MAX = 100_000;
export const KM_XP = { month: 250, year: 1000 };

/** Un mes ('2026-12') o un año ('2026') con su meta. */
export type KmPeriod = { id: string; kind: KmKind; done: number; target: number; met: boolean; xp: number };

export const validKmGoal = (v: unknown): v is KmGoal => {
  const g = v as KmGoal | null;
  const ns = [g?.week, g?.month, g?.year];
  return !!g && KM_KINDS.includes(g.kind) && ns.every((n) => typeof n === 'number' && n >= 0 && n <= KM_MAX) && ns.some((n) => n! > 0);
};

/** Lo que pide la meta por semana; si no hay meta semanal, sale de la del mes o la del año. */
export const weeklyKm = (g: KmGoal): number => g.week || (g.month * 12 * 7) / 365 || (g.year * 7) / 365;

export const kmOf = (ws: Workout[], kind: KmKind): number => ws.reduce((a, w) => a + (w.kind === kind ? w.km ?? 0 : 0), 0);

/** Hacia abajo, para no enseñar 100 de 100 sin haber llegado. */
export const floorKm = (n: number): number => Math.floor(n * 10 + 1e-6) / 10;

export const monthOf = (id: string): string =>
  new Intl.DateTimeFormat('es-ES', { month: 'long', timeZone: 'UTC' }).format(new Date(`${id.slice(0, 7)}-01T00:00:00Z`));

/** Todos los meses y años con meta, hasta hoy. Vale la que hubiera al acabar cada uno. */
export function kmPeriods(workouts: Workout[], goals: GoalPeriod[], today: string): KmPeriod[] {
  const total = new Map<string, number>();
  for (const w of workouts) {
    for (const id of [w.date.slice(0, 7), w.date.slice(0, 4)]) total.set(`${w.kind} ${id}`, (total.get(`${w.kind} ${id}`) ?? 0) + (w.km ?? 0));
  }
  const out: KmPeriod[] = [];
  const add = (id: string, last: string, what: 'month' | 'year') => {
    const goal = goalAt(goals, last < today ? last : today).targets.km;
    if (!goal?.[what]) return;
    const done = floorKm(total.get(`${goal.kind} ${id}`) ?? 0);
    out.push({ id, kind: goal.kind, done, target: goal[what], met: done >= goal[what], xp: KM_XP[what] });
  };
  for (let y = yearOf(workouts[0]?.date ?? today); y <= yearOf(today); y++) {
    for (let mo = 1; mo <= 12; mo++) {
      const id = `${y}-${String(mo).padStart(2, '0')}`;
      if (id <= today.slice(0, 7)) add(id, `${id}-31`, 'month');
    }
    add(String(y), `${y}-12-31`, 'year');
  }
  return out;
}

/** Cuánto queda de un periodo en curso, contando hoy, y qué parte ha pasado. */
export function timeLeft(id: string, today: string): { left: number; gone: number; elapsed: number } {
  const total = id.length === 4 ? daysInYear(Number(id)) : daysInMonth(Number(id.slice(0, 4)), Number(id.slice(5, 7)));
  const elapsed = dayNum(today) - dayNum(`${id}${id.length === 4 ? '-01' : ''}-01`) + 1;
  return { left: total - elapsed + 1, gone: elapsed / total, elapsed };
}

/** Kilómetros de los últimos doce meses, el actual al final. */
export function kmByMonth(workouts: Workout[], kind: KmKind, today: string): { id: string; km: number }[] {
  const ids: string[] = [];
  for (let d = `${today.slice(0, 7)}-01`; ids.length < 12; d = `${addDays(d, -1).slice(0, 7)}-01`) ids.unshift(d.slice(0, 7));
  return ids.map((id) => ({ id, km: floorKm(kmOf(workouts.filter((w) => w.date.startsWith(id)), kind)) }));
}
