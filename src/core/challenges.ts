// Retos: carreras y otras citas con fecha. Se apuntan a mano y se dan por conseguidos
// solos cuando aparece un entreno de ese día que encaja.
import { dayNum, fromDayNum } from './dates.ts';
import { KIND, type Challenge, type Workout } from './types.ts';

export type ChallengeView = Challenge & { daysLeft: number; done: Workout | null };

/** Comprueba lo que llega del navegador. Devuelve null si no sirve. */
export function challengeFrom(v: unknown, id: string): Challenge | null {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  const name = typeof o.name === 'string' ? o.name.trim().slice(0, 60) : '';
  const date = typeof o.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(o.date) && fromDayNum(dayNum(o.date)) === o.date ? o.date : null;
  const kind = typeof o.kind === 'string' && Object.hasOwn(KIND, o.kind) ? (o.kind as Challenge['kind']) : null;
  const km = o.km ?? null;
  if (!name || !date || !kind) return null;
  if (km !== null && !(typeof km === 'number' && km > 0 && km <= 2000)) return null;
  return { id, date, name, kind, km: kind === 'strength' ? null : km };
}

/** Por fecha. El GPS se queda a veces corto, así que vale con el 95 % de la distancia. */
export function viewChallenges(challenges: Challenge[], workouts: Workout[], today: string): ChallengeView[] {
  return challenges
    .map((c) => ({
      ...c,
      daysLeft: dayNum(c.date) - dayNum(today),
      done: workouts.find((w) => w.date === c.date && w.kind === c.kind && (c.km === null || (w.km ?? 0) >= c.km * 0.95)) ?? null,
    }))
    .sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name));
}

export const nextChallenge = (list: ChallengeView[]): ChallengeView | null => list.find((c) => c.daysLeft >= 0 && !c.done) ?? null;
