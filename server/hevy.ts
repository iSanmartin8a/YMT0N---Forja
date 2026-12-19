import { localDate } from '../src/core/dates.ts';
import { fromHevyMuscle, guessMuscles, plain } from '../src/core/muscles.ts';
import type { Group, Workout } from '../src/core/types.ts';
import { UserError, type HevyCache, type Muscles, type Store } from './store.ts';

// Esquema oficial: https://developers.hevy.com/docs
const BASE = 'https://api.hevyapp.com';

type ApiWorkout = {
  id: string; title: string; start_time: string; end_time: string;
  exercises: {
    title: string; exercise_template_id: string;
    sets: { type: string; weight_kg: number | null; reps: number | null; distance_meters: number | null; duration_seconds: number | null; rpe: number | null }[];
  }[];
};
type ApiTemplate = { id: string; primary_muscle_group: string; secondary_muscle_groups: string[] | null };
type ApiEvent = { type: 'updated'; workout: ApiWorkout } | { type: 'deleted'; id: string };

async function get<T>(key: string, path: string, params: Record<string, string | number> = {}): Promise<T> {
  const url = new URL(path, BASE);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  const res = await fetch(url, { headers: { 'api-key': key, accept: 'application/json' }, signal: AbortSignal.timeout(30_000) });
  if (res.status === 401 || res.status === 403) throw new UserError('Hevy no acepta la clave. Cópiala otra vez desde developers.hevy.com/api-key; necesita Hevy Pro.');
  if (res.status === 429) throw new UserError('Hevy ha cortado por exceso de peticiones. Espera cinco minutos y vuelve a sincronizar.', 429);
  if (!res.ok) throw new UserError(`Hevy ha respondido con un error ${res.status}. Prueba más tarde.`, 502);
  return res.json() as Promise<T>;
}

async function pages<T>(key: string, path: string, field: string, pageSize: number, params: Record<string, string> = {}): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1, count = 1; page <= count; page++) {
    const body = await get<Record<string, unknown>>(key, path, { ...params, page, pageSize });
    out.push(...((body[field] as T[]) ?? []));
    count = Number(body.page_count ?? 1);
  }
  return out;
}

export const checkKey = (key: string) => get<{ data: { name?: string; username?: string } }>(key, '/v1/user/info');

export function toWorkout(w: ApiWorkout, templates: Record<string, Muscles>): Workout {
  const start = new Date(w.start_time);
  return {
    id: `hevy:${w.id}`, source: 'hevy', origin: 'api', kind: 'strength', name: w.title || 'Entreno',
    start: start.toISOString(), date: localDate(start),
    minutes: Math.max(0, (Date.parse(w.end_time) - start.getTime()) / 60000),
    exercises: w.exercises.map((e) => {
      const known = templates[e.exercise_template_id];
      return {
        key: plain(e.title), title: e.title,
        ...(known?.primary ? known : guessMuscles(e.title)),
        sets: e.sets.map((s) => ({
          type: s.type, kg: s.weight_kg, reps: s.reps, seconds: s.duration_seconds, meters: s.distance_meters, rpe: s.rpe,
        })),
      };
    }),
    km: null, elevation: null, avgHr: null, url: `https://hevy.com/workout/${w.id}`,
  };
}

/** La primera vez baja todo; después solo lo que haya cambiado desde la última. */
export async function syncHevy(store: Store): Promise<void> {
  const key = store.read('credentials')?.hevy?.apiKey;
  if (!key) throw new UserError('Conecta Hevy antes de sincronizar.');
  const startedAt = new Date().toISOString();
  const cache: HevyCache | null = store.read('hevy-api');

  const changes: ApiEvent[] = cache
    ? await pages<ApiEvent>(key, '/v1/workouts/events', 'events', 10, { since: cache.lastSync })
    : (await pages<ApiWorkout>(key, '/v1/workouts', 'workouts', 10)).map((workout) => ({ type: 'updated', workout }));

  let templates = cache?.templates ?? {};
  const unknown = changes.some((c) => c.type === 'updated' && c.workout.exercises.some((e) => !templates[e.exercise_template_id]));
  if (unknown) {
    const all = await pages<ApiTemplate>(key, '/v1/exercise_templates', 'exercise_templates', 100);
    templates = Object.fromEntries(all.map((t) => [t.id, {
      primary: fromHevyMuscle(t.primary_muscle_group),
      secondary: [...new Set((t.secondary_muscle_groups ?? []).map(fromHevyMuscle))].filter((g): g is Group => !!g && g !== 'cardio'),
    }]));
  }

  const byId = new Map((cache?.workouts ?? []).map((w) => [w.id, w]));
  // Los eventos llegan del más reciente al más antiguo: se aplican al revés.
  for (const c of changes.reverse()) {
    if (c.type === 'deleted') byId.delete(`hevy:${c.id}`);
    else byId.set(`hevy:${c.workout.id}`, toWorkout(c.workout, templates));
  }
  store.write('hevy-api', { lastSync: startedAt, workouts: [...byId.values()], templates });
}
