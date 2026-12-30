import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';
import { syncHevy } from './hevy.ts';
import { fileStore, type Store } from './store.ts';
import { freshStrava, syncStrava } from './strava.ts';

let dir = '';
let store: Store;
let calls: string[] = [];
const realFetch = globalThis.fetch;

/** Sustituye la red: cada ruta devuelve lo que toque. */
const network = (answer: (url: URL) => unknown) => {
  globalThis.fetch = (async (input: string | URL) => {
    const url = new URL(String(input));
    calls.push(url.pathname + url.search);
    const value = answer(url);
    return typeof value === 'number' ? new Response('', { status: value }) : Response.json(value);
  }) as typeof fetch;
};

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'forja-'));
  store = fileStore(dir);
  calls = [];
});
afterEach(() => {
  globalThis.fetch = realFetch;
  rmSync(dir, { recursive: true, force: true });
});

const apiWorkout = (id: string, title = 'Torso') => ({
  id, title, start_time: '2026-12-14T17:00:00Z', end_time: '2026-12-14T18:00:00Z',
  exercises: [{ title: 'Bench Press (Barbell)', exercise_template_id: 'T1', sets: [{ type: 'normal', weight_kg: 80, reps: 5, distance_meters: null, duration_seconds: null, rpe: null }] }],
});
const template = { id: 'T1', primary_muscle_group: 'chest', secondary_muscle_groups: ['triceps', 'cardio'] };

test('Hevy: baja todas las páginas y luego solo los cambios', async () => {
  await store.write('credentials', { hevy: { apiKey: 'prueba' } });
  network((u) => u.pathname === '/v1/workouts'
    ? { page_count: 2, workouts: [apiWorkout(u.searchParams.get('page') === '1' ? 'a' : 'b')] }
    : { page_count: 1, exercise_templates: [template] });
  await syncHevy(store);
  const first = (await store.read('hevy-api'))!;
  assert.deepEqual(first.workouts.map((w) => w.id).sort(), ['hevy:a', 'hevy:b']);
  assert.equal(first.workouts[0]!.exercises[0]!.primary, 'pecho');
  assert.deepEqual(first.workouts[0]!.exercises[0]!.secondary, ['triceps']);

  calls = [];
  network(() => ({ page_count: 1, events: [{ type: 'deleted', id: 'a' }, { type: 'updated', workout: apiWorkout('b', 'Editado') }, { type: 'updated', workout: apiWorkout('a') }] }));
  await syncHevy(store);
  assert.deepEqual((await store.read('hevy-api'))!.workouts.map((w) => [w.id, w.name]), [['hevy:b', 'Editado']]);
  assert.equal(calls.length, 1);
  assert.ok(calls[0]!.includes(`since=${encodeURIComponent(first.lastSync)}`));
});

test('Hevy: clave rechazada, mensaje claro y datos intactos', async () => {
  await store.write('credentials', { hevy: { apiKey: 'prueba' } });
  await store.write('hevy-api', { lastSync: '2026-12-01T00:00:00Z', workouts: [], templates: {} });
  network(() => 401);
  await assert.rejects(syncHevy(store), /no acepta la clave/);
  assert.equal((await store.read('hevy-api'))!.lastSync, '2026-12-01T00:00:00Z');
});

test('Strava: renueva el token caducado, pagina hasta el final y sustituye lo anterior', async () => {
  await store.write('credentials', { strava: { clientId: '1', clientSecret: 's', refreshToken: 'viejo', accessToken: 'x', expiresAt: 1 } });
  const activity = (id: number) => ({ id, name: 'Rodaje', sport_type: 'TrailRun', start_date: '2026-12-13T23:30:00Z', start_date_local: '2026-12-14T00:30:00Z', moving_time: 1800, distance: 5000 });
  network((u) => u.pathname === '/oauth/token' ? { access_token: 'n', refresh_token: 'nuevo', expires_at: 4e9 }
    : u.searchParams.get('page') === '1' ? [activity(1), activity(2)] : []);
  await syncStrava(store, { clientId: '1', clientSecret: 's' });
  await syncStrava(store, { clientId: '1', clientSecret: 's' });
  const cache = (await store.read('strava-api'))!;
  assert.deepEqual(cache.workouts.map((w) => [w.id, w.kind, w.date, w.km]), [['strava:1', 'run', '2026-12-14', 5], ['strava:2', 'run', '2026-12-14', 5]]);
  assert.deepEqual((await store.read('credentials'))!.strava, { clientId: '1', clientSecret: 's', accessToken: 'n', refreshToken: 'nuevo', expiresAt: 4e9 }); // y conserva su aplicación
  assert.equal(calls.filter((c) => c.startsWith('/oauth')).length, 1);
});

test('Strava: los datos de la API se borran a los 7 días', async () => {
  const fetchedAt = '2026-12-01T00:00:00Z';
  await store.write('strava-api', { fetchedAt, workouts: [] });
  assert.ok(await freshStrava(store, Date.parse(fetchedAt) + 6.9 * 864e5));
  assert.equal(await freshStrava(store, Date.parse(fetchedAt) + 7 * 864e5), null);
  assert.equal(await store.read('strava-api'), null);
});

test('las claves se guardan solo para tu usuario', async () => {
  await store.write('credentials', { hevy: { apiKey: 'prueba' } });
  assert.equal(statSync(join(dir, 'credentials.json')).mode & 0o777, 0o600);
});
