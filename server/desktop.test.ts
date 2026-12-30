import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import type { AppState } from '../src/core/api.ts';
import { demoWorkouts } from '../src/core/demo.ts';
import { defaultSettings } from '../src/core/goals.ts';
import { FAKE_APP, startFakes } from './fakes.ts';
import { createForja } from './http.ts';
import { fileStore, type Store, type Vault } from './store.ts';

const KEY = 'clave-de-la-ventana';
// Basta con que no se lea a simple vista: el cifrado de verdad es del sistema.
const vault: Vault = { seal: (t) => Buffer.from(t).toString('base64'), open: (s) => Buffer.from(s, 'base64').toString() };
const notices: string[] = [];
let dir = '', origin = '';
let store: Store;
let fakes: Awaited<ReturnType<typeof startFakes>>;
let stop = () => {};

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'forja-app-'));
  store = fileStore(dir, vault);
  fakes = await startFakes('2026-12-18');
  const probe = await createForja({ origin: 'http://localhost', local: store });
  await new Promise<void>((ok) => { probe.listen(0, '127.0.0.1', ok); });
  const { port } = probe.address() as AddressInfo;
  await new Promise((ok) => probe.close(ok));
  origin = `http://localhost:${port}`;
  const server = await createForja({ origin, local: store, desktop: { key: KEY, done: (n) => notices.push(n) } });
  await new Promise<void>((ok) => { server.listen(port, '127.0.0.1', ok); });
  stop = () => { server.close(); server.closeAllConnections(); };
});
after(() => { stop(); fakes.close(); rmSync(dir, { recursive: true, force: true }); });

const call = (method: string, path: string, body?: unknown) =>
  fetch(origin + path, { method, headers: { 'x-forja': '1', 'x-forja-ventana': KEY }, body: body === undefined ? undefined : JSON.stringify(body) });

test('escritorio: solo la ventana de Forja lee los datos', async () => {
  assert.equal((await fetch(`${origin}/api/state`)).status, 403);
  assert.equal((await fetch(`${origin}/api/backup`)).status, 403);
  assert.equal((await fetch(origin)).status, 403);
  const res = await call('GET', '/api/state');
  assert.equal(((await res.json()) as AppState).desktop, true);
});

test('escritorio: el permiso de Strava se da en el navegador y la ventana se entera', async () => {
  assert.equal((await call('PUT', '/api/strava', { clientId: '123', clientSecret: FAKE_APP.clientSecret })).status, 200);
  // El navegador no lleva la clave de la ventana.
  const start = await fetch(`${origin}/api/strava/connect`, { redirect: 'manual' });
  const cookie = start.headers.get('set-cookie')!.split(';')[0]!;
  const page = await (await fetch(start.headers.get('location')!)).text();
  const back = /href="([^"]+code=[^"]+)"/.exec(page)![1]!.replaceAll('&amp;', '&');

  // Sin la cookie de quien lo pidió no vale.
  assert.match(await (await fetch(back)).text(), /No se ha completado/);
  assert.match(await (await fetch(back, { headers: { cookie } })).text(), /Conexión completada/);
  assert.deepEqual(notices, ['strava-cancelado', 'strava-conectado']);

  const state = (await (await call('POST', '/api/sync/strava')).json()) as AppState;
  assert.ok(state.workouts.length > 0);
  const saved = readFileSync(join(dir, 'credentials.json'), 'utf8');
  assert.ok(!saved.includes(FAKE_APP.clientSecret) && !saved.includes('refreshToken'));
});

test('unas claves que no se pueden descifrar obligan a conectar otra vez, sin romper nada', async () => {
  const other = fileStore(dir, { ...vault, open: () => { throw new Error('otro ordenador'); } });
  assert.equal(await other.read('credentials'), null);
});

test('la copia lleva lo de Hevy, ajustes y retos, pero ni claves ni lo de la API de Strava', async () => {
  const demo = demoWorkouts('2026-12-18');
  const hevy = demo.filter((w) => w.source === 'hevy').map((w) => ({ ...w, origin: 'api' as const }));
  await store.write('hevy-api', { lastSync: new Date().toISOString(), workouts: hevy, templates: {} });
  await store.write('settings', { ...defaultSettings(), name: 'Ana' });
  await store.write('challenges', [{ id: 'r1', date: '2027-03-01', name: 'Media', kind: 'run', km: 21.1 }]);

  const raw = await (await call('GET', '/api/backup')).text();
  assert.ok(!raw.includes(FAKE_APP.clientSecret));
  const backup = JSON.parse(raw) as { workouts: { source: string; origin: string }[] };
  assert.equal(backup.workouts.length, hevy.length);
  assert.ok(backup.workouts.every((w) => w.source === 'hevy' && w.origin === 'file'));

  await store.remove('hevy-api');
  await store.write('settings', defaultSettings());
  await store.write('challenges', []);
  for (let i = 0; i < 2; i++) assert.equal((await call('POST', '/api/restore', { backup })).status, 200); // repetir no duplica
  const state = (await (await call('GET', '/api/state')).json()) as AppState;
  assert.equal(state.hevy.imported, hevy.length);
  assert.equal(state.settings!.name, 'Ana');
  assert.equal(state.challenges.length, 1);
});

test('una copia dañada no cambia nada', async () => {
  const before = await store.read('settings');
  const good = (await (await call('GET', '/api/backup')).json()) as { workouts: object[] };
  for (const backup of [null, {}, { ...good, version: 2 }, { ...good, workouts: [{ id: 1 }] }, { ...good, workouts: [{ ...good.workouts[0], date: 'ayer' }] }, { ...good, challenges: 'x' }]) {
    assert.equal((await call('POST', '/api/restore', { backup: backup && { ...backup, settings: { name: 'Intrusa' } } })).status, 400);
  }
  assert.deepEqual(await store.read('settings'), before);
});
