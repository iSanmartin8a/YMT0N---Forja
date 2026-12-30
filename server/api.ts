import { randomBytes, randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AppState } from '../src/core/api.ts';
import { challengeFrom } from '../src/core/challenges.ts';
import { validKmGoal } from '../src/core/distance.ts';
import { GOAL_IDS } from '../src/core/goals.ts';
import { importHevyCsv } from '../src/core/importHevy.ts';
import { importStravaCsv } from '../src/core/importStrava.ts';
import { lookFrom } from '../src/core/look.ts';
import type { Settings, Workout } from '../src/core/types.ts';
import { makeBackup, restoreBackup } from './backup.ts';
import { cloudStore, deleteUser, findUser, signIn, type Db } from './cloud.ts';
import { checkKey, syncHevy } from './hevy.ts';
import { authorizeUrl, connect, forget, googleUser, Revoked, revokeStrava, SERVICES, type Service, type Source } from './oauth.ts';
import { createSecrets } from './secrets.ts';
import { UserError, type App, type Store } from './store.ts';
import { freshStrava, syncStrava } from './strava.ts';

/** Versión con cuentas: una base de datos y las aplicaciones de Forja en cada servicio. */
export type Web = { db: Db; secret: string; google: App; strava?: App; hevy?: App; contact?: string };
/**
 * La aplicación de escritorio. Solo su ventana conoce `key`. El permiso de Strava se da en el
 * navegador, así que al terminar hay que avisar a la ventana con `done`.
 */
export type Desktop = { key: string; done(notice: string): void };
/** Sin `web` es la versión local: una sola persona, sin entrar y con los datos en `local`. */
export type Config = { origin: string } & ({ local: Store; desktop?: Desktop; web?: undefined } | { web: Web; local?: undefined; desktop?: undefined });
type Session = { id: string; email: string | null; store: Store };

const MONTH = 30 * 86400;

const text = (v: unknown, label: string): string => {
  if (typeof v !== 'string' || !v.trim()) throw new UserError(`Falta ${label}.`);
  return v.trim();
};

/** La zona que dice el navegador, si existe. */
const zone = (req: IncomingMessage): string | undefined => {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: String(req.headers['x-tz']) }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
};

function validSettings(v: unknown): Settings {
  const s = v as Settings;
  const num = (n: unknown, max: number) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= max;
  const ok = s && typeof s.name === 'string' && num(s.streakDays, 7) && s.streakDays >= 1 && Array.isArray(s.goals) && s.goals.length > 0
    && s.goals.every((g) => /^\d{4}-\d{2}-\d{2}$/.test(g.from) && GOAL_IDS.includes(g.goal)
      && num(g.targets?.days, 7) && num(g.targets.strength, 14) && num(g.targets.cardioMin, 3000) && num(g.targets.sets, 60)
      && (g.targets.km === undefined || validKmGoal(g.targets.km)));
  if (!ok) throw new UserError('Los ajustes no son válidos.');
  return {
    name: s.name.slice(0, 40), look: lookFrom(s.look), streakDays: s.streakDays,
    goals: [...s.goals].sort((a, b) => a.from.localeCompare(b.from)),
  };
}

const none = { hevy: [], strava: [] };

