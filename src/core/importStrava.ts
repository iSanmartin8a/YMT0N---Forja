import { parseCsv, parseDate, parseNumber } from './csv.ts';
import { localDate } from './dates.ts';
import { plain } from './muscles.ts';
import type { Kind, Workout } from './types.ts';

export function kindFromSport(sport: string): Kind {
  const s = plain(sport);
  if (/weight|strength|crossfit|pesas|fuerza/.test(s)) return 'strength';
  if (/run|carrera|correr/.test(s)) return 'run';
  if (/ride|bike|cycl|bici|ciclis/.test(s)) return 'ride';
  if (/swim|nata/.test(s)) return 'swim';
  if (/walk|hike|camina|sender|excursi/.test(s)) return 'walk';
  return 'other';
}

// Strava traduce las cabeceras al idioma de la cuenta, pero mantiene el orden.
// Primero se buscan por nombre en inglés y, si no están, se usa la posición.
const COLS = {
  id: ['activity id', 0], date: ['activity date', 1], name: ['activity name', 2], type: ['activity type', 3],
  elapsed: ['elapsed time', 5], moving: ['moving time', 16], distance: ['distance', 17],
  elevation: ['elevation gain', 20], avgHr: ['average heart rate', 31],
} as const;

/** `activities.csv` de la exportación de Strava. Las fechas vienen en UTC. */
export function importStravaCsv(text: string, tz?: string): Workout[] {
  const [head, ...rows] = parseCsv(text);
  const cols = (head ?? []).map((h) => plain(h));
  const english = cols.includes('activity id');
  if (!english && (cols.length < 18 || !/^\d+$/.test(rows[0]?.[0]?.trim() ?? ''))) {
    throw new Error('Este archivo no parece el activities.csv de Strava.');
  }
  // «Distance» sale dos veces: la primera en km y la última en metros.
  const at = (k: keyof typeof COLS) => (english ? cols.lastIndexOf(COLS[k][0]) : COLS[k][1]);
  const metres = !english || cols.indexOf('distance') !== cols.lastIndexOf('distance');

  const out: Workout[] = [];
  let badDate = '';
  for (const r of rows) {
    const get = (k: keyof typeof COLS) => (at(k) < 0 ? undefined : r[at(k)]);
    const id = get('id')?.trim();
    if (!id) continue;
    const start = parseDate(get('date'), 'UTC');
    if (!start) { badDate ||= get('date') ?? ''; continue; }
    const dist = parseNumber(get('distance'));
    const km = dist === null ? null : metres ? dist / 1000 : dist;
    out.push({
      id: `strava:${id}`, source: 'strava', origin: 'file', kind: kindFromSport(get('type') ?? ''),
      name: get('name')?.trim() || 'Actividad', start: start.toISOString(), date: localDate(start, tz),
      minutes: (parseNumber(get('moving')) ?? parseNumber(get('elapsed')) ?? 0) / 60,
      exercises: [], km: km || null, elevation: parseNumber(get('elevation')),
      avgHr: parseNumber(get('avgHr')), url: `https://www.strava.com/activities/${id}`,
    });
  }
  if (!out.length) {
    throw new Error(badDate ? `No entiendo el formato de fecha «${badDate}».` : 'El archivo no tiene ninguna actividad.');
  }
  return out;
}
