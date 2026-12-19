import { randomBytes, randomUUID } from 'node:crypto';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import type { AppState } from '../src/core/api.ts';
import { challengeFrom } from '../src/core/challenges.ts';
import { validKmGoal } from '../src/core/distance.ts';
import { importHevyCsv } from '../src/core/importHevy.ts';
import { importStravaCsv } from '../src/core/importStrava.ts';
import { GOAL_IDS } from '../src/core/goals.ts';
import { lookFrom } from '../src/core/look.ts';
import type { Settings, Workout } from '../src/core/types.ts';
import { checkKey, syncHevy } from './hevy.ts';
import { createStore, UserError } from './store.ts';
import { authorizeUrl, connectStrava, freshStrava, syncStrava } from './strava.ts';

const ROOT = join(import.meta.dirname, '..');
const PORT = Number(process.env.PORT ?? 4321);
const DEV = process.argv.includes('--dev');
const store = createStore(process.env.FORJA_DATA ?? join(ROOT, 'data'));
const REDIRECT = `http://localhost:${PORT}/api/strava/callback`;
let oauthState = '';

function state(): AppState {
  const c = store.read('credentials');
  const hevy = store.read('hevy-api');
  const strava = freshStrava(store);
  const imports = store.read('imports') ?? { hevy: [], strava: [] };
  const settings = store.read('settings');
  return {
    workouts: [...(hevy?.workouts ?? []), ...(strava?.workouts ?? []), ...imports.hevy, ...imports.strava],
    settings: settings && { ...settings, look: lookFrom(settings.look) },
    challenges: store.read('challenges') ?? [],
    hevy: { connected: !!c?.hevy, lastSync: hevy?.lastSync ?? null, imported: imports.hevy.length },
    strava: {
      configured: !!c?.strava, connected: !!c?.strava?.refreshToken,
      lastSync: strava?.fetchedAt ?? null, imported: imports.strava.length,
    },
  };
}

async function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > 60e6) throw new UserError('El archivo es demasiado grande. Sube solo el CSV, no el ZIP entero.', 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Record<string, unknown>;
  } catch {
    throw new UserError('Petición mal formada.');
  }
}

const text = (v: unknown, label: string): string => {
  if (typeof v !== 'string' || !v.trim()) throw new UserError(`Falta ${label}.`);
  return v.trim();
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

// Dos sincronizaciones a la vez de la misma fuente se unen en una.
const running = new Map<string, Promise<void>>();
function once(name: string, job: () => Promise<void>): Promise<void> {
  const current = running.get(name);
  if (current) return current;
  const p = job().finally(() => running.delete(name));
  running.set(name, p);
  return p;
}

async function api(req: IncomingMessage, res: ServerResponse, url: URL): Promise<void> {
  const route = `${req.method} ${url.pathname}`;
  const redirect = (to: string) => { res.writeHead(302, { location: to }).end(); };

  if (route === 'GET /api/strava/connect') {
    const c = store.read('credentials')?.strava;
    if (!c) return redirect('/?aviso=strava-sin-configurar');
    oauthState = randomBytes(16).toString('hex');
    return redirect(authorizeUrl(c.clientId, REDIRECT, oauthState));
  }
  if (route === 'GET /api/strava/callback') {
    const valid = oauthState && url.searchParams.get('state') === oauthState;
    oauthState = '';
    const code = url.searchParams.get('code');
    if (!valid || !code) return redirect('/?aviso=strava-cancelado');
    if (!url.searchParams.get('scope')?.includes('activity:read')) return redirect('/?aviso=strava-sin-permiso');
    try {
      await connectStrava(store, code);
      return redirect('/?aviso=strava-conectado');
    } catch {
      return redirect('/?aviso=strava-error');
    }
  }

  switch (route) {
    case 'GET /api/state': break;
    case 'PUT /api/settings': store.write('settings', validSettings(await body(req))); break;
    case 'PUT /api/challenges': { // sin id crea; con id cambia ese
      const b = await body(req);
      const all = store.read('challenges') ?? [];
      const at = all.findIndex((c) => c.id === b.id);
      const c = challengeFrom(b, at < 0 ? randomUUID() : all[at]!.id);
      if (!c) throw new UserError('Revisa el reto: necesita nombre, fecha y una distancia válida.');
      store.write('challenges', at < 0 ? [...all, c] : all.with(at, c));
      break;
    }
    case 'DELETE /api/challenges':
      store.write('challenges', (store.read('challenges') ?? []).filter((c) => c.id !== url.searchParams.get('id')));
      break;
    case 'PUT /api/hevy': {
      const apiKey = text((await body(req)).apiKey, 'la clave de Hevy');
      await checkKey(apiKey);
      store.write('credentials', { ...store.read('credentials'), hevy: { apiKey } });
      store.remove('hevy-api'); // puede ser otra cuenta
      break;
    }
    case 'PUT /api/strava': {
      const b = await body(req);
      const clientId = text(b.clientId, 'el Client ID');
      if (!/^\d+$/.test(clientId)) throw new UserError('El Client ID de Strava es un número.');
      store.write('credentials', { ...store.read('credentials'), strava: { clientId, clientSecret: text(b.clientSecret, 'el Client Secret') } });
      store.remove('strava-api');
      break;
    }
    case 'DELETE /api/hevy': case 'DELETE /api/strava': {
      const which = url.pathname.endsWith('hevy') ? 'hevy' : 'strava';
      const { [which]: _gone, ...rest } = store.read('credentials') ?? {};
      store.write('credentials', rest);
      store.remove(`${which}-api`);
      break;
    }
    case 'POST /api/sync/hevy': await once('hevy', () => syncHevy(store)); break;
    case 'POST /api/sync/strava': await once('strava', () => syncStrava(store)); break;
    case 'POST /api/import': {
      const csv = text((await body(req)).csv, 'el archivo');
      const isHevy = /exercise_title/i.test(csv.slice(0, 2000));
      const fresh = isHevy ? importHevyCsv(csv) : importStravaCsv(csv);
      const imports = store.read('imports') ?? { hevy: [], strava: [] };
      const which = isHevy ? 'hevy' : 'strava';
      const byId = new Map<string, Workout>([...imports[which], ...fresh].map((w) => [w.id, w]));
      store.write('imports', { ...imports, [which]: [...byId.values()] });
      break;
    }
    case 'DELETE /api/import/hevy': case 'DELETE /api/import/strava': {
      const imports = store.read('imports') ?? { hevy: [], strava: [] };
      store.write('imports', { ...imports, [url.pathname.endsWith('hevy') ? 'hevy' : 'strava']: [] });
      break;
    }
    default: throw new UserError('No existe.', 404);
  }
  json(res, 200, state());
}

const json = (res: ServerResponse, status: number, value: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }).end(JSON.stringify(value));
};

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.png': 'image/png',
};

