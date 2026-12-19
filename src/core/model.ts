import { nextChallenge, viewChallenges, type ChallengeView } from './challenges.ts';
import { addDays, dayNum, daysInYear, weekStart, yearOf } from './dates.ts';
import { floorKm, kmByMonth, kmOf, kmPeriods, monthOf, timeLeft, weeklyKm, type KmPeriod } from './distance.ts';
import { n0, n1 } from './format.ts';
import { GOALS, goalAt, type AttrId } from './goals.ts';
import { buildInsights, type Insight } from './insights.ts';
import { levelFrom, rankOf } from './levels.ts';
import { GROUP_LABEL } from './muscles.ts';
import { GROUPS, KIND, type Challenge, type Group, type GoalPeriod, type Kind, type Settings, type Workout, type WorkSet } from './types.ts';

// Todo lo que enseña el panel sale de aquí: buildModel(entrenos, ajustes, hoy).
// No se guarda ningún resultado, así que borrar un entreno o cambiar una regla
// recalcula niveles, rachas y consejos sin dejar restos.

export type Sets = Record<Group, number>;
export type Mission = { id: string; label: string; done: number; target: number; unit: string; met: boolean };
/** Meta de kilómetros del mes o del año en curso. */
export type KmTarget = { id: string; when: string; label: string; done: number; target: number; met: boolean; note: string };

export type Week = {
  start: string;
  days: number;
  strength: number; // sesiones
  strengthMin: number;
  cardioMin: number;
  km: number; // del deporte con meta de distancia; 0 si el cardio va por minutos
  load: number;
  sets: Sets;
  goal: GoalPeriod;
  missions: Mission[];
  streakOk: boolean;
};

export type Lift = {
  key: string;
  title: string;
  sessions: number;
  best: number; // mejor 1RM estimado de siempre
  recent: number | null; // mejor de los últimos 28 días
  previous: number | null; // mejor de los 28 anteriores
  recentSessions: number;
  previousSessions: number;
  history: { date: string; e1rm: number }[];
};

export type Entry = { workout: Workout; xp: number; prs: string[]; sets: number; cardioMin: number };
export type DayMark = { strength: boolean; cardio: boolean; names: string[]; minutes: number };

export type YearStats = {
  year: number;
  trained: number;
  elapsed: number;
  total: number;
  perWeek: number; // media desde el primer registro del año
  lastYearSameDate: number | null;
  strength: number;
  cardio: number;
  hours: number;
  km: number;
};

/** Un año natural. Cada 1 de enero se vuelve al nivel 1 y el año cerrado queda aquí. */
export type Season = { year: number; xp: number; level: number };

export type Attribute = { id: AttrId; label: string; value: number | null; why: string };

export type Model = {
  today: string;
  goal: GoalPeriod;
  xp: number; // de la temporada
  level: number;
  levelXp: number;
  levelNeed: number; // 0 en el nivel máximo
  rank: number; // posición en RANKS, cambia el equipo del personaje
  seasons: Season[]; // la actual primero
  lastSeasonLevel: number | null; // nivel del año pasado en esta misma fecha
  entries: Entry[];
  weeks: Week[];
  week: Week;
  streak: { current: number; best: number; weekDone: boolean; daysLeft: number };
  days: Map<string, DayMark>;
  years: YearStats[];
  attributes: Attribute[];
  score: number | null;
  avgSets: Sets;
  lifts: Lift[];
  insights: Insight[];
  enoughData: boolean;
  challenges: ChallengeView[]; // por fecha, pasados incluidos
  next: ChallengeView | null;
  distance: KmTarget[]; // primero el mes, luego el año; solo los que tengan meta
  kmMonths: { id: string; km: number }[]; // últimos doce meses; vacío si el cardio va por minutos
};

const CARDIO_LOAD: Record<Kind, number> = { strength: 1, run: 1.2, ride: 0.9, swim: 1.1, walk: 0.5, other: 0.8 };
const WINDOW = 28;
export const MISSION_XP = 60;
const PR_XP = 25;

