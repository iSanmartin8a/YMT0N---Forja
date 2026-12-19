import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Challenge, Group, Settings, Workout } from '../src/core/types.ts';

export type Credentials = {
  hevy?: { apiKey: string };
  strava?: { clientId: string; clientSecret: string; refreshToken?: string; accessToken?: string; expiresAt?: number };
};
export type Muscles = { primary: Group | 'cardio' | null; secondary: Group[] };
export type HevyCache = { lastSync: string; workouts: Workout[]; templates: Record<string, Muscles> };
export type StravaCache = { fetchedAt: string; workouts: Workout[] };
export type Imports = { hevy: Workout[]; strava: Workout[] };

type Files = {
  settings: Settings;
  challenges: Challenge[];
  credentials: Credentials;
  'hevy-api': HevyCache;
  'strava-api': StravaCache;
  imports: Imports;
};

export function createStore(dir: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const path = (name: keyof Files) => join(dir, `${name}.json`);
  return {
    read<K extends keyof Files>(name: K): Files[K] | null {
      return existsSync(path(name)) ? (JSON.parse(readFileSync(path(name), 'utf8')) as Files[K]) : null;
    },
    /** Escribe en un temporal y renombra: si se corta a medias, queda la versión anterior. */
    write<K extends keyof Files>(name: K, value: Files[K]): void {
      const tmp = `${path(name)}.tmp`;
      writeFileSync(tmp, JSON.stringify(value), { mode: 0o600 });
      chmodSync(tmp, 0o600);
      renameSync(tmp, path(name));
    },
    remove(name: keyof Files): void {
      rmSync(path(name), { force: true });
    },
  };
}
export type Store = ReturnType<typeof createStore>;

/** Error con un mensaje pensado para enseñarlo en pantalla. */
export class UserError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