function serveStatic(res: ServerResponse, pathname: string): void {
  const dist = join(ROOT, 'dist');
  const wanted = normalize(join(dist, decodeURIComponent(pathname)));
  const file = wanted.startsWith(dist + sep) && existsSync(wanted) && statSync(wanted).isFile() ? wanted : join(dist, 'index.html');
  if (!existsSync(file)) { res.writeHead(500).end('Falta compilar: npm run build'); return; }
  res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(res);
}

const server = createServer();
const vite = DEV
  ? await (await import('vite')).createServer({ root: ROOT, appType: 'spa', server: { middlewareMode: true, hmr: { server } } })
  : null;

server.on('request', async (req: IncomingMessage, res: ServerResponse) => {
  try {
    const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);
    // Solo este ordenador: ni otras webs abiertas en el navegador ni dominios que apunten aquí.
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) { res.writeHead(403).end(); return; }
    if (url.pathname.startsWith('/api/')) {
      if (req.method !== 'GET' && req.headers['x-forja'] !== '1') throw new UserError('Petición no permitida.', 403);
      await api(req, res, url);
    } else if (vite) vite.middlewares(req, res);
    else serveStatic(res, url.pathname);
  } catch (e) {
    const known = e instanceof UserError;
    const isImport = req.url === '/api/import' && e instanceof Error;
    if (!known && !isImport) console.error(e);
    const network = (e instanceof TypeError && e.message === 'fetch failed') || (e instanceof Error && e.name === 'TimeoutError');
    const message = known || isImport ? (e as Error).message
      : network ? 'No hay conexión con el servicio. Revisa tu red y prueba otra vez.' : 'Algo ha fallado en el servidor local. Mira la terminal.';
    if (!res.headersSent) json(res, known ? e.status : isImport ? 400 : 500, { error: message });
    else res.end();
  }
});

freshStrava(store); // borra lo caducado aunque no se abra el panel
setInterval(() => freshStrava(store), 3600_000).unref();
// Puerto ocupado: lo normal es que Forja ya esté abierta en otra terminal.
server.on('error', async (e: NodeJS.ErrnoException) => {
  if (e.code !== 'EADDRINUSE') throw e;
  const other = await fetch(`http://127.0.0.1:${PORT}/api/state`, { signal: AbortSignal.timeout(3000) })
    .then((r) => r.json() as Promise<Partial<AppState>>).catch(() => null);
  if (other?.workouts && other.hevy) {
    console.log(`Forja ya está abierta en http://localhost:${PORT}`);
    process.exit(0);
  }
  console.error(`Otro programa usa el puerto ${PORT}. Prueba con otro: PORT=${PORT + 1} npm start`);
  process.exit(1);
});
server.listen(PORT, '127.0.0.1', () => console.log(`Forja lista en http://localhost:${PORT}`));