const emptySets = (): Sets => Object.fromEntries(GROUPS.map((g) => [g, 0])) as Sets;
const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

/** 1RM estimado (Epley). Con más de 12 repeticiones deja de ser fiable y se ignora. */
export function e1rm(s: WorkSet): number | null {
  if (s.type === 'warmup' || !s.kg || !s.reps || s.reps > 12) return null;
  return s.reps === 1 ? s.kg : s.kg * (1 + s.reps / 30);
}

const setWeight = (s: WorkSet) => (s.type === 'warmup' ? 0 : s.type === 'dropset' ? 0.5 : 1);

export function setsOf(w: Workout): Sets {
  const out = emptySets();
  for (const ex of w.exercises) {
    const n = sum(ex.sets.map(setWeight));
    if (ex.primary && ex.primary !== 'cardio') out[ex.primary] += n;
    if (ex.primary !== 'cardio') for (const g of ex.secondary) if (g !== ex.primary) out[g] += n / 2;
  }
  return out;
}

const hardSets = (w: Workout) =>
  sum(w.exercises.filter((e) => e.primary !== 'cardio').flatMap((e) => e.sets.map(setWeight)));

/** Minutos de cardio: la actividad entera, o la cinta y la bici dentro de un entreno de fuerza. */
export function cardioMinutes(w: Workout): number {
  if (w.kind !== 'strength') return w.minutes;
  const s = sum(w.exercises.filter((e) => e.primary === 'cardio').flatMap((e) => e.sets.map((x) => x.seconds ?? 0)));
  return Math.min(w.minutes, s / 60);
}

const soft = (n: number, knee: number) => (n <= knee ? n : knee + (n - knee) / 2);

/** Experiencia de un entreno. A partir de 25 series o 120 minutos cada extra vale la mitad. */
export function workoutXp(w: Workout, goal: GoalPeriod, prs: number): number {
  const mult = GOALS[goal.goal].xp;
  const cardio = cardioMinutes(w);
  const sets = hardSets(w);
  const strength = w.kind !== 'strength' ? 0 : sets > 0 ? soft(sets, 25) * 6 : soft(w.minutes - cardio, 120) * 1.5;
  const cardioXp = soft(cardio, 120) * 1.5 * (w.kind === 'strength' ? 1 : CARDIO_LOAD[w.kind]);
  return Math.round(strength * mult.strength + cardioXp * mult.cardio + Math.min(prs, 3) * PR_XP);
}

export function buildModel(all: Workout[], settings: Settings, today: string, planned: Challenge[] = []): Model {
  const workouts = all.filter((w) => w.date <= today).sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  const goal = goalAt(settings.goals, today);

  const { entries, lifts } = replay(workouts, settings, today);
  const weeks = buildWeeks(workouts, settings, today);
  const week = weeks[weeks.length - 1]!;
  const streak = buildStreak(weeks, settings.streakDays);

  const past = weeks.slice(0, -1);
  const periods = kmPeriods(workouts, settings.goals, today);
  const seasons = buildSeasons(entries, weeks, periods, yearOf(today));
  const { xp } = seasons[0]!;
  const lv = levelFrom(xp);

  const first = workouts[0]?.date ?? today;
  const historyDays = dayNum(today) - dayNum(first) + 1;
  const recent = workouts.filter((w) => dayNum(today) - dayNum(w.date) < WINDOW);
  const span = clamp(historyDays / 7, 1, WINDOW / 7);
  const avgSets = emptySets();
  for (const w of recent) for (const [g, n] of Object.entries(setsOf(w))) avgSets[g as Group] += n / span;
  const avgCardio = sum(recent.map(cardioMinutes)) / span;
  const km = goal.targets.km;
  const avgKm = km ? kmOf(recent, km.kind) / span : 0;
  const current = periods.filter((p) => today.startsWith(p.id));
  const enoughData = historyDays >= 14 && workouts.length >= 4;

  const attributes = buildAttributes({ goal, weeks, past, workouts, today, avgSets, avgCardio, avgKm, lifts, enoughData });
  const weights = GOALS[goal.goal].weights;
  const known = attributes.filter((a) => a.value !== null);
  const score = enoughData && known.length
    ? Math.round(sum(known.map((a) => a.value! * weights[a.id])) / sum(known.map((a) => weights[a.id])))
    : null;

  const days = buildDays(workouts);
  const challenges = viewChallenges(planned, workouts, today);
  const model = {
    challenges, next: nextChallenge(challenges),
    distance: current.map((p) => kmTarget(p, today)), kmMonths: km ? kmByMonth(workouts, km.kind, today) : [],
    today, goal, xp, ...lv, rank: rankOf(lv.level), seasons,
    lastSeasonLevel: levelLastYear(workouts, entries, settings, today), entries, weeks, week, streak, days,
    years: buildYears(workouts, days, today), attributes, score, avgSets, lifts, enoughData,
  };
  return { ...model, insights: buildInsights({ ...model, workouts, avgCardio, avgKm, periods: current }) };
}

