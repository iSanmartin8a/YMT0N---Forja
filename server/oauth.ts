import { createHash } from 'node:crypto';
import { UserError, type App, type Store, type Token } from './store.ts';

// Strava ha anunciado que la dirección de su API cambia a https://api-v3.strava.com,
// disponible desde el 4 de enero de 2027. Basta con definir STRAVA_API_BASE.
/** Direcciones de cada servicio. Las pruebas las cambian por otras simuladas. */
export const SERVICES = {
  google: { name: 'Google', authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token' },
  strava: {
    name: 'Strava', authorize: 'https://www.strava.com/oauth/authorize', token: 'https://www.strava.com/oauth/token',
    revoke: 'https://www.strava.com/oauth/revoke', api: (process.env.STRAVA_API_BASE ?? 'https://www.strava.com/api/v3').replace(/\/$/, ''),
  },
  // Esquema oficial: https://developers.hevy.com/docs
  hevy: { name: 'Hevy', authorize: 'https://hevy.com/oauth/authorize', token: 'https://hevy.com/api/token', api: 'https://api.hevyapp.com' },
};
export type Service = keyof typeof SERVICES;
export type Source = 'hevy' | 'strava';

/** La persona ha quitado el permiso desde Strava o Hevy: hay que olvidar lo que llegó por ahí. */
export class Revoked extends Error {}

const challenge = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');

export function authorizeUrl(service: Service, app: App, redirect: string, state: string, verifier: string): string {
  const extra: Record<Service, Record<string, string>> = {
    google: { response_type: 'code', scope: 'openid email', prompt: 'select_account', code_challenge: challenge(verifier), code_challenge_method: 'S256' },
    strava: { response_type: 'code', scope: 'read,activity:read_all', approval_prompt: 'auto' },
    hevy: {}, // sus permisos se eligen al crear la aplicación en Hevy
  };
  return `${SERVICES[service].authorize}?${new URLSearchParams({ client_id: app.clientId, redirect_uri: redirect, state, ...extra[service] })}`;
}

async function tokenRequest<T>(service: Service, app: App, params: Record<string, string>): Promise<T> {
  const { name, token } = SERVICES[service];
  const res = await fetch(token, {
    method: 'POST', signal: AbortSignal.timeout(30_000),
    body: new URLSearchParams({ client_id: app.clientId, client_secret: app.clientSecret, ...params }),
  });
  if (res.ok) return (await res.json()) as T;
  const why = await res.text();
  // Solo si lo rechazado es el permiso: con un Client Secret mal puesto no hay que desconectar a nadie.
  if (params.grant_type === 'refresh_token' && res.status < 500 && /RefreshToken|invalid_grant/.test(why)) throw new Revoked(name);
  console.error(`${name} rechaza el token: ${res.status} ${why.slice(0, 300)}`);
  throw new UserError(res.status < 500 ? `${name} no acepta la conexión. Vuelve a conectar la cuenta.` : `${name} ha respondido con un error ${res.status}. Prueba más tarde.`, 502);
}

type RawToken = { access_token: string; refresh_token: string; expires_at?: number; expires_in?: number };
const toToken = (t: RawToken): Token => ({
  accessToken: t.access_token, refreshToken: t.refresh_token, expiresAt: t.expires_at ?? Math.floor(Date.now() / 1000) + (t.expires_in ?? 0),
});

/** Quién ha entrado. El token llega directo de Google por HTTPS: no hace falta comprobar su firma. */
export async function googleUser(app: App, code: string, redirect: string, verifier: string): Promise<{ id: string; email: string }> {
  const t = await tokenRequest<{ id_token: string }>('google', app, { code, grant_type: 'authorization_code', redirect_uri: redirect, code_verifier: verifier });
  const claims = JSON.parse(Buffer.from(t.id_token.split('.')[1] ?? '', 'base64url').toString('utf8')) as { iss: string; aud: string; exp: number; sub: string; email: string };
  if (!/^(https:\/\/)?accounts\.google\.com$/.test(claims.iss) || claims.aud !== app.clientId || claims.exp * 1000 < Date.now() || !claims.sub) {
    throw new Error('Google ha devuelto una identidad que no es para esta aplicación.');
  }
  return { id: claims.sub, email: claims.email };
}

export async function connect(store: Store, source: Source, app: App, code: string): Promise<void> {
  const token = toToken(await tokenRequest<RawToken>(source, app, { code, grant_type: 'authorization_code' }));
  await store.remove(`${source}-api`); // puede ser otra cuenta
  await store.update('credentials', (c) => ({ ...c, [source]: { ...(source === 'strava' && c?.strava), ...token } }));
}

/** Token vigente. Si está a punto de caducar lo renueva, y guarda el nuevo antes de usarlo: el de Hevy solo vale una vez. */
export async function accessToken(store: Store, source: Source, app: App | undefined): Promise<string> {
  const now = (await store.read('credentials'))?.[source] as Partial<Token> | undefined;
  if (!now?.refreshToken || !app) throw new UserError(`Conecta ${SERVICES[source].name} antes de sincronizar.`);
  if (now.accessToken && (now.expiresAt ?? 0) * 1000 > Date.now() + 300_000) return now.accessToken;
  const token = toToken(await tokenRequest<RawToken>(source, app, { grant_type: 'refresh_token', refresh_token: now.refreshToken }));
  await store.update('credentials', (c) => (c?.[source] ? { ...c, [source]: { ...c[source], ...token } } : c ?? {})); // si se desconectó mientras tanto, nada
  return token.accessToken;
}

/** Olvida los permisos y los datos que llegaron por la API. Lo importado por CSV se queda. */
export async function forget(store: Store, source: Source, keepApp = false): Promise<void> {
  await store.update('credentials', (c) => {
    const { [source]: gone, ...rest } = c ?? {};
    const app = keepApp && gone && 'clientId' in gone ? { strava: { clientId: gone.clientId, clientSecret: gone.clientSecret } } : {};
    return { ...rest, ...app };
  });
  await store.remove(`${source}-api`);
}

/** Retira el permiso también en Strava. Hevy no tiene forma de hacerlo desde fuera. */
export async function revokeStrava(store: Store, app: App | undefined): Promise<void> {
  const token = (await store.read('credentials'))?.strava?.refreshToken;
  if (!token || !app) return;
  const res = await fetch(SERVICES.strava.revoke, {
    method: 'POST', signal: AbortSignal.timeout(10_000), body: new URLSearchParams({ token, token_type_hint: 'refresh_token' }),
    headers: { authorization: `Basic ${Buffer.from(`${app.clientId}:${app.clientSecret}`).toString('base64')}` },
  }).catch(() => null);
  if (!res?.ok) console.error(`Strava no ha confirmado la retirada del permiso: ${res?.status ?? 'sin respuesta'}`);
}

/** Si se ha desconectado a mitad de una sincronización, lo bajado ya no se puede guardar. */
export const stillConnected = async (store: Store, source: Source): Promise<boolean> => {
  const c = (await store.read('credentials'))?.[source];
  return !!c && ('apiKey' in c || !!c.refreshToken);
};
