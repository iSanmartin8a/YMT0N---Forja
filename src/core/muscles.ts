import type { Group } from './types.ts';

export const GROUP_LABEL: Record<Group, string> = {
  pecho: 'Pecho', espalda: 'Espalda', hombros: 'Hombros', biceps: 'Bíceps', triceps: 'Tríceps',
  cuadriceps: 'Cuádriceps', femoral: 'Femoral', gluteo: 'Glúteo', gemelo: 'Gemelo', core: 'Core',
};

const HEVY: Record<string, Group | 'cardio'> = {
  chest: 'pecho', lats: 'espalda', upper_back: 'espalda', lower_back: 'espalda', traps: 'espalda',
  shoulders: 'hombros', biceps: 'biceps', triceps: 'triceps', quadriceps: 'cuadriceps',
  hamstrings: 'femoral', glutes: 'gluteo', abductors: 'gluteo', calves: 'gemelo',
  abdominals: 'core', cardio: 'cardio',
};

export const fromHevyMuscle = (m: string | null | undefined): Group | 'cardio' | null =>
  (m && HEVY[m]) || null;

export const plain = (s: string): string =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

type Guess = { primary: Group | 'cardio' | null; secondary: Group[] };

// El CSV de Hevy no trae el músculo, así que se deduce del nombre (inglés o español).
// Gana la primera regla que encaja: lo específico va antes que lo general.
const RULES: [RegExp, Group | 'cardio', Group[]][] = [
  [/treadmill|running|cycling|elliptical|rowing machine|stair|jump rope|air bike|cinta de correr|eliptica|comba|bicicleta|remo ergometro/, 'cardio', []],
  [/leg curl|curl femoral|curl de pierna|nordic|good morning|buenos dias/, 'femoral', []],
  [/romanian|rumano|stiff|straight leg deadlift/, 'femoral', ['gluteo', 'espalda']],
  [/hip thrust|glute|gluteo|hip abduction|abduccion|kickback \(glute|puente/, 'gluteo', ['femoral']],
  [/calf|gemelo|pantorrilla/, 'gemelo', []],
  [/leg extension|extension de (pierna|cuadriceps)/, 'cuadriceps', []],
  [/squat|sentadilla|leg press|prensa de pierna|prensa inclinada|lunge|zancada|step.?up|bulgar/, 'cuadriceps', ['gluteo']],
  [/leg raise|knee raise|crunch|plank|plancha|sit.?up|abdominal|ab wheel|rueda|russian twist|cable twist|elevacion de piernas/, 'core', []],
  [/deadlift|peso muerto/, 'espalda', ['gluteo', 'femoral']],
  [/tricep|skull ?crusher|press frances|pushdown|close grip bench|agarre cerrado/, 'triceps', []],
  [/lateral raise|elevacion(es)? lateral|front raise|elevacion(es)? frontal|rear delt|posterior|face pull|upright row/, 'hombros', []],
  [/shoulder press|overhead press|military|militar|arnold|press de hombro/, 'hombros', ['triceps']],
  [/pull.?up|chin.?up|dominada|pulldown|jalon/, 'espalda', ['biceps']],
  [/\brow\b|\brows\b|remo|pullover|shrug|encogimiento|back extension|hiperextension/, 'espalda', ['biceps']],
  [/bicep|hammer curl|preacher|predicador|martillo|\bcurl\b/, 'biceps', []],
  [/\bdips?\b|fondos/, 'pecho', ['triceps']],
  [/bench|press de banca|press banca|chest|pecho|\bfly\b|flyes|apertura|push.?up|flexion|cruce de poleas|crossover/, 'pecho', ['triceps', 'hombros']],
];

export function guessMuscles(title: string): Guess {
  const t = plain(title);
  for (const [re, primary, secondary] of RULES) if (re.test(t)) return { primary, secondary };
  return { primary: null, secondary: [] };
}
