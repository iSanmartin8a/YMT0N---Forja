import { kindFromSport } from '../src/core/importStrava.ts';
import type { Workout } from '../src/core/types.ts';
import { accessToken, Revoked, SERVICES, stillConnected } from './oauth.ts';
import { UserError, type App, type StravaCache, type Store } from './store.ts';

// Su política no permite conservar datos de la API más de 7 días. Cada sincronización
// vuelve a bajarlo todo y sustituye lo anterior; lo que caduca se borra.
const MAX_AGE = 7 * 864e5;

type ApiActivity = {
  id: number; id_str?: string; name: string; sport_type?: string; type?: string;
  start_date: string; start_date_local: string; moving_time: number; distance: number;
  total_elevation_gain?: number; average_heartrate?: number;
};

export async function freshStrava(store: Store, now = Date.now()): Promise<StravaCache | null> {
  const cache = await store.read('strava-api');
  if (cache && now - Date.parse(cache.fetchedAt) >= MAX_AGE) {
    await store.remove('strava-api');
    return null;
  }
  return cache;
}

export function toWorkout(a: ApiActivity): Workout {
  const id = a.id_str ?? String(a.id);
  return {
    id: `strava:${id}`, source: 'strava', origin: 'api', kind: kindFromSport(a.sport_type ?? a.type ?? ''),
    name: a.name || 'Actividad', start: new Date(a.start_date).toISOString(), date: a.start_date_local.slice(0, 10),
    minutes: a.moving_time / 60, exercises: [], km: a.distance ? a.distance / 1000 : null,
    elevation: a.total_elevation_gain ?? null, avgHr: a.average_heartrate ?? null,
    url: `https://www.strava.com/activities/${id}`,
  };
}

export async function syncStrava(store: Store, app: App | undefined): Promise<void> {
  const bearer = await accessToken(store, 'strava', app);
  const fetchedAt = new Date().toISOString();
  const workouts: Workout[] = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`${SERVICES.strava.api}/athlete/activities?per_page=200&page=${page}`, {
      headers: { authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 401) throw new Revoked('Strava');
    if (res.status === 402 || res.status === 403) throw new UserError('Strava no da acceso a tus actividades. Falta el permiso para leerlas o la suscripción de la cuenta que creó la aplicación.');
    if (res.status === 429) throw new UserError('Strava ha cortado por exceso de peticiones. Espera quince minutos y vuelve a sincronizar.', 429);
    if (!res.ok) throw new UserError(`Strava ha respondido con un error ${res.status}. Prueba más tarde.`, 502);
    const list = (await res.json()) as ApiActivity[];
    if (!list.length) break;
    workouts.push(...list.map(toWorkout));
  }
  if (await stillConnected(store, 'strava')) await store.write('strava-api', { fetchedAt, workouts });
}
