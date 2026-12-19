import { addDays, dayNum, weekStart } from './dates.ts';
import { guessMuscles, plain } from './muscles.ts';
import type { Exercise, Kind, Workout } from './types.ts';

/** Historia inventada de catorce meses para enseñar el panel antes de conectar nada. */
export function demoWorkouts(today: string): Workout[] {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out: Workout[] = [];
  const start = weekStart(addDays(today, -425));
  const total = dayNum(today) - dayNum(start);

  const push = (date: string, hour: number, w: Pick<Workout, 'source' | 'kind' | 'name' | 'minutes'> & Partial<Workout>) => {
    if (date > today) return;
    const at = new Date(`${date}T${String(hour).padStart(2, '0')}:15:00`).toISOString();
    out.push({ id: `demo:${date}:${hour}`, origin: 'file', start: at, date, exercises: [], km: null, elevation: null, avgHr: null, url: null, ...w });
  };

  const ex = (title: string, kg: number, reps: number, sets: number, grow: number, day: number): Exercise => {
    const p = day / total;
    // Progreso rápido al principio y cada vez más lento, con altibajos de un día a otro.
    const load = kg * (1 + grow * Math.sqrt(p)) * (0.97 + rnd() * 0.05);
    return {
      key: plain(title), title, ...guessMuscles(title),
      sets: Array.from({ length: sets }, (_, i) => ({
        type: i === 0 && sets > 3 ? 'warmup' : 'normal',
        kg: Math.round(load * (i === 0 && sets > 3 ? 0.6 : 1) * 2) / 2,
        reps: reps - (i > 2 ? 1 : 0), seconds: null, meters: null, rpe: null,
      })),
    };
  };

  for (let d = 0; d <= total; d += 7) {
    const day = (n: number) => addDays(start, d + n);
    const holiday = d > 280 && d < 296; // dos semanas de vacaciones
    const lazy = rnd() < 0.12;
    const go = (p: number) => !holiday && rnd() < (lazy ? p * 0.4 : p);

    if (go(0.93)) push(day(0), 18, { source: 'hevy', kind: 'strength', name: 'Empuje', minutes: 58 + rnd() * 15, exercises: [
      ex('Bench Press (Barbell)', 62, 6, 5, 0.3, d), ex('Shoulder Press (Dumbbell)', 18, 10, 4, 0.35, d),
      ex('Lateral Raise (Dumbbell)', 8, 12, 4, 0.4, d), ex('Triceps Pushdown', 22, 12, 4, 0.4, d),
    ] });
    if (go(0.8)) run(day(1), 7, 30 + rnd() * 12, 'Rodaje suave');
    if (go(0.9)) push(day(2), 18, { source: 'hevy', kind: 'strength', name: 'Tirón', minutes: 55 + rnd() * 15, exercises: [
      ex('Lat Pulldown (Cable)', 50, 10, 5, 0.3, d), ex('Seated Cable Row', 48, 10, 4, 0.3, d),
      ex('Face Pull', 18, 12, 4, 0.3, d), ex('Bicep Curl (Dumbbell)', 11, 10, 4, 0.35, d),
    ] });
    if (go(0.72)) push(day(4), 17, { source: 'hevy', kind: 'strength', name: 'Pierna', minutes: 50 + rnd() * 18, exercises: [
      ex('Squat (Barbell)', 75, 6, 5, 0.38, d), ex('Romanian Deadlift (Barbell)', 65, 8, 3, 0.35, d),
      ex('Leg Extension (Machine)', 40, 12, 3, 0.3, d),
    ] });
    if (go(0.62)) run(day(5), 9, 48 + rnd() * 25, 'Tirada larga');
    else if (go(0.5)) push(day(6), 10, { source: 'strava', kind: 'ride', name: 'Ruta en bici', minutes: 70 + rnd() * 50, km: 24 + rnd() * 18, elevation: 220 + rnd() * 300, avgHr: 128 });
  }

  function run(date: string, hour: number, minutes: number, name: string, kind: Kind = 'run') {
    push(date, hour, { source: 'strava', kind, name, minutes, km: minutes / (5.9 - rnd() * 0.5), elevation: 20 + rnd() * 60, avgHr: Math.round(138 + rnd() * 16) });
  }
  return out;
}
