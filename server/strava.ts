import { kindFromSport } from '../src/core/importStrava.ts';
import type { Workout } from '../src/core/types.ts';
import { UserError, type Credentials, type StravaCache, type Store } from './store.ts';

// Strava ha anunciado que la dirección cambia a https://api-v3.strava.com,
// disponible desde el 4 de enero de 2027. Basta con definir STRAVA_API_BASE.
const API = (process.env.STRAVA_API_BASE ?? 'https://www.strava.com/api/v3').replace(/\/$/, '');
const OAUTH = 'https://www.strava.com/oauth';

// Su política no permite conservar datos de la API más de 7 días. Cada sincronización
// vuelve a bajarlo todo y sustituye lo anterior; lo que caduca se borra.
const MAX_AGE = 7 * 864e5;

type ApiActivity = {
  id: number; id_str?: string; name: string; sport_type?: string; type?: string;
  start_date: string; start_date_local: string; moving_time: number; distance: number;
  total_elevation_gain?: number; average_heartrate?: number;
};
type Token = { access_token: string; refresh_token: string; expires_at: number };

export function freshStrava(store: Store, now = Date.now()): StravaCache | null {
  const cache = store.read('strava-api');
  if (cache && now - Date.parse(cache.fetchedAt) >= MAX_AGE) {
    store.remove('strava-api');
    return null;
  }
  return cache;
}

export const authorizeUrl = (clientId: string, redirect: string, state: string): string =>
  `${OAUTH}/authorize?${new URLSearchParams({
    client_id: clientId, redirect_uri: redirect, response_type: 'code',
    approval_prompt: 'auto', scope: 'read,activity:read_all', state,
  })}`;

async function token(params: Record<string, string>): Promise<Token> {
  const res = await fetch(`${OAUTH}/token`, { method: 'POST', body: new URLSearchParams(params), signal: AbortSignal.timeout(30_000) });
  if (res.status === 400 || res.status === 401) throw new UserError('Strava no acepta la conexión. Revisa el Client ID y el Client Secret y vuelve a conectar.');
  if (!res.ok) throw new UserError(`Strava ha respondido con un error ${res.status}. Prueba más tarde.`, 502);
  return res.json() as Promise<Token>;
}

function saveToken(store: Store, t: Token): void {
  const all: Credentials = store.read('credentials') ?? {};
  if (!all.strava) return; // se desconectó mientras tanto
  store.write('credentials', { ...all, strava: { ...all.strava, accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: t.expires_at } });
}

export async function connectStrava(store: Store, code: string): Promise<void> {
  const c = store.read('credentials')?.strava;
  if (!c) throw new UserError('Guarda primero el Client ID y el Client Secret.');
  saveToken(store, await token({ client_id: c.clientId, client_secret: c.clientSecret, code, grant_type: 'authorization_code' }));
}

async function accessToken(store: Store): Promise<string> {
  const c = store.read('credentials')?.strava;
  if (!c?.refreshToken) throw new UserError('Conecta Strava antes de sincronizar.');
  if (c.accessToken && (c.expiresAt ?? 0) * 1000 > Date.now() + 300_000) return c.accessToken;
  const t = await token({ client_id: c.clientId, client_secret: c.clientSecret, refresh_token: c.refreshToken, grant_type: 'refresh_token' });
  saveToken(store, t);
  return t.access_token;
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

export async function syncStrava(store: Store): Promise<void> {
  const bearer = await accessToken(store);
  const fetchedAt = new Date().toISOString();
  const workouts: Workout[] = [];
  for (let page = 1; ; page++) {
    const res = await fetch(`${API}/athlete/activities?per_page=200&page=${page}`, {
      headers: { authorization: `Bearer ${bearer}` }, signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 401) throw new UserError('Strava ha retirado el permiso. Vuelve a conectar la cuenta.');
    if (res.status === 402 || res.status === 403) throw new UserError('Strava no da acceso a la API. Comprueba que tu suscripción está activa y que aceptaste leer tus actividades.');
    if (res.status === 429) throw new UserError('Strava ha cortado por exceso de peticiones. Espera quince minutos y vuelve a sincronizar.', 429);
    if (!res.ok) throw new UserError(`Strava ha respondido con un error ${res.status}. Prueba más tarde.`, 502);
    const list = (await res.json()) as ApiActivity[];
    if (!list.length) break;
    workouts.push(...list.map(toWorkout));
  }
  store.write('strava-api', { fetchedAt, workouts });
}
