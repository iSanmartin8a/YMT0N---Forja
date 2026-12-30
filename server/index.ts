import { join } from 'node:path';
import pg from 'pg';
import type { AppState } from '../src/core/api.ts';
import type { Config, Web } from './api.ts';
import { migrate, purgeStrava, type Db } from './cloud.ts';
import { createForja, ROOT } from './http.ts';
import { fileStore, type App } from './store.ts';
import { freshStrava } from './strava.ts';

const env = process.env;
const PORT = Number(env.PORT ?? 4321);

/** Las variables están explicadas en .env.example. */
async function webConfig(): Promise<Web> {
  const need = (name: string) => {
    const v = env[name]?.trim();
    if (!v) { console.error(`Falta ${name}. Mira .env.example.`); process.exit(1); }
    return v;
  };
  const app = (name: string): App => ({ clientId: need(`${name}_CLIENT_ID`), clientSecret: need(`${name}_CLIENT_SECRET`) });
  const secret = need('FORJA_SECRET');
  if (secret.length < 32) { console.error('FORJA_SECRET es demasiado corto: necesita 32 caracteres o más.'); process.exit(1); }

  const connectionString = need('DATABASE_URL');
  const ca = env.DATABASE_CA?.replaceAll('\\n', '\n');
  const pool = new pg.Pool({
    connectionString, max: 5,
    ssl: /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString) ? false : { ca, rejectUnauthorized: !!ca },
  });
  pool.on('error', (e) => console.error('Se ha cortado una conexión con la base de datos:', e.message)); // se abre otra sola
  const db: Db = { query: (text, params) => pool.query(text, params) as never };
  await migrate(db);
  return {
    db, secret, google: app('GOOGLE'), contact: env.FORJA_CONTACT,
    strava: env.STRAVA_CLIENT_ID ? app('STRAVA') : undefined,
    hevy: env.HEVY_CLIENT_ID ? app('HEVY') : undefined,
  };
}

// Con base de datos es la versión web con cuentas; sin ella, la local de siempre.
const origin = (env.DATABASE_URL && env.FORJA_URL?.replace(/\/$/, '')) || `http://localhost:${PORT}`;
const config: Config = env.DATABASE_URL
  ? { origin, web: await webConfig() }
  : { origin, local: fileStore(env.FORJA_DATA ?? join(ROOT, 'data')) };

// Lo caducado de Strava se borra aunque nadie abra el panel.
const purge = () => (config.web ? purgeStrava(config.web.db) : freshStrava(config.local)).catch((e: unknown) => console.error('No se ha podido borrar lo caducado de Strava:', e));
void purge();
setInterval(purge, 3600_000).unref();

const server = await createForja(config, process.argv.includes('--dev'));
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
// Solo se abre a la red cuando tiene una dirección pública.
server.listen(PORT, /^http:\/\/localhost/.test(origin) ? '127.0.0.1' : undefined, () => console.log(`Forja lista en ${origin}`));
