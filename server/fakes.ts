// Google, Strava y Hevy de mentira para probar la versión web sin cuentas ni claves.
// Solo lo usan las pruebas y `npm run web:prueba`; el servidor de verdad no lo carga.
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { demoWorkouts } from '../src/core/demo.ts';
import type { Kind } from '../src/core/types.ts';
import { SERVICES, type Service, type Source } from './oauth.ts';
import type { App } from './store.ts';

const SPORT: Record<Kind, string> = { strength: 'WeightTraining', run: 'Run', ride: 'Ride', swim: 'Swim', walk: 'Walk', other: 'Workout' };
export const FAKE_APP: App = { clientId: 'forja-prueba', clientSecret: 'secreto-prueba' };

/** Arranca los servicios simulados y apunta SERVICES hacia ellos. */
export async function startFakes(today: string) {
  const workouts = demoWorkouts(today);
  const strava = workouts.filter((w) => w.source === 'strava').reverse().map((w, i) => ({
    id: 9000 - i, name: w.name, sport_type: SPORT[w.kind], start_date: w.start, start_date_local: `${w.date}T09:00:00Z`,
    moving_time: Math.round(w.minutes * 60), distance: Math.round((w.km ?? 0) * 1000), total_elevation_gain: w.elevation, average_heartrate: w.avgHr,
  }));
  const hevy = workouts.filter((w) => w.source === 'hevy').reverse().map((w) => ({
    id: w.id, title: w.name, start_time: w.start, end_time: new Date(Date.parse(w.start) + w.minutes * 60000).toISOString(),
    exercises: w.exercises.map((e) => ({
      title: e.title, exercise_template_id: e.key,
      sets: e.sets.map((s) => ({ type: s.type, weight_kg: s.kg, reps: s.reps, distance_meters: s.meters, duration_seconds: s.seconds, rpe: s.rpe })),
    })),
  }));
  const keys = [...new Set(hevy.flatMap((w) => w.exercises.map((e) => e.exercise_template_id)))];

  const codes = new Map<string, URLSearchParams>(); // lo que se pidió al autorizar
  const valid: Record<Source, { access: Set<string>; refresh: Set<string> }> = {
    strava: { access: new Set(), refresh: new Set() }, hevy: { access: new Set(), refresh: new Set() },
  };
  const calls: string[] = [];
  let life = 3600; // segundos que dura cada token

  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://localhost');
    const [, service, ...rest] = url.pathname.split('/') as [string, Service, ...string[]];
    const step = rest.join('/');
    calls.push(`${req.method} ${url.pathname}`);
    const send = (status: number, value: unknown) => { res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(value)); };
    let raw = '';
    for await (const chunk of req) raw += String(chunk);
    const form = new URLSearchParams(raw);

    if (step === 'authorize') {
      const q = url.searchParams;
      const link = (label: string, params: Record<string, string>) => {
        const to = new URL(q.get('redirect_uri')!);
        for (const [k, v] of Object.entries({ ...params, state: q.get('state')! })) to.searchParams.set(k, v);
        return `<p><a href="${to.href.replaceAll('&', '&amp;')}">${label}</a></p>`;
      };
      const grant = (who: string) => {
        const code = randomUUID();
        codes.set(code, new URLSearchParams([...q, ['who', who]]));
        return { code, ...(service === 'strava' && { scope: 'read,activity:read_all' }) };
      };
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(
        `<!doctype html><meta name="viewport" content="width=device-width"><title>${SERVICES[service].name} simulado</title>
        <body style="font:18px system-ui;max-width:28rem;margin:15vh auto;padding:0 1rem"><h1>${SERVICES[service].name} simulado</h1><p>Página de prueba: no es ${SERVICES[service].name} ni usa tu cuenta.</p>
        ${service === 'google' ? link('Entrar como Ana', grant('ana')) + link('Entrar como Leo', grant('leo')) : link('Dar permiso a Forja', grant('ana'))}
        ${link('Cancelar', { error: 'access_denied' })}`);
      return;
    }
    if (step === 'token') {
      if (form.get('client_secret') !== FAKE_APP.clientSecret) return send(401, { error: 'invalid_client' });
      const asked = codes.get(form.get('code') ?? '');
      if (form.get('grant_type') === 'authorization_code') {
        if (!asked) return send(400, { error: 'invalid_grant' });
        codes.delete(form.get('code')!);
      }
      if (service === 'google') {
        const proof = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
        if (proof !== asked?.get('code_challenge') || form.get('redirect_uri') !== asked.get('redirect_uri')) return send(400, { error: 'invalid_grant' });
        const who = asked.get('who')!;
        const claims = { iss: 'https://accounts.google.com', aud: FAKE_APP.clientId, exp: Date.now() / 1000 + 3600, sub: `google-${who}`, email: `${who}@example.com` };
        return send(200, { id_token: `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.x` });
      }
      const v = valid[service as Source];
      // Cada token de renovación vale una sola vez, como en Hevy.
      if (form.get('grant_type') === 'refresh_token' && !v.refresh.delete(form.get('refresh_token')!)) {
        return send(400, service === 'hevy' ? { error: 'invalid_grant' } : { errors: [{ resource: 'RefreshToken', field: 'refresh_token', code: 'invalid' }] });
      }
      const t = { access_token: randomUUID(), refresh_token: randomUUID(), expires_in: life };
      v.access.add(t.access_token);
      v.refresh.add(t.refresh_token);
      return send(200, t);
    }
    if (step === 'revoke') {
      valid.strava.refresh.delete(form.get('token')!);
      return send(200, {});
    }
    if (!valid[service as Source]?.access.has(req.headers.authorization?.slice(7) ?? '')) return send(401, { message: 'Authorization Error' });
    const page = Number(url.searchParams.get('page') ?? 1);
    const size = Number(url.searchParams.get('pageSize') ?? url.searchParams.get('per_page') ?? 10);
    const part = <T,>(all: T[]) => all.slice((page - 1) * size, page * size);
    if (service === 'strava') return send(200, part(strava));
    if (step === 'v1/workouts') return send(200, { page_count: Math.ceil(hevy.length / size), workouts: part(hevy) });
    if (step === 'v1/workouts/events') return send(200, { page_count: 1, events: [] });
    return send(200, { page_count: Math.ceil(keys.length / size), exercise_templates: part(keys).map((id) => ({ id, primary_muscle_group: 'other', secondary_muscle_groups: [] })) });
  });
  await new Promise<void>((ok) => { server.listen(0, '127.0.0.1', ok); });
  const base = `http://localhost:${(server.address() as AddressInfo).port}`;
  for (const service of ['google', 'strava', 'hevy'] as const) {
    Object.assign(SERVICES[service], { authorize: `${base}/${service}/authorize`, token: `${base}/${service}/token`, revoke: `${base}/${service}/revoke`, api: `${base}/${service}` });
  }
  return {
    calls,
    /** Como si la persona quitara el permiso desde Strava o Hevy. */
    revoke(source: Source) { valid[source].access.clear(); valid[source].refresh.clear(); },
    setTokenLife(seconds: number) { life = seconds; },
    close() { server.close(); server.closeAllConnections(); },
  };
}
