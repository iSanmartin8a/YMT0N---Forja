import { parseCsv, parseDate, parseNumber } from './csv.ts';
import { localDate } from './dates.ts';
import { guessMuscles, plain } from './muscles.ts';
import type { Exercise, Workout } from './types.ts';

const LB = 0.45359237;
const MILE = 1609.344;

/** Exportación de Hevy: una fila por serie. Las horas vienen en hora local. */
export function importHevyCsv(text: string, tz?: string): Workout[] {
  const [head, ...rows] = parseCsv(text);
  const cols = (head ?? []).map((h) => plain(h));
  const col = (name: string) => cols.indexOf(name);
  if (col('start_time') < 0 || col('exercise_title') < 0) {
    throw new Error('Este archivo no parece la exportación de Hevy: faltan las columnas start_time y exercise_title.');
  }
  const groups = Map.groupBy(rows, (r) => `${r[col('start_time')]}|${r[col('title')]}`);
  const out: Workout[] = [];
  let badDate = '';

  for (const group of groups.values()) {
    const get = (r: string[], name: string) => (col(name) < 0 ? undefined : r[col(name)]);
    const first = group[0]!;
    const start = parseDate(get(first, 'start_time'), tz);
    if (!start) { badDate ||= get(first, 'start_time') ?? ''; continue; }
    const end = parseDate(get(first, 'end_time'), tz);

    const exercises = new Map<string, Exercise>();
    for (const r of group) {
      const title = get(r, 'exercise_title')?.trim();
      if (!title) continue;
      const key = plain(title);
      const ex = exercises.get(key) ?? { key, title, ...guessMuscles(title), sets: [] };
      const lbs = parseNumber(get(r, 'weight_lbs'));
      const km = parseNumber(get(r, 'distance_km'));
      const miles = parseNumber(get(r, 'distance_miles'));
      ex.sets.push({
        type: plain(get(r, 'set_type') ?? '') || 'normal',
        kg: lbs !== null ? lbs * LB : parseNumber(get(r, 'weight_kg')),
        reps: parseNumber(get(r, 'reps')),
        seconds: parseNumber(get(r, 'duration_seconds')),
        meters: km !== null ? km * 1000 : miles !== null ? miles * MILE : null,
        rpe: parseNumber(get(r, 'rpe')),
      });
      exercises.set(key, ex);
    }
    out.push({
      id: `hevy:csv:${start.toISOString()}`, source: 'hevy', origin: 'file', kind: 'strength',
      name: get(first, 'title')?.trim() || 'Entreno', start: start.toISOString(), date: localDate(start, tz),
      minutes: end ? Math.max(0, (end.getTime() - start.getTime()) / 60000) : 0,
      exercises: [...exercises.values()], km: null, elevation: null, avgHr: null, url: null,
    });
  }
  if (!out.length) {
    throw new Error(badDate ? `No entiendo el formato de fecha «${badDate}».` : 'El archivo no tiene ningún entreno.');
  }
  return out;
}
