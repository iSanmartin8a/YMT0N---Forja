import { PGlite } from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import type { AppState } from '../src/core/api.ts';
import { migrate, purgeStrava, type Db } from './cloud.ts';
import { FAKE_APP, startFakes } from './fakes.ts';
import { createForja } from './http.ts';
import { createSecrets } from './secrets.ts';

const memory = new PGlite();
const db = memory as Db;
let server: Server;
let origin = '';
let fakes: Awaited<ReturnType<typeof startFakes>>;

before(async () => {
  await migrate(db);
  await migrate(db); // arrancar otra vez no rompe nada
  fakes = await startFakes('2026-12-19');
  // El puerto tiene que ser el de la dirección pública: se reserva antes de montar la aplicación.
  const probe = (await import('node:http')).createServer();
  await new Promise<void>((ok) => { probe.listen(0, '127.0.0.1', ok); });
  const { port } = probe.address() as AddressInfo;
  await new Promise((ok) => probe.close(ok));
  origin = `http://localhost:${port}`;
  server = await createForja({ origin, web: { db, secret: 's'.repeat(32), google: FAKE_APP, strava: FAKE_APP, hevy: FAKE_APP } });
  await new Promise<void>((ok) => { server.listen(port, '127.0.0.1', ok); });
});
after(async () => { server.close(); server.closeAllConnections(); fakes.close(); await memory.close(); });