/** Recorre la historia en orden para saber qué marcas eran récord el día que se hicieron. */
function replay(workouts: Workout[], settings: Settings, today: string): { entries: Entry[]; lifts: Lift[] } {
  const lifts = new Map<string, Lift>();
  const entries = workouts.map((w): Entry => {
    const prs: string[] = [];
    const tops = new Map<string, { title: string; e: number }>();
    for (const ex of w.exercises) {
      const top = Math.max(0, ...ex.sets.map((s) => e1rm(s) ?? 0));
      if (top > (tops.get(ex.key)?.e ?? 0)) tops.set(ex.key, { title: ex.title, e: top });
    }
    for (const [key, { title, e }] of tops) {
      const l = lifts.get(key) ?? {
        key, title, sessions: 0, best: 0, recent: null, previous: null,
        recentSessions: 0, previousSessions: 0, history: [],
      };
      // Las tres primeras sesiones sirven para tomar la medida, no cuentan como récord.
      if (l.sessions >= 3 && e > l.best * 1.005) prs.push(title);
      l.sessions++;
      l.best = Math.max(l.best, e);
      l.title = title;
      l.history.push({ date: w.date, e1rm: e });
      const ago = dayNum(today) - dayNum(w.date);
      if (ago < WINDOW) {
        l.recent = Math.max(l.recent ?? 0, e);
        l.recentSessions++;
      } else if (ago < WINDOW * 2) {
        l.previous = Math.max(l.previous ?? 0, e);
        l.previousSessions++;
      }
      lifts.set(key, l);
    }
    return {
      workout: w, prs, sets: hardSets(w), cardioMin: cardioMinutes(w),
      xp: workoutXp(w, goalAt(settings.goals, w.date), prs.length),
    };
  });

  // Principales: los que más has repetido en las últimas 12 semanas.
  const cutoff = addDays(today, -84);
  const freq = (l: Lift) => l.history.filter((h) => h.date > cutoff).length;
  const main = [...lifts.values()].filter((l) => freq(l) >= 3).sort((a, b) => freq(b) - freq(a) || b.best - a.best);
  return { entries, lifts: main.slice(0, 6) };
}

