import type { Look } from './look.ts';

export type Source = 'hevy' | 'strava';
export const KIND = { strength: 'Fuerza', run: 'Carrera', ride: 'Bici', swim: 'Natación', walk: 'Caminata', other: 'Otro' } as const;
export type Kind = keyof typeof KIND;

export const GROUPS = [
  'pecho', 'espalda', 'hombros', 'biceps', 'triceps',
  'cuadriceps', 'femoral', 'gluteo', 'gemelo', 'core',
] as const;
export type Group = (typeof GROUPS)[number];

export type WorkSet = {
  type: string; // normal | warmup | dropset | failure
  kg: number | null;
  reps: number | null;
  seconds: number | null;
  meters: number | null;
  rpe: number | null;
};

export type Exercise = {
  key: string; // identifica el ejercicio a lo largo del tiempo
  title: string;
  primary: Group | 'cardio' | null;
  secondary: Group[];
  sets: WorkSet[];
};

export type Workout = {
  id: string;
  source: Source;
  origin: 'api' | 'file';
  kind: Kind;
  name: string;
  start: string; // ISO con zona
  date: string; // día local, YYYY-MM-DD
  minutes: number;
  exercises: Exercise[];
  km: number | null;
  elevation: number | null;
  avgHr: number | null;
  url: string | null;
};

export type Challenge = { id: string; date: string; name: string; kind: Kind; km: number | null };

export type GoalId = 'hibrido' | 'musculo' | 'fuerza' | 'resistencia';

export type KmKind = 'run' | 'ride' | 'swim' | 'walk';
/** Metas de distancia en un deporte. Con 0 no hay meta para ese plazo. */
export type KmGoal = { kind: KmKind; week: number; month: number; year: number };

export type Targets = {
  days: number; // días de entreno por semana
  strength: number; // sesiones de fuerza por semana
  cardioMin: number; // minutos de cardio por semana
  km?: KmGoal; // si está, el cardio se mide en kilómetros y no en minutos
  sets: number; // series por grupo muscular y semana
};

/** Un objetivo vale desde su fecha hasta que empieza el siguiente. */
export type GoalPeriod = { from: string; goal: GoalId; targets: Targets };

export type Settings = {
  name: string;
  look: Look;
  streakDays: number; // días mínimos para que una semana sume racha
  goals: GoalPeriod[];
};