/** Un navegador con sus cookies. */
function browser() {
  const jar = new Map<string, string>();
  const go = async (url: string, init: RequestInit = {}) => {
    const res = await fetch(new URL(url, origin), { redirect: 'manual', ...init, headers: { ...init.headers, cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') } });
    for (const c of res.headers.getSetCookie()) {
      const [, k, v] = /^([^=]+)=([^;]*)/.exec(c)!;
      if (v) jar.set(k!, v); else jar.delete(k!);
    }
    return res;
  };
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await go(path, { method, headers: { 'x-forja': '1', 'x-tz': 'Europe/Madrid' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, data: (await res.json()) as AppState & { error?: string } };
  };
  /** Pulsa un botón de conectar, elige en la página simulada y vuelve a Forja. Devuelve el aviso final. */
  const visit = async (service: string, choice: string) => {
    const there = (await go(`/api/${service}/connect`)).headers.get('location')!;
    if (there.startsWith('/')) return there;
    const page = await (await fetch(there)).text();
    const back = new RegExp(`<a href="([^"]+)">${choice}`).exec(page)![1]!.replaceAll('&amp;', '&');
    return (await go(back)).headers.get('location')!;
  };
  return { jar, go, call, visit, state: async () => (await call('GET', '/api/state')).data };
}
const enter = async (who: string) => {
  const b = browser();
  assert.equal(await b.visit('google', `Entrar como ${who}`), '/?aviso=google-conectado');
  return b;
};
const count = async (sql: string) => (await db.query<{ n: number }>(`select count(*)::int as n from ${sql}`)).rows[0]!.n;
const csv = `"title","start_time","end_time","exercise_title","set_type","weight_kg","reps"
"Torso","28 Jun 2026, 00:10","28 Jun 2026, 01:10","Bench Press (Barbell)","normal",80,6`;

test('una visita ve el panel vacío y no puede guardar ni conectar nada', async () => {
  const b = browser();
  const s = await b.state();
  assert.deepEqual([s.web, s.workouts.length], [{ user: null, connect: { strava: true, hevy: true }, contact: null }, 0]);
  assert.equal((await b.call('PUT', '/api/settings', {})).status, 401);
  assert.equal((await b.call('POST', '/api/import', { csv })).status, 401);
  assert.equal(await b.visit('strava', 'Dar permiso'), '/?aviso=sin-sesion');
  assert.equal(await count('forja.users'), 0);
});

test('entrar con Google, guardar y volver a entrar', async () => {
  const ana = await enter('Ana');
  assert.equal((await ana.state()).web!.user, 'ana@example.com');
  const challenge = { name: 'Media de prueba', date: '2027-03-14', kind: 'run', km: 21.1 };
  assert.equal((await ana.call('PUT', '/api/challenges', challenge)).data.challenges.length, 1);
  const s = (await ana.call('POST', '/api/import', { csv })).data;
  // Las 00:10 de Madrid: sin la zona del navegador caería en el día anterior en un servidor en UTC.
  assert.deepEqual(s.workouts.map((w) => [w.start, w.date]), [['2026-06-27T22:10:00.000Z', '2026-06-28']]);

  await ana.call('POST', '/api/logout');
  assert.equal((await ana.state()).web!.user, null);
  const again = await (await enter('Ana')).state();
  assert.deepEqual([again.challenges[0]!.name, again.hevy.imported], ['Media de prueba', 1]);
  assert.equal(await count('forja.users'), 1);
  assert.equal((await (await enter('Leo')).state()).workouts.length, 0); // cada cuenta ve solo lo suyo
});

test('conectar con los botones, sincronizar y no guardar claves legibles', async () => {
  const ana = await enter('Ana');
  assert.equal(await ana.visit('strava', 'Cancelar'), '/?aviso=strava-cancelado');
  assert.equal(await ana.visit('strava', 'Dar permiso'), '/?aviso=strava-conectado');
  assert.equal(await ana.visit('hevy', 'Dar permiso'), '/?aviso=hevy-conectado');
  await Promise.all([ana.call('POST', '/api/sync/strava'), ana.call('POST', '/api/sync/hevy')]);
  const s = await ana.state();
  assert.ok(s.workouts.filter((w) => w.source === 'strava').length > 50);
  assert.ok(s.workouts.filter((w) => w.source === 'hevy').length > 50);
  assert.ok(!/token|secret/i.test(JSON.stringify({ ...s, workouts: [] })));

  const { rows } = await db.query<{ value: string; user_id: string }>(`select value, user_id from forja.docs where name = 'credentials'`);
  assert.equal(rows.length, 1);
  assert.ok(typeof rows[0]!.value === 'string' && !/oken|[0-9a-f]{8}-/.test(rows[0]!.value));
  const secrets = createSecrets('s'.repeat(32));
  assert.ok(secrets.unseal<{ hevy: { refreshToken: string } }>(rows[0]!.value, rows[0]!.user_id).hevy.refreshToken);
  assert.throws(() => secrets.unseal(rows[0]!.value, 'otra-cuenta'));
  assert.throws(() => createSecrets('x'.repeat(32)).unseal(rows[0]!.value, rows[0]!.user_id));
});

test('renueva los permisos caducados, también los de Hevy, que valen una sola vez', async () => {
  const ana = await enter('Ana');
  fakes.setTokenLife(1);
  await ana.visit('strava', 'Dar permiso');
  await ana.visit('hevy', 'Dar permiso');
  for (let i = 0; i < 3; i++) {
    // Las dos a la vez y repetidas: guardan sus tokens nuevos sin pisarse.
    const all = await Promise.all(['strava', 'hevy', 'hevy', 'strava'].map((x) => ana.call('POST', `/api/sync/${x}`)));
    assert.deepEqual(all.map((r) => r.status), [200, 200, 200, 200]);
  }
  fakes.setTokenLife(3600);
});

test('si se retira el permiso en Strava o Hevy se borra lo suyo y queda lo demás', async () => {
  const ana = await enter('Ana');
  for (const source of ['strava', 'hevy'] as const) {
    await ana.visit(source, 'Dar permiso');
    await ana.call('POST', `/api/sync/${source}`);
    fakes.revoke(source);
    const r = await ana.call('POST', `/api/sync/${source}`);
    assert.equal(r.status, 409);
    assert.match(r.data.error!, /ya no da permiso/);
  }
  const s = await ana.state();
  assert.deepEqual([s.strava.connected, s.hevy.connected, s.workouts.length, s.challenges.length], [false, false, 1, 1]); // solo el CSV y el reto
});

test('desconectar retira el permiso en Strava y borra sus datos', async () => {
  const ana = await enter('Ana');
  await ana.visit('strava', 'Dar permiso');
  await ana.call('POST', '/api/sync/strava');
  fakes.calls.length = 0;
  const s = (await ana.call('DELETE', '/api/strava')).data;
  assert.deepEqual([s.strava.connected, s.workouts.length], [false, 1]);
  assert.deepEqual(fakes.calls, ['POST /strava/revoke']);
});

test('lo bajado de Strava caduca a los 7 días aunque nadie entre', async () => {
  const ana = await enter('Ana');
  await ana.visit('strava', 'Dar permiso');
  await ana.call('POST', '/api/sync/strava');
  await db.query(`update forja.docs set updated_at = now() - interval '6 days' where name = 'strava-api'`);
  await purgeStrava(db);
  assert.equal(await count(`forja.docs where name = 'strava-api'`), 1);
  await db.query(`update forja.docs set updated_at = now() - interval '8 days'`);
  await purgeStrava(db);
  assert.equal(await count(`forja.docs where name = 'strava-api'`), 0);
  const s = await ana.state();
  assert.deepEqual([s.strava.connected, s.strava.lastSync, s.hevy.imported], [true, null, 1]);
});

test('no se puede entrar ni conectar con permisos, cookies o peticiones ajenas', async () => {
  const ana = await enter('Ana');
  await ana.call('DELETE', '/api/strava');
  // Alguien intenta colar su propio código: el estado no coincide con el que pidió Ana.
  await ana.go('/api/strava/connect');
  assert.equal((await ana.go('/api/strava/callback?code=x&scope=activity:read&state=falso')).headers.get('location'), '/?aviso=strava-cancelado');
  // Un permiso empezado en una cuenta no se puede terminar en otra.
  const leo = await enter('Leo');
  const there = new URL((await leo.go('/api/strava/connect')).headers.get('location')!);
  ana.jar.set('forja-permiso', leo.jar.get('forja-permiso')!);
  assert.equal((await ana.go(`/api/strava/callback?code=x&scope=activity:read&state=${there.searchParams.get('state')}`)).headers.get('location'), '/?aviso=strava-cancelado');
  assert.equal((await ana.state()).strava.connected, false);

  const fake = browser();
  for (const value of ['', 'x.y', leo.jar.get('forja-permiso')!, `${leo.jar.get('forja-sesion')!.split('.')[0]}.AAAA`]) {
    fake.jar.set('forja-sesion', value);
    assert.equal((await fake.state()).web!.user, null);
  }
  assert.equal((await ana.go('/api/logout', { method: 'POST' })).status, 403); // sin la cabecera de Forja
  assert.equal((await ana.call('PUT', '/api/strava', { clientId: '1', clientSecret: 's' })).status, 404); // eso es solo de la versión local
});

test('borrar la cuenta lo borra todo y cierra la sesión', async () => {
  const leo = await enter('Leo');
  await leo.call('POST', '/api/import', { csv });
  const before = await count('forja.users');
  const other = browser();
  for (const [k, v] of leo.jar) other.jar.set(k, v); // sesión abierta en otro dispositivo
  assert.equal((await leo.call('DELETE', '/api/account')).data.web!.user, null);
  assert.equal(await count('forja.users'), before - 1);
  assert.equal(await count('forja.docs d left join forja.users u on u.id = d.user_id where u.id is null'), 0);
  assert.equal((await other.state()).web!.user, null);
});