function buildWeeks(workouts: Workout[], settings: Settings, today: string): Week[] {
  const last = weekStart(today);
  const first = workouts[0] ? weekStart(workouts[0].date) : last;
  const byWeek = Map.groupBy(workouts, (w) => weekStart(w.date));
  const weeks: Week[] = [];
  for (let start = first; start <= last; start = addDays(start, 7)) {
    const ws = byWeek.get(start) ?? [];
    const sets = emptySets();
    for (const w of ws) for (const [g, n] of Object.entries(setsOf(w))) sets[g as Group] += n;
    const days = new Set(ws.map((w) => w.date)).size;
    const strength = ws.filter((w) => w.kind === 'strength').length;
    const cardioMin = sum(ws.map(cardioMinutes));
    const goal = goalAt(settings.goals, addDays(start, 6) < today ? addDays(start, 6) : today);
    const week: Week = {
      start, days, strength, cardioMin, sets, goal, missions: [],
      km: goal.targets.km ? floorKm(kmOf(ws, goal.targets.km.kind)) : 0,
      strengthMin: sum(ws.filter((w) => w.kind === 'strength').map((w) => w.minutes - cardioMinutes(w))),
      load: sum(ws.map((w) => (w.kind === 'strength' ? w.minutes : w.minutes * CARDIO_LOAD[w.kind]))),
      streakOk: days >= settings.streakDays,
    };
    week.missions = buildMissions(week, weeks.slice(-4));
    weeks.push(week);
  }
  return weeks;
}

function buildMissions(w: Week, previous: Week[]): Mission[] {
  const t = w.goal.targets;
  const mission = (id: string, label: string, done: number, target: number, unit: string): Mission =>
    ({ id, label, done, target, unit, met: target > 0 && done >= target });
  const out = [
    mission('dias', 'Entrena varios días', w.days, t.days, 'días'),
    mission('fuerza', 'Sesiones de fuerza', w.strength, t.strength, 'sesiones'),
    t.km
      ? mission('cardio', `${KIND[t.km.kind]} esta semana`, w.km, t.km.week, 'km')
      : mission('cardio', 'Minutos de cardio', Math.round(w.cardioMin), t.cardioMin, 'min'),
  ];
  // Misión especial: el grupo que menos series ha recibido en las cuatro semanas anteriores.
  const total = (g: Group) => sum(previous.map((p) => p.sets[g]));
  if (t.sets > 0 && previous.length >= 2 && GROUPS.some((g) => total(g) > 0)) {
    const weak = GROUPS.reduce((a, b) => (total(b) < total(a) ? b : a));
    if (total(weak) / previous.length < t.sets) {
      out.push(mission(`grupo-${weak}`, `Punto débil: ${GROUP_LABEL[weak].toLowerCase()}`, w.sets[weak], t.sets, 'series'));
    }
  }
  return out.filter((m) => m.target > 0);
}

function kmTarget(p: KmPeriod, today: string): KmTarget {
  const { left, gone } = timeLeft(p.id, today);
  const over = floorKm(p.done - p.target);
  const note = p.met ? `Conseguido${over > 0 ? `, con ${n1(over)} km de más` : ''}.`
    : `Faltan ${n1(floorKm(p.target - p.done + 0.09))} km${p.id.length === 4 ? `. A este ritmo acabas el año en ${n0(p.done / gone)}`
      : left === 1 ? ' y solo queda hoy' : ` y quedan ${left} días`}.`;
  const when = p.id.length === 4 ? p.id : monthOf(p.id);
  return { id: p.id, when, label: `${KIND[p.kind]} en ${when}`, done: p.done, target: p.target, met: p.met, note };
}

/** La semana en curso suma si ya cumple, pero no rompe la racha si todavía no. */
function buildStreak(weeks: Week[], need: number): Model['streak'] {
  let run = 0;
  let best = 0;
  weeks.forEach((w, i) => {
    if (w.streakOk) best = Math.max(best, ++run);
    else if (i < weeks.length - 1) run = 0;
  });
  const now = weeks[weeks.length - 1]!;
  return { current: run, best, weekDone: now.streakOk, daysLeft: Math.max(0, need - now.days) };
}

/**
 * XP por año natural. Misiones y racha van al año del lunes de su semana: así el 1 de enero
 * empieza de cero aunque la semana venga a medias. La racha sigue de un año a otro y da
 * 10 puntos por semana encadenada, hasta 100.
 */