export function createApi({ origin, local, web, desktop }: Config) {
  const { host, protocol } = new URL(origin);
  const secure = protocol === 'https:';
  const secrets = createSecrets(web?.secret ?? randomBytes(32).toString('hex'));

  // __Host-: el navegador solo la acepta por HTTPS y de este dominio exacto.
  const cookieName = (name: string) => `${secure ? '__Host-' : ''}forja-${name}`;
  const setCookie = (res: ServerResponse, name: string, value: string, seconds: number) =>
    res.appendHeader('set-cookie', `${cookieName(name)}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${secure ? '; Secure' : ''}`);
  const getCookie = (req: IncomingMessage, name: string) =>
    req.headers.cookie?.split('; ').find((c) => c.startsWith(`${cookieName(name)}=`))?.slice(cookieName(name).length + 1);

  async function session(req: IncomingMessage): Promise<Session | null> {
    if (local) return { id: 'local', email: null, store: local };
    const signed = secrets.verify<{ uid: string }>('sesion', getCookie(req, 'sesion'));
    const user = signed && await findUser(web.db, signed.uid);
    return user ? { ...user, store: cloudStore(web.db, secrets, user.id) } : null;
  }
  const startSession = (res: ServerResponse, uid: string) => setCookie(res, 'sesion', secrets.sign('sesion', { uid }, MONTH), MONTH);

  async function appOf(service: Service, s: Session | null): Promise<App | undefined> {
    if (web) return web[service];
    const own = service === 'strava' ? (await s!.store.read('credentials'))?.strava : undefined;
    return own?.clientId && own.clientSecret ? { clientId: own.clientId, clientSecret: own.clientSecret } : undefined;
  }

  async function state(s: Session | null): Promise<AppState> {
    const [c, hevy, strava, imports, settings, challenges] = s
      ? await Promise.all([s.store.read('credentials'), s.store.read('hevy-api'), freshStrava(s.store), s.store.read('imports'), s.store.read('settings'), s.store.read('challenges')])
      : [];
    const files = imports ?? none;
    return {
      workouts: [...(hevy?.workouts ?? []), ...(strava?.workouts ?? []), ...files.hevy, ...files.strava],
      settings: settings ? { ...settings, look: lookFrom(settings.look) } : null,
      challenges: challenges ?? [],
      hevy: { connected: !!c?.hevy, lastSync: hevy?.lastSync ?? null, imported: files.hevy.length },
      strava: {
        configured: !!web?.strava || !!c?.strava, connected: !!c?.strava?.refreshToken,
        lastSync: strava?.fetchedAt ?? null, imported: files.strava.length,
      },
      web: web ? { user: s?.email ?? null, connect: { strava: !!web.strava, hevy: !!web.hevy }, contact: web.contact ?? null } : null,
      desktop: !!desktop,
    };
  }

  async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req as AsyncIterable<Buffer>) {
      size += chunk.length;
      if (size > (web ? 20e6 : 60e6)) throw new UserError('El archivo es demasiado grande. Sube solo el CSV, no el ZIP entero.', 413);
      chunks.push(chunk);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
    } catch {
      throw new UserError('Petición mal formada.');
    }
  }

  // Dos sincronizaciones a la vez de la misma fuente y persona se unen en una.
  const running = new Map<string, Promise<void>>();
  function once(key: string, job: () => Promise<void>): Promise<void> {
    const current = running.get(key);
    if (current) return current;
    const p = job().finally(() => running.delete(key));
    running.set(key, p);
    return p;
  }
  const sync = (s: Session, source: Source, tz?: string) => once(`${s.id}:${source}`, async () => {
    const app = await appOf(source, s);
    try {
      await (source === 'hevy' ? syncHevy(s.store, app, tz) : syncStrava(s.store, app));
    } catch (e) {
      if (!(e instanceof Revoked)) throw e;
      await forget(s.store, source, true);
      throw new UserError(`${SERVICES[source].name} ya no da permiso a Forja. Vuelve a conectar la cuenta desde Ajustes.`, 409);
    }
  });

  /** Ida y vuelta a Google, Strava o Hevy. Son páginas, no llamadas: responden siempre con una redirección. */
  async function visit(req: IncomingMessage, res: ServerResponse, url: URL, service: Service, step: string): Promise<void> {
    const go = (to: string) => { res.writeHead(302, { location: to, 'cache-control': 'no-store' }).end(); };
    if (req.headers.host !== host) return go(origin + url.pathname + url.search); // la cookie es de un solo dominio
    const end = (notice: string) => {
      if (!desktop) return go(`/?aviso=${notice}`);
      desktop.done(notice);
      const title = notice.endsWith('-conectado') ? 'Conexión completada' : 'No se ha completado la conexión';
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" }).end(
        `<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Forja</title><body style="margin:0;min-height:100vh;display:grid;place-content:center;text-align:center;background:#0b0f24;color:#eef0ff;font:18px/1.5 system-ui"><h1 style="font-size:1.6rem;margin:0">${title}</h1><p>Vuelve a la ventana de Forja. Ya puedes cerrar esta pestaña.</p></body></html>`);
    };
    const s = await session(req);
    if (!s && service !== 'google') return end('sin-sesion');
    const app = await appOf(service, s);
    if (!app) return end(`${service}-sin-configurar`);
    const redirect = `${origin}/api/${service}/callback`;

    if (step === 'connect') {
      const flow = { service, uid: s?.id ?? null, state: randomBytes(16).toString('hex'), verifier: randomBytes(32).toString('base64url') };
      setCookie(res, 'permiso', secrets.sign('permiso', flow, 900), 900);
      return go(authorizeUrl(service, app, redirect, flow.state, flow.verifier));
    }

    const flow = secrets.verify<{ service: Service; uid: string | null; state: string; verifier: string }>('permiso', getCookie(req, 'permiso'));
    setCookie(res, 'permiso', '', 0);
    const code = url.searchParams.get('code');
    const same = flow && flow.service === service && flow.state === url.searchParams.get('state') && (service === 'google' || flow.uid === s?.id);
    if (!same || !code) return end(`${service}-cancelado`);
    if (service === 'strava' && !url.searchParams.get('scope')?.includes('activity:read')) return end('strava-sin-permiso');
    try {
      if (service === 'google') {
        const user = await googleUser(app, code, redirect, flow.verifier);
        startSession(res, (await signIn(web!.db, user.id, user.email)).id);
        return end('google-conectado');
      }
      await connect(s!.store, service, app, code);
      return end(`${service}-conectado`);
    } catch (e) {
      console.error(e);
      return end(`${service}-error`);
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
    const [, service, step] = /^\/api\/(google|strava|hevy)\/(connect|callback)$/.exec(url.pathname) ?? [];
    if (service && req.method === 'GET') return visit(req, res, url, service as Service, step!);
    // Otra web no puede añadir esta cabecera: así no puede actuar en tu nombre.
    if (req.method !== 'GET' && req.headers['x-forja'] !== '1') throw new UserError('Petición no permitida.', 403);

    let s = await session(req);
    const route = `${req.method} ${url.pathname}`;
    if (route === 'GET /api/state') {
      if (web && s) startSession(res, s.id); // se alarga con el uso
      return json(res, 200, await state(s));
    }
    if (!s) throw new UserError('Entra con tu cuenta para guardar cambios.', 401);

    if (local && route === 'GET /api/backup') return json(res, 200, await makeBackup(s.store));

    switch (route) {
      case 'PUT /api/settings': await s.store.write('settings', validSettings(await body(req))); break;
      case 'PUT /api/challenges': { // sin id crea; con id cambia ese
        const b = await body(req);
        await s.store.update('challenges', (now) => {
          const all = now ?? [];
          const at = all.findIndex((c) => c.id === b.id);
          const c = challengeFrom(b, at < 0 ? randomUUID() : all[at]!.id);
          if (!c) throw new UserError('Revisa el reto: necesita nombre, fecha y una distancia válida.');
          return at < 0 ? [...all, c] : all.with(at, c);
        });
        break;
      }
      case 'DELETE /api/challenges':
        await s.store.update('challenges', (all) => (all ?? []).filter((c) => c.id !== url.searchParams.get('id')));
        break;
      case 'POST /api/sync/hevy': await sync(s, 'hevy', zone(req)); break;
      case 'POST /api/sync/strava': await sync(s, 'strava'); break;
      case 'DELETE /api/hevy': await forget(s.store, 'hevy'); break;
      case 'DELETE /api/strava':
        if (web) await revokeStrava(s.store, web.strava);
        await forget(s.store, 'strava');
        break;
      case 'POST /api/import': {
        const csv = text((await body(req)).csv, 'el archivo');
        const which: Source = /exercise_title/i.test(csv.slice(0, 2000)) ? 'hevy' : 'strava';
        let fresh: Workout[];
        try {
          fresh = which === 'hevy' ? importHevyCsv(csv, zone(req)) : importStravaCsv(csv, zone(req));
        } catch (e) {
          throw new UserError((e as Error).message);
        }
        await s.store.update('imports', (now) => {
          const byId = new Map<string, Workout>([...(now ?? none)[which], ...fresh].map((w) => [w.id, w]));
          return { ...(now ?? none), [which]: [...byId.values()] };
        });
        break;
      }
      case 'DELETE /api/import/hevy': case 'DELETE /api/import/strava':
        await s.store.update('imports', (now) => ({ ...(now ?? none), [url.pathname.endsWith('hevy') ? 'hevy' : 'strava']: [] }));
        break;
      default:
        s = web ? await account(s, res, route) : await ownKeys(s, req, route);
    }
    json(res, 200, await state(s));
  }

  /** Solo con cuentas. */
  async function account(s: Session, res: ServerResponse, route: string): Promise<null> {
    if (route === 'DELETE /api/account') {
      await revokeStrava(s.store, web!.strava);
      await deleteUser(web!.db, s.id);
    } else if (route !== 'POST /api/logout') throw new UserError('No existe.', 404);
    setCookie(res, 'sesion', '', 0);
    return null;
  }

  /** Solo en local: cada persona pega las claves de sus propias aplicaciones. */
  async function ownKeys(s: Session, req: IncomingMessage, route: string): Promise<Session> {
    if (route === 'PUT /api/hevy') {
      const apiKey = text((await body(req)).apiKey, 'la clave de Hevy');
      await checkKey(apiKey);
      await s.store.update('credentials', (c) => ({ ...c, hevy: { apiKey } }));
      await s.store.remove('hevy-api'); // puede ser otra cuenta
    } else if (route === 'PUT /api/strava') {
      const b = await body(req);
      const clientId = text(b.clientId, 'el Client ID');
      if (!/^\d+$/.test(clientId)) throw new UserError('El Client ID de Strava es un número.');
      const clientSecret = text(b.clientSecret, 'el Client Secret');
      await s.store.update('credentials', (c) => ({ ...c, strava: { clientId, clientSecret } }));
      await s.store.remove('strava-api');
    } else if (route === 'POST /api/restore') {
      await restoreBackup(s.store, (await body(req)).backup, validSettings);
    } else throw new UserError('No existe.', 404);
    return s;
  }

  return handle;
}

export const json = (res: ServerResponse, status: number, value: unknown): void => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(value));
};
