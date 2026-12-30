import { challengeFrom } from '../src/core/challenges.ts';
import { mergeWorkouts } from '../src/core/dedupe.ts';
import { GROUPS, KIND, type Challenge, type Exercise, type Settings, type Workout } from '../src/core/types.ts';
import { UserError, type Imports, type Store } from './store.ts';

type Backup = { app: 'forja'; version: 1; createdAt: string; settings: Settings | null; challenges: Challenge[]; workouts: Workout[] };

/**
 * Todo menos las claves y lo que llegó por la API de Strava, que no se puede conservar más de
 * 7 días y vuelve solo al conectar. Lo de Hevy se guarda como si viniera de un archivo.
 */
export async function makeBackup(store: Store): Promise<Backup> {
  const [settings, challenges, imports, hevy] = await Promise.all([store.read('settings'), store.read('challenges'), store.read('imports'), store.read('hevy-api')]);
  const workouts = [...mergeWorkouts([...(hevy?.workouts ?? []), ...(imports?.hevy ?? [])]), ...(imports?.strava ?? [])];
  return {
    app: 'forja', version: 1, createdAt: new Date().toISOString(), settings, challenges: challenges ?? [],
    workouts: workouts.map((w) => ({ ...w, origin: 'file' })),
  };
}

const bad = () => new UserError('El archivo no es una copia de Forja o está dañado. No se ha cambiado nada.');
const record = (v: unknown): Record<string, unknown> => { if (!v || typeof v !== 'object') throw bad(); return v as Record<string, unknown>; };
const list = (v: unknown): unknown[] => { if (!Array.isArray(v)) throw bad(); return v; };
const str = (v: unknown): string => { if (typeof v !== 'string' || v.length > 500) throw bad(); return v; };
const num = (v: unknown): number => { if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) throw bad(); return v; };
const maybe = (v: unknown): number | null => (v === null || v === undefined ? null : num(v));
const oneOf = <T extends string>(options: readonly T[], v: unknown): T => { if (!options.includes(v as T)) throw bad(); return v as T; };

function exercise(v: unknown): Exercise {
  const e = record(v);
  return {
    key: str(e.key), title: str(e.title), primary: e.primary === null ? null : oneOf([...GROUPS, 'cardio'] as const, e.primary),
    secondary: list(e.secondary).map((g) => oneOf(GROUPS, g)),
    sets: list(e.sets).map(record).map((s) => ({ type: str(s.type), kg: maybe(s.kg), reps: maybe(s.reps), seconds: maybe(s.seconds), meters: maybe(s.meters), rpe: maybe(s.rpe) })),
  };
}

function workout(v: unknown): Workout {
  const w = record(v);
  const start = str(w.start);
  const date = str(w.date);
  if (Number.isNaN(Date.parse(start)) || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw bad();
  const url = typeof w.url === 'string' && /^https:\/\/(www\.strava\.com|hevy\.com)\//.test(w.url) ? w.url : null;
  return {
    id: str(w.id), source: oneOf(['hevy', 'strava'] as const, w.source), origin: 'file', kind: oneOf(Object.keys(KIND) as Workout['kind'][], w.kind),
    name: str(w.name), start, date, minutes: num(w.minutes), exercises: list(w.exercises).map(exercise),
    km: maybe(w.km), elevation: w.elevation === null || typeof w.elevation === 'number' ? w.elevation : null, avgHr: maybe(w.avgHr), url,
  };
}

/** Comprueba la copia entera antes de guardar nada. Ajustes y retos se sustituyen; los entrenos se suman. */
export async function restoreBackup(store: Store, raw: unknown, validSettings: (v: unknown) => Settings): Promise<void> {
  const b = record(raw);
  if (b.app !== 'forja') throw bad();
  if (b.version !== 1) throw new UserError('Esta copia es de una versión más nueva de Forja. Actualiza la aplicación y prueba otra vez.');
  const workouts = list(b.workouts).map(workout);
  const settings = b.settings ? validSettings(b.settings) : null;
  const challenges = list(b.challenges).map((v) => {
    const c = record(v);
    return challengeFrom(c, str(c.id)) ?? (() => { throw bad(); })();
  });
  if (settings) await store.write('settings', settings);
  await store.write('challenges', challenges);
  await store.update('imports', (now): Imports => {
    const strava = [...(now?.strava ?? []), ...workouts.filter((w) => w.source === 'strava')];
    return {
      hevy: mergeWorkouts([...(now?.hevy ?? []), ...workouts.filter((w) => w.source === 'hevy')]),
      strava: [...new Map(strava.map((w) => [w.id, w])).values()],
    };
  });
}