function buildSeasons(entries: Entry[], weeks: Week[], periods: KmPeriod[], thisYear: number): Season[] {
  const xp = new Map<number, number>();
  const add = (year: number, n: number) => xp.set(year, (xp.get(year) ?? 0) + n);
  for (const e of entries) add(yearOf(e.workout.date), e.xp);
  for (const p of periods) if (p.met) add(Number(p.id.slice(0, 4)), p.xp);
  let run = 0;
  for (const w of weeks) {
    run = w.streakOk ? run + 1 : 0;
    add(yearOf(w.start), w.missions.filter((m) => m.met).length * MISSION_XP + Math.min(run, 10) * 10);
  }
  const first = entries[0] ? yearOf(entries[0].workout.date) : thisYear;
  return Array.from({ length: thisYear - first + 1 }, (_, i) => {
    const year = thisYear - i;
    const total = xp.get(year) ?? 0;
    return { year, xp: total, level: levelFrom(total).level };
  });
}

/** Solo si el año pasado está registrado desde el principio; si no, la comparación engaña. */
function levelLastYear(workouts: Workout[], entries: Entry[], settings: Settings, today: string): number | null {
  const year = yearOf(today) - 1;
  if (!workouts[0] || workouts[0].date >= `${year}-02-01`) return null;
  const date = `${year}${today.slice(4)}`;
  const until = entries.filter((e) => e.workout.date <= date);
  const weeks = buildWeeks(until.map((e) => e.workout), settings, date);
  return buildSeasons(until, weeks, kmPeriods(until.map((e) => e.workout), settings.goals, date), year)[0]!.level;
}

function buildDays(workouts: Workout[]): Map<string, DayMark> {
  const days = new Map<string, DayMark>();
  for (const w of workouts) {
    const d = days.get(w.date) ?? { strength: false, cardio: false, names: [], minutes: 0 };
    if (w.kind === 'strength') d.strength = true;
    else d.cardio = true;
    d.names.push(w.name);
    d.minutes += w.minutes;
    days.set(w.date, d);
  }
  return days;
}

function buildYears(workouts: Workout[], days: Map<string, DayMark>, today: string): YearStats[] {
  const thisYear = yearOf(today);
  const first = workouts[0] ? yearOf(workouts[0].date) : thisYear;
  const dates = [...days.keys()];
  const out: YearStats[] = [];
  for (let year = thisYear; year >= first; year--) {
    const ws = workouts.filter((w) => yearOf(w.date) === year);
    const total = daysInYear(year);
    const sameDate = `${year - 1}${today.slice(4)}`;
    const trained = dates.filter((d) => yearOf(d) === year).length;
    const elapsed = year === thisYear ? dayNum(today) - dayNum(`${year}-01-01`) + 1 : total;
    const before = year === first && workouts[0] ? dayNum(workouts[0].date) - dayNum(`${year}-01-01`) : 0;
    out.push({
      year, total, trained, elapsed,
      perWeek: trained / Math.max(1, (elapsed - before) / 7),
      // Solo se compara si el año pasado está registrado desde el principio.
      lastYearSameDate: year === thisYear && workouts[0] && workouts[0].date < `${year - 1}-02-01`
        ? dates.filter((d) => yearOf(d) === year - 1 && d <= sameDate).length : null,
      strength: ws.filter((w) => w.kind === 'strength').length,
      cardio: ws.filter((w) => w.kind !== 'strength').length,
      hours: sum(ws.map((w) => w.minutes)) / 60,
      km: sum(ws.map((w) => w.km ?? 0)),
    });
  }
  return out;
}

/** Empuje/tirón y tren superior/inferior, en series por semana. */
export function balance(s: Sets): { push: number; pull: number; upper: number; lower: number } {
  const push = s.pecho + s.hombros + s.triceps;
  const pull = s.espalda + s.biceps;
  return { push, pull, upper: push + pull, lower: s.cuadriceps + s.femoral + s.gluteo + s.gemelo };
}

