import { DEFAULT_LOOK } from './look.ts';
import type { GoalId, GoalPeriod, Settings, Targets } from './types.ts';

export type GoalInfo = {
  label: string;
  heroClass: string;
  summary: string;
  targets: Targets;
  /** Cuánto pesa cada tipo de entreno en la experiencia. */
  xp: { strength: number; cardio: number };
  /** Cuánto pesa cada atributo en la nota global. Suman 1. */
  weights: Record<AttrId, number>;
};

export type AttrId = 'fuerza' | 'musculo' | 'resistencia' | 'equilibrio' | 'constancia' | 'recuperacion';

export const GOALS: Record<GoalId, GoalInfo> = {
  hibrido: {
    label: 'Híbrido', heroClass: 'Montaraz',
    summary: 'Fuerza y cardio a partes parecidas.',
    targets: { days: 4, strength: 3, cardioMin: 150, sets: 10 },
    xp: { strength: 1, cardio: 1 },
    weights: { fuerza: 0.15, musculo: 0.2, resistencia: 0.25, equilibrio: 0.1, constancia: 0.2, recuperacion: 0.1 },
  },
  musculo: {
    label: 'Ganar músculo', heroClass: 'Coloso',
    summary: 'Más series por grupo muscular; el cardio acompaña.',
    targets: { days: 4, strength: 4, cardioMin: 60, sets: 14 },
    xp: { strength: 1.15, cardio: 0.85 },
    weights: { fuerza: 0.15, musculo: 0.35, resistencia: 0.05, equilibrio: 0.15, constancia: 0.2, recuperacion: 0.1 },
  },
  fuerza: {
    label: 'Ganar fuerza', heroClass: 'Guerrero',
    summary: 'Subir marcas en tus levantamientos principales.',
    targets: { days: 4, strength: 4, cardioMin: 60, sets: 8 },
    xp: { strength: 1.15, cardio: 0.85 },
    weights: { fuerza: 0.35, musculo: 0.15, resistencia: 0.05, equilibrio: 0.1, constancia: 0.2, recuperacion: 0.15 },
  },
  resistencia: {
    label: 'Resistencia', heroClass: 'Explorador',
    summary: 'Volumen de carrera, bici o natación; la fuerza sostiene.',
    targets: { days: 5, strength: 2, cardioMin: 240, sets: 5 },
    xp: { strength: 0.85, cardio: 1.15 },
    weights: { fuerza: 0.05, musculo: 0.1, resistencia: 0.4, equilibrio: 0.05, constancia: 0.25, recuperacion: 0.15 },
  },
};

export const GOAL_IDS = Object.keys(GOALS) as GoalId[];

/** El primer objetivo cubre todo el historial, para que el primer cambio no lo reescriba. */
export const defaultSettings = (): Settings => ({
  name: '',
  look: DEFAULT_LOOK,
  streakDays: 2,
  goals: [{ from: '2000-01-01', goal: 'hibrido', targets: { ...GOALS.hibrido.targets } }],
});

/** Objetivo vigente en una fecha. Antes del primero se aplica el primero. */
export function goalAt(goals: GoalPeriod[], date: string): GoalPeriod {
  let current = goals[0]!;
  for (const g of goals) if (g.from <= date) current = g;
  return current;
}

/** Cambiar de objetivo no reescribe el pasado: abre un periodo nuevo desde hoy. */
export function changeGoal(goals: GoalPeriod[], today: string, goal: GoalId, targets: Targets): GoalPeriod[] {
  return [...goals.filter((g) => g.from < today), { from: today, goal, targets }];
}
