import { plain } from './muscles.ts';
import type { Workout } from './types.ts';

const ms = (w: Workout) => Date.parse(w.start);

/**
 * Une las cuatro procedencias posibles sin contar nada dos veces:
 * - el mismo entreno por API y por archivo: se queda el de la API;
 * - un entreno de Hevy que también se publicó en Strava: se queda el de Hevy,
 *   que trae series y pesos, y hereda el pulso de Strava.
 */
export function mergeWorkouts(all: Workout[]): Workout[] {
  const byId = new Map<string, Workout>();
  for (const w of all) {
    // El CSV de Hevy no trae identificador: se compara por minuto de inicio.
    const key = w.source === 'hevy' ? `hevy@${Math.floor(ms(w) / 60000)}` : w.id;
    const prev = byId.get(key);
    if (!prev || (prev.origin === 'file' && w.origin === 'api')) byId.set(key, w);
  }

  const list = [...byId.values()];
  const hevy = list.filter((w) => w.source === 'hevy');
  const out: Workout[] = [];
  const hr = new Map<string, number>();

  for (const w of list) {
    if (w.source === 'strava' && (w.kind === 'strength' || w.kind === 'other')) {
      const twin = hevy.find((h) => h.date === w.date && sameSession(h, w));
      if (twin) {
        if (w.avgHr) hr.set(twin.id, w.avgHr);
        continue;
      }
    }
    out.push(w);
  }
  return out
    .map((w) => (hr.has(w.id) ? { ...w, avgHr: hr.get(w.id)! } : w))
    .sort((a, b) => ms(a) - ms(b));
}

function sameSession(h: Workout, s: Workout): boolean {
  const pad = 15 * 60000;
  const overlap = ms(h) < ms(s) + s.minutes * 60000 + pad && ms(s) < ms(h) + h.minutes * 60000 + pad;
  // Strava oculta la hora de inicio como 00:00:01 en algunas actividades.
  return overlap || (s.kind === 'strength' && plain(h.name) === plain(s.name));
}