/** Carga de los últimos 7 días frente a la media semanal de los 28 anteriores. */
export function loadRatio(workouts: Workout[], today: string): number | null {
  const loadOf = (w: Workout) => (w.kind === 'strength' ? w.minutes : w.minutes * CARDIO_LOAD[w.kind]);
  const bins = [0, 0, 0, 0, 0];
  for (const w of workouts) {
    const b = Math.floor((dayNum(today) - dayNum(w.date)) / 7);
    if (b < 5) bins[b]! += loadOf(w);
  }
  const before = bins.slice(1);
  if (before.filter((b) => b > 0).length < 3) return null;
  return bins[0]! / (sum(before) / 4);
}

function buildAttributes(c: {
  goal: GoalPeriod; weeks: Week[]; past: Week[]; workouts: Workout[]; today: string;
  avgSets: Sets; avgCardio: number; avgKm: number; lifts: Lift[]; enoughData: boolean;
}): Attribute[] {
  const t = c.goal.targets;
  const pct = (n: number) => Math.round(clamp(n) * 100);
  const attr = (id: AttrId, label: string, value: number | null, why: string): Attribute =>
    ({ id, label, value: c.enoughData ? value : null, why });

  const rated = c.lifts.filter((l) => l.sessions >= 3);
  const form = rated.length ? sum(rated.map((l) => clamp(((l.recent ?? 0) / l.best - 0.8) / 0.2))) / rated.length : null;

  const hasSets = sum(Object.values(c.avgSets)) > 0;
  const b = balance(c.avgSets);
  const ratio = (x: number, y: number) => (Math.max(x, y) > 0 ? Math.min(x, y) / Math.max(x, y) : 0);
  const lastWeeks = c.past.slice(-8);
  const covered = GROUPS.filter((g) => c.avgSets[g] >= t.sets).length;

  const load = loadRatio(c.workouts, c.today);
  const rest = 7 - new Set(c.workouts.filter((w) => dayNum(c.today) - dayNum(w.date) < 7).map((w) => w.date)).size;
  const spike = load === null ? 0 : clamp((load - 1.3) / 0.7);
  const recovery = clamp(1 - spike * 0.7 - (rest === 0 ? 0.4 : rest === 1 ? 0.1 : 0));

  return [
    attr('fuerza', 'Fuerza', form === null ? null : pct(form),
      'Lo cerca que estás de tus mejores marcas en tus ejercicios principales. 100 es estar en tu récord.'),
    attr('musculo', 'Músculo', hasSets ? pct(sum(GROUPS.map((g) => clamp(c.avgSets[g] / Math.max(1, t.sets)))) / GROUPS.length) : null,
      `${covered} de ${GROUPS.length} grupos musculares llegan a ${t.sets} series por semana.`),
    t.km
      ? attr('resistencia', 'Resistencia', pct(c.avgKm / weeklyKm(t.km)),
        `${n0(c.avgKm)} de ${n0(weeklyKm(t.km))} km de ${KIND[t.km.kind].toLowerCase()} por semana, media de 4 semanas.`)
      : attr('resistencia', 'Resistencia', pct(c.avgCardio / Math.max(1, t.cardioMin)),
        `${n0(c.avgCardio)} de ${t.cardioMin} minutos de cardio por semana, media de 4 semanas.`),
    attr('equilibrio', 'Equilibrio', hasSets ? pct((clamp(ratio(b.push, b.pull) / 0.8) + clamp(ratio(b.upper, b.lower) / 0.6)) / 2) : null,
      `Por semana: ${n0(b.push)} series de empuje y ${n0(b.pull)} de tirón; ${n0(b.upper)} de tren superior y ${n0(b.lower)} de inferior.`),
    attr('constancia', 'Constancia', lastWeeks.length ? pct(sum(lastWeeks.map((w) => clamp(w.days / Math.max(1, t.days)))) / lastWeeks.length) : null,
      `Días entrenados frente a tu objetivo de ${t.days} por semana, en las últimas ${lastWeeks.length} semanas.`),
    attr('recuperacion', 'Recuperación', pct(recovery),
      `${rest} ${rest === 1 ? 'día' : 'días'} de descanso en la última semana${load === null ? '' : `; carga al ${Math.round(load * 100)} % de tu media`}.`),
  ];
}
