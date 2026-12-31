// Cromo del año: qué se enseña y con qué logro. El dibujo está en ui/card.ts.
import { yearOf } from './dates.ts';
import { floorKm, KM_GOALS, KM_KINDS, monthOf } from './distance.ts';
import { n0, n1 } from './format.ts';
import { GOALS } from './goals.ts';
import { RANKS } from './levels.ts';
import type { Model } from './model.ts';
import type { KmKind, Settings } from './types.ts';

export type MonthKm = { id: string; km: number; met: boolean };
/** Un dato del año que puede ir destacado. Con `months` se dibujan los doce meses. */
export type Feat = { id: string; title: string; note: string; months?: MonthKm[] };
export type YearCard = {
  year: number; level: number; rank: string; heroClass: string; xp: number;
  stats: { value: string; label: string }[];
  feats: Feat[]; // el primero es el que se propone
};

/** Los últimos quince días del año. */
export const cardSeason = (today: string): boolean => today.slice(5) >= '12-17';

const DOING: Record<KmKind, string> = { run: 'corriendo', ride: 'en bici', swim: 'nadando', walk: 'caminando' };
/** Cifras redondas de las que presumir cada mes. */
const STEPS: Record<KmKind, number[]> = {
  run: [25, 50, 75, 100, 125, 150, 200, 250, 300, 400],
  ride: [50, 100, 150, 200, 300, 400, 500, 750, 1000],
  swim: [2, 5, 10, 15, 20, 30, 40],
  walk: [25, 50, 75, 100, 150, 200, 300],
};
// Kilómetros en línea recta desde Madrid, redondeados hacia arriba.
const TRIPS: [number, string][] = [
  [310, 'Valencia'], [510, 'Barcelona'], [1060, 'París'], [1370, 'Roma'], [1880, 'Berlín'], [2380, 'Atenas'], [3450, 'Moscú'], [5780, 'Nueva York'], [9100, 'Río de Janeiro'], [10800, 'Tokio'],
];
const EVEREST = 8849;
const WEEKDAYS = ['domingos', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábados'];

const day = new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const dayOf = (date: string) => day.format(new Date(`${date}T00:00:00Z`));
const total = (ns: number[]) => ns.reduce((a, b) => a + b, 0);

export function buildCard(m: Model, settings: Settings): YearCard {
  const y = m.years[0]!;
  const rank = RANKS[m.rank]!;
  const n = (value: number, one: string, many: string) => ({ value: n0(value), label: Math.round(value) === 1 ? one : many });
  return {
    year: y.year, level: m.level, rank: rank.name, heroClass: GOALS[m.goal.goal].heroClass, xp: m.xp,
    stats: [
      n(y.trained, 'día entrenado', 'días entrenados'),
      y.km >= 1 ? n(Math.floor(y.km), 'kilómetro', 'kilómetros') : n(y.strength + y.cardio, 'entreno', 'entrenos'),
      n(Math.floor(y.hours), 'hora', 'horas'),
    ],
    feats: buildFeats(m, settings),
  };
}

function buildFeats(m: Model, settings: Settings): Feat[] {
  const year = yearOf(m.today);
  const entries = m.entries.filter((e) => yearOf(e.workout.date) === year);
  const ws = entries.map((e) => e.workout);
  const goal = m.goal.targets.km;
  const top: Feat[] = [];
  const more: Feat[] = [];

  // Kilómetros por deporte: todos los meses por encima de una cifra, o la mayoría.
  const kmBy = (kind: KmKind) => floorKm(total(ws.filter((w) => w.kind === kind).map((w) => w.km ?? 0)));
  const sports = [...KM_KINDS].sort((a, b) => Number(b === goal?.kind) - Number(a === goal?.kind) || kmBy(b) / KM_GOALS[b].year - kmBy(a) / KM_GOALS[a].year);
  for (const kind of sports) {
    const months = Array.from({ length: 12 }, (_, i) => {
      const id = `${year}-${String(i + 1).padStart(2, '0')}`;
      return { id, km: floorKm(total(ws.filter((w) => w.kind === kind && w.date.startsWith(id)).map((w) => w.km ?? 0))) };
    });
    const own = goal?.kind === kind ? goal.month : 0;
    const low = months.reduce((a, b) => (b.km < a.km ? b : a));
    const every = Math.max(own <= low.km ? own : 0, ...STEPS[kind].filter((s) => s <= low.km));
    if (every > 0) {
      top.push({
        id: `meses-${kind}`, title: `${n0(every)} km ${DOING[kind]} todos los meses`,
        note: `El mes más corto fue ${monthOf(low.id)}, con ${n1(low.km)} km.`, months: months.map((x) => ({ ...x, met: true })),
      });
    }
    // La meta propia no llega a todos los meses, pero sí a la mayoría.
    const target = own || KM_GOALS[kind].month;
    const met = months.filter((x) => x.km >= target).length;
    if (every < target && met >= 6) {
      more.push({
        id: `mayoria-${kind}`, title: `${met} meses con ${n0(target)} km ${DOING[kind]}`,
        note: `El mejor fue ${monthOf(months.reduce((a, b) => (b.km > a.km ? b : a)).id)}.`, months: months.map((x) => ({ ...x, met: x.km >= target })),
      });
    }
  }

  const done = m.challenges.filter((c) => c.done && yearOf(c.date) === year);
  if (done.length === 1) {
    top.push({ id: 'reto', title: done[0]!.name, note: `Reto conseguido el ${dayOf(done[0]!.date)}.` });
  } else if (done.length) {
    top.push({ id: 'reto', title: `${done.length} retos conseguidos`, note: new Intl.ListFormat('es').format(done.slice(-3).map((c) => c.name)) + (done.length > 3 ? ' y más.' : '.') });
  }

  for (const kind of sports) {
    const km = kmBy(kind);
    if (km < KM_GOALS[kind].year / 4) continue;
    const target = goal?.kind === kind ? goal.year : 0;
    const trip = TRIPS.findLast(([far]) => far <= km);
    const note = target && km >= target ? `La meta del año eran ${n0(target)}.` : trip ? `Más que de Madrid a ${trip[1]} en línea recta.` : `Repartidos en ${n0(ws.filter((w) => w.kind === kind).length)} salidas.`;
    (target && km >= target ? top : more).push({ id: `km-${kind}`, title: `${n0(Math.floor(km))} km ${DOING[kind]}`, note });
  }

  let run = 0;
  let best = 0;
  for (const w of m.weeks) if (yearOf(w.start) === year) best = Math.max(best, run = w.streakOk ? run + 1 : 0);
  if (best >= 4) {
    more.push({ id: 'racha', title: `${best} semanas seguidas entrenando`, note: settings.streakDays === 1 ? 'Sin fallar ni una.' : `Con ${settings.streakDays} días o más cada una.` });
  }

  const tons = total(ws.flatMap((w) => w.exercises.flatMap((e) => e.sets.map((s) => (s.type === 'warmup' ? 0 : (s.kg ?? 0) * (s.reps ?? 0)))))) / 1000;
  const strength = ws.filter((w) => w.kind === 'strength').length;
  if (tons >= 10) more.push({ id: 'toneladas', title: `${n0(Math.floor(tons))} toneladas levantadas`, note: `En ${n0(strength)} sesiones de fuerza.` });

  const up = total(ws.map((w) => w.elevation ?? 0));
  if (up >= 1000) {
    more.push({ id: 'desnivel', title: `${n0(Math.floor(up))} metros de subida`, note: up >= EVEREST ? `${n1(Math.floor((up / EVEREST) * 10) / 10)} veces la altura del Everest.` : `El ${n0(Math.floor((up / EVEREST) * 100))} % de la altura del Everest.` });
  }

  const prs = entries.filter((e) => e.prs.length);
  const records = total(prs.map((e) => e.prs.length));
  if (records >= 3) more.push({ id: 'records', title: `${n0(records)} récords de fuerza`, note: `El último, el ${dayOf(prs.at(-1)!.workout.date)}: ${prs.at(-1)!.prs[0]}.` });

  const far = ws.filter((w) => w.kind === 'run' && w.km).sort((a, b) => b.km! - a.km!)[0];
  if (far && far.km! >= 5) more.push({ id: 'tirada', title: `${n1(floorKm(far.km!))} km de una tirada`, note: `Mi carrera más larga, el ${dayOf(far.date)}.` });

  const dates = [...new Set(ws.map((w) => w.date))];
  if (dates.length >= 20) {
    const counts = WEEKDAYS.map((_, i) => dates.filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === i).length);
    const i = counts.indexOf(Math.max(...counts));
    more.push({ id: 'dia', title: `Mi día son los ${WEEKDAYS[i]}`, note: `${n0(counts[i]!)} de ${n0(dates.length)} días entrenados.` });
  }
  return [...top, ...more];
}
