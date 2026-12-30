import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Challenge, Group, Settings, Workout } from '../src/core/types.ts';

/** Aplicación registrada en Google, Strava o Hevy. */
export type App = { clientId: string; clientSecret: string };
export type Token = { accessToken: string; refreshToken: string; expiresAt: number }; // en segundos
export type Credentials = {
  hevy?: { apiKey: string } | Token;
  /** En local también la aplicación de Strava de cada uno. */
  strava?: Partial<App & Token>;
};
export type Muscles = { primary: Group | 'cardio' | null; secondary: Group[] };
export type HevyCache = { lastSync: string; workouts: Workout[]; templates: Record<string, Muscles> };
export type StravaCache = { fetchedAt: string; workouts: Workout[] };
export type Imports = { hevy: Workout[]; strava: Workout[] };

export type Files = {
  settings: Settings;
  challenges: Challenge[];
  credentials: Credentials;
  'hevy-api': HevyCache;
  'strava-api': StravaCache;
  imports: Imports;
};

/** Los datos de una persona: archivos en local, filas en la web (cloud.ts). */
export type Store = {
  read<K extends keyof Files>(name: K): Promise<Files[K] | null>;
  write<K extends keyof Files>(name: K, value: Files[K]): Promise<void>;
  /** Lee, cambia y guarda sin que otra petición se cuele en medio. */
  update<K extends keyof Files>(name: K, change: (now: Files[K] | null) => Files[K]): Promise<void>;
  remove(name: keyof Files): Promise<void>;
};

/** Cifra las claves con el almacén del sistema. Solo lo hay en la aplicación de escritorio. */
export type Vault = { seal(text: string): string; open(sealed: string): string };

export function fileStore(dir: string, vault?: Vault): Store {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = (name: keyof Files) => join(dir, `${name}.json`);
  const read = <K extends keyof Files>(name: K): Files[K] | null => {
    if (!existsSync(path(name))) return null;
    const value = JSON.parse(readFileSync(path(name), 'utf8')) as Files[K] | { sealed: string };
    if (!vault || name !== 'credentials' || !('sealed' in value)) return value as Files[K];
    try {
      return JSON.parse(vault.open(value.sealed)) as Files[K];
    } catch {
      console.error('No se han podido descifrar las claves: hay que volver a conectar las cuentas.');
      return null;
    }
  };
  /** Escribe en un temporal y renombra: si se corta a medias, queda la versión anterior. */
  const write = <K extends keyof Files>(name: K, value: Files[K]): void => {
    const tmp = `${path(name)}.tmp`;
    const text = JSON.stringify(value);
    writeFileSync(tmp, vault && name === 'credentials' ? JSON.stringify({ sealed: vault.seal(text) }) : text, { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, path(name));
  };
  return {
    read: async (name) => read(name),
    write: async (name, value) => write(name, value),
    update: async (name, change) => write(name, change(read(name))), // sin await en medio
    remove: async (name) => rmSync(path(name), { force: true }),
  };
}

/** Error con un mensaje pensado para enseñarlo en pantalla. */
export class UserError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
