import type { Challenge, Settings, Workout } from './types.ts';

/** Lo que el servidor cuenta al navegador. Nunca incluye claves ni tokens. */
export type AppState = {
  workouts: Workout[];
  settings: Settings | null;
  challenges: Challenge[];
  hevy: { connected: boolean; lastSync: string | null; imported: number };
  strava: { configured: boolean; connected: boolean; lastSync: string | null; imported: number };
};
