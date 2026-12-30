import assert from 'node:assert/strict';
import { test } from 'node:test';
import { challengeFrom } from './challenges.ts';
import { parseCsv, parseDate, parseNumber } from './csv.ts';
import { addDays, weekStart, localDate } from './dates.ts';
import { mergeWorkouts } from './dedupe.ts';
import { demoWorkouts } from './demo.ts';
import { KM_XP, validKmGoal, weeklyKm } from './distance.ts';
import { changeGoal, defaultSettings, goalAt, GOAL_IDS, GOALS } from './goals.ts';
import { importHevyCsv } from './importHevy.ts';
import { importStravaCsv, kindFromSport } from './importStrava.ts';
import { levelFrom, MAX_LEVEL, RANKS, rankOf, xpForLevel } from './levels.ts';
import { DEFAULT_LOOK, lookFrom } from './look.ts';
import { buildModel, e1rm, workoutXp } from './model.ts';
import { guessMuscles } from './muscles.ts';
import type { Workout } from './types.ts';

const TODAY = '2026-12-18'; // viernes
const w = (date: string, over: Partial<Workout> = {}): Workout => ({
  id: `t:${date}:${over.kind ?? 'strength'}:${over.source ?? 'hevy'}`, source: 'hevy', origin: 'api', kind: 'strength', name: 'Entreno',
  start: `${date}T10:00:00.000Z`, date, minutes: 60, exercises: [], km: null, elevation: null, avgHr: null, url: null, ...over,
});
const lift = (kg: number, reps = 5, sets = 3) => ({
  key: 'press', title: 'Press', primary: 'pecho' as const, secondary: ['triceps' as const],
  sets: Array.from({ length: sets }, () => ({ type: 'normal', kg, reps, seconds: null, meters: null, rpe: null })),
});
const settings = defaultSettings();

test('la semana empieza en lunes, también al cruzar de año', () => {
  assert.equal(weekStart('2026-12-18'), '2026-12-14');
  assert.equal(weekStart('2026-12-20'), '2026-12-14');
  assert.equal(weekStart('2027-01-01'), '2026-12-28');
});

test('días entrenados del año: cuenta días, no entrenos', () => {
  const m = buildModel([w('2026-01-03'), w('2026-01-03', { kind: 'run', source: 'strava' }), w('2026-01-10')], settings, '2026-01-20');
  assert.equal(m.years[0]!.trained, 2);
  assert.equal(m.years[0]!.elapsed, 20);
});

test('la media semanal no cuenta los meses anteriores al primer registro', () => {
  const ws = Array.from({ length: 10 }, (_, i) => [w(addDays('2026-10-12', i * 7)), w(addDays('2026-10-15', i * 7))]).flat();
  assert.equal(buildModel(ws, settings, '2026-12-20').years[0]!.perWeek, 2);
});

test('solo compara con el año pasado si está registrado desde enero', () => {
  const compare = (first: string) => buildModel([w(first), w('2025-12-30'), w('2026-03-01')], settings, '2026-04-01').years[0]!.lastYearSameDate;
  assert.equal(compare('2025-01-08'), 1);
  assert.equal(compare('2025-10-08'), null);
});

test('la racha no se rompe por la semana en curso y sí por una semana vacía', () => {
  const weekDays = (monday: string) => [w(monday), w(addDays(monday, 2))];
  const three = ['2026-11-23', '2026-11-30', '2026-12-07'].flatMap(weekDays);
  assert.deepEqual(buildModel(three, settings, TODAY).streak, { current: 3, best: 3, weekDone: false, daysLeft: 2 });
  assert.equal(buildModel([...three, ...weekDays('2026-12-14')], settings, TODAY).streak.current, 4);
  const broken = ['2026-11-16', '2026-11-23', '2026-12-07'].flatMap(weekDays);
  assert.deepEqual(buildModel(broken, settings, TODAY).streak, { current: 1, best: 2, weekDone: false, daysLeft: 2 });
});

test('cambiar de objetivo no altera la experiencia ya ganada', () => {
  const past = [w('2026-03-02', { exercises: [lift(80)] }), w('2026-03-04', { exercises: [lift(80)] })];
  const before = buildModel(past, settings, '2026-06-01').entries.map((e) => e.xp);
  const goals = changeGoal(settings.goals, '2026-06-01', 'musculo', GOALS.musculo.targets);
  assert.equal(goalAt(goals, '2026-05-31').goal, 'hibrido');
  assert.equal(goalAt(goals, '2026-06-01').goal, 'musculo');
  assert.deepEqual(buildModel(past, { ...settings, goals }, '2026-06-01').entries.map((e) => e.xp), before);
  assert.equal(changeGoal(goals, '2026-06-01', 'fuerza', GOALS.fuerza.targets).length, 2);

  // También el primer día, recién importado un historial largo: semanas pasadas intactas.
  const history = demoWorkouts(TODAY);
  const total = (g: typeof goals) => {
    const m = buildModel(history, { ...settings, goals: g }, TODAY);
    return m.entries.filter((e) => e.workout.date < '2026-12-14').reduce((a, e) => a + e.xp, 0)
      + m.weeks.slice(0, -1).flatMap((x) => x.missions).filter((x) => x.met).length;
  };
  for (const id of GOAL_IDS) assert.equal(total(changeGoal(settings.goals, TODAY, id, GOALS[id].targets)), total(settings.goals), id);
});

test('1RM estimado, récords y niveles', () => {
  const set = lift(100, 10, 1).sets[0]!;
  assert.equal(Math.round(e1rm(set)!), 133);
  assert.equal(e1rm({ ...set, reps: 20 }), null);
  assert.equal(e1rm({ ...set, type: 'warmup' }), null);
  const days = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'];
  const m = buildModel(days.map((d, i) => w(d, { exercises: [lift(80 + i * 5)] })), settings, TODAY);
  assert.deepEqual(m.entries.map((e) => e.prs.length), [0, 0, 0, 1]);
  assert.deepEqual(levelFrom(99), { level: 1, levelXp: 99, levelNeed: 100 });
  assert.deepEqual(levelFrom(100), { level: 2, levelXp: 0, levelNeed: 125 });
});

test('el nivel 100 es el tope y queda fuera del alcance de un año muy bueno', () => {
  const all = Array.from({ length: MAX_LEVEL - 1 }, (_, i) => xpForLevel(i + 1)).reduce((a, b) => a + b);
  assert.equal(levelFrom(all - 1).level, MAX_LEVEL - 1);
  assert.deepEqual(levelFrom(all + 500), { level: MAX_LEVEL, levelXp: 500, levelNeed: 0 });
  assert.equal(RANKS.length, rankOf(MAX_LEVEL) + 1);
  RANKS.forEach((r, i) => assert.equal(rankOf(r.level), i));
  // Cinco sesiones de 20 series y cuatro horas de carrera, cada semana del año.
  const year = Array.from({ length: 51 }, (_, i) => addDays('2026-01-05', i * 7)).flatMap((m) => [
    ...[0, 1, 2, 4, 5].map((d) => w(addDays(m, d), { exercises: [lift(80, 5, 20)] })),
    ...[1, 3, 6].map((d) => w(addDays(m, d), { id: `r${addDays(m, d)}`, kind: 'run', source: 'strava', minutes: 80 })),
  ]);
  const { level } = buildModel(year, settings, '2026-12-31');
  assert.ok(level > 60 && level < 85, `nivel ${level}`);
});

test('cada 1 de enero se vuelve al nivel 1 sin perder el año anterior ni la racha', () => {
  const days = Array.from({ length: 52 }, (_, i) => addDays('2025-12-29', i * 7)).flatMap((m) => [m, addDays(m, 2)]);
  const all = [...days, '2026-12-28', '2026-12-30'].map((d) => w(d, { exercises: [lift(80)] }));
  const old = buildModel(all, settings, '2026-12-31');
  const fresh = buildModel(all, settings, '2027-01-01');
  assert.ok(old.level > 10);
  assert.deepEqual([fresh.level, fresh.xp, fresh.rank], [1, 0, 0]);
  assert.deepEqual(fresh.seasons.map((s) => s.year), [2027, 2026, 2025]);
  assert.equal(fresh.seasons[1]!.xp, old.xp);
  assert.equal(fresh.streak.current, old.streak.current);
  // Un año después, la comparación usa el nivel que había ese mismo día.
  const june = buildModel(all.filter((x) => x.date <= '2026-06-15'), settings, '2026-06-15');
  assert.equal(buildModel(all, settings, '2027-06-15').lastSeasonLevel, june.level);
});

test('el próximo reto es el primero sin conseguir y se marca solo con un entreno que encaje', () => {
  const race = (id: string, date: string, km: number | null = 21.1) => challengeFrom({ name: ` ${id} `, date, kind: 'run', km }, id)!;
  const list = [race('mayo', '2027-05-09'), race('hoy', TODAY), race('marzo', '2027-03-14'), race('pasado', '2026-12-13')];
  const run = (date: string, km: number) => w(date, { kind: 'run', source: 'strava', km });
  const before = buildModel([run('2026-12-13', 7.3)], settings, TODAY, list);
  assert.deepEqual(before.challenges.map((c) => [c.name, c.daysLeft, !!c.done]), [['pasado', -5, false], ['hoy', 0, false], ['marzo', 86, false], ['mayo', 142, false]]);
  assert.equal(before.next!.id, 'hoy');
  const after = buildModel([run(TODAY, 20.9)], settings, TODAY, list);
  assert.equal(after.challenges[1]!.done?.km, 20.9);
  assert.equal(after.next!.id, 'marzo');
  assert.equal(buildModel([], settings, '2027-06-01', list).next, null);
});

test('rechaza retos a medias', () => {
  const ok = { name: 'Media', date: '2027-03-14', kind: 'run', km: 21.1 };
  assert.deepEqual(challengeFrom(ok, 'x'), { id: 'x', ...ok });
  assert.equal(challengeFrom({ ...ok, kind: 'strength' }, 'x')!.km, null);
  for (const bad of [{ name: '  ' }, { date: '2027-02-30' }, { date: 'mañana' }, { kind: 'toString' }, { km: 0 }, { km: '21' }, { km: NaN }]) {
    assert.equal(challengeFrom({ ...ok, ...bad }, 'x'), null, JSON.stringify(bad));
  }
});

test('un aspecto incompleto o inventado se completa con el de serie', () => {
  assert.deepEqual(lookFrom(undefined), DEFAULT_LOOK);
  assert.deepEqual(lookFrom({ hair: 'largo', skin: 'toString', beard: 'sí' }), { ...DEFAULT_LOOK, hair: 'largo' });
});

test('las series de más rinden la mitad', () => {
  const xp = (n: number) => workoutXp(w(TODAY, { exercises: [lift(50, 10, n)] }), settings.goals[0]!, 0);
  assert.equal(xp(25), 150);
  assert.equal(xp(35), 180);
});

test('un entreno de Hevy publicado en Strava cuenta una vez y hereda el pulso', () => {
  const h = w('2026-12-14', { exercises: [lift(80)] });
  const s = w('2026-12-14', { id: 'strava:1', source: 'strava', start: '2026-12-14T10:05:00Z', minutes: 55, avgHr: 121 });
  const run = w('2026-12-14', { id: 'strava:2', source: 'strava', kind: 'run', start: '2026-12-14T10:30:00Z' });
  const merged = mergeWorkouts([s, h, run]);
  assert.equal(merged.length, 2);
  assert.equal(merged.find((x) => x.source === 'hevy')!.avgHr, 121);
});

test('el mismo entreno por API y por CSV se queda con el de la API', () => {
  const api = w('2026-12-14', { id: 'hevy:abc', start: '2026-12-14T10:00:42Z' });
  const csv = w('2026-12-14', { id: 'hevy:csv:x', origin: 'file', start: '2026-12-14T10:00:00.000Z' });
  assert.deepEqual(mergeWorkouts([csv, api]).map((x) => x.id), ['hevy:abc']);
});

test('CSV: comillas, saltos de línea, separador y números', () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"x, ""y""\nz",2\r\n'), [['a', 'b'], ['x, "y"\nz', '2']]);
  assert.deepEqual(parseCsv('a;b\n1,5;2'), [['a', 'b'], ['1,5', '2']]);
  assert.deepEqual(['1,5', '1.5', '1,234.5', '1.234,5', '', 'x'].map(parseNumber), [1.5, 1.5, 1234.5, 1234.5, null, null]);
});

test('fechas en los formatos de exportación', () => {
  const iso = (s: string, tz = 'UTC') => parseDate(s, tz)?.toISOString();
  assert.equal(iso('28 Mar 2025, 17:29'), '2025-03-28T17:29:00.000Z');
  assert.equal(iso('3 ene 2025, 07:05'), '2025-01-03T07:05:00.000Z');
  assert.equal(iso('Mar 28, 2025, 5:29:11 PM'), '2025-03-28T17:29:11.000Z');
  assert.equal(iso('Dec 1, 2025, 12:05:00\u202fAM'), '2025-12-01T00:05:00.000Z');
  assert.equal(iso('2025-03-28 17:29:00'), '2025-03-28T17:29:00.000Z');
  assert.equal(parseDate('ayer', 'UTC'), null);
});

test('las horas son las de quien entrena, no las del servidor', () => {
  const at = (s: string, tz: string) => parseDate(s, tz)!.toISOString();
  assert.equal(at('28 Mar 2026, 23:30', 'Europe/Madrid'), '2026-03-28T22:30:00.000Z');
  assert.equal(at('29 Mar 2026, 03:30', 'Europe/Madrid'), '2026-03-29T01:30:00.000Z'); // noche del cambio de hora
  assert.equal(at('25 Oct 2026, 04:00', 'Europe/Madrid'), '2026-10-25T03:00:00.000Z');
  assert.equal(at('28 Mar 2026, 23:30', 'America/Mexico_City'), '2026-03-29T05:30:00.000Z');
  const late = new Date('2026-07-01T22:30:00Z');
  assert.deepEqual(['Europe/Madrid', 'UTC', 'America/Mexico_City'].map((tz) => localDate(late, tz)), ['2026-07-02', '2026-07-01', '2026-07-01']);
  assert.equal(localDate(late), localDate(late, Intl.DateTimeFormat().resolvedOptions().timeZone));
});

test('importa el CSV de Hevy', () => {
  const csv = `"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"
"Torso","28 Mar 2025, 17:29","28 Mar 2025, 18:34","","Bench Press (Barbell)",,"",0,"warmup",40,10,,,
"Torso","28 Mar 2025, 17:29","28 Mar 2025, 18:34","","Bench Press (Barbell)",,"",1,"normal",82.5,6,,,8.5
"Torso","28 Mar 2025, 17:29","28 Mar 2025, 18:34","","Treadmill",,"",0,"normal",,,2.1,900,`;
  const [x, ...rest] = importHevyCsv(csv);
  assert.equal(rest.length, 0);
  assert.equal(x!.date, '2025-03-28');
  assert.equal(x!.minutes, 65);
  assert.deepEqual(x!.exercises.map((e) => [e.primary, e.sets.length]), [['pecho', 2], ['cardio', 1]]);
  assert.equal(x!.exercises[0]!.sets[1]!.kg, 82.5);
  assert.throws(() => importHevyCsv('a,b\n1,2'), /no parece la exportación de Hevy/);
});

test('importa activities.csv de Strava, en inglés y con cabeceras traducidas', () => {
  const en = 'Activity ID,Activity Date,Activity Name,Activity Type,Activity Description,Elapsed Time,Distance,Max Heart Rate,Relative Effort,Commute,Activity Private Note,Activity Gear,Filename,Athlete Weight,Bike Weight,Elapsed Time,Moving Time,Distance,Max Speed,Average Speed,Elevation Gain,Elevation Loss,Elevation Low,Elevation High,Max Grade,Average Grade,Average Positive Grade,Average Negative Grade,Max Cadence,Average Cadence,Max Heart Rate,Average Heart Rate';
  const row = '123,"Mar 28, 2025, 5:29:11 PM",Rodaje,Run,,1900,5.02,170,40,false,,,a.fit,70,,1900,1800,5020.5,4,2.8,35,34,1,9,5,0,,,90,82,170,148.5';
  const es = en.split(',').map((_, i) => `Columna ${i}`).join(',');
  for (const [head, body] of [[en, row], [es, row.replace('Run', 'Carrera')]]) {
    const [a] = importStravaCsv(`${head}\n${body}`);
    assert.deepEqual([a!.id, a!.kind, a!.minutes, a!.km, a!.elevation, a!.avgHr], ['strava:123', 'run', 30, 5.0205, 35, 148.5]);
  }
  assert.throws(() => importStravaCsv('a,b\n1,2'), /no parece el activities.csv/);
});

test('deduce músculo y deporte en inglés y español', () => {
  const p = (t: string) => guessMuscles(t).primary;
  assert.deepEqual(
    ['Lat Pulldown (Cable)', 'Curl femoral tumbado', 'Press de banca (Barra)', 'Elevación lateral', 'Bulgarian Split Squat', 'Seated Cable Row', 'Triceps Pushdown', 'Leg Press', 'Peso muerto rumano', 'Cosa rara'].map(p),
    ['espalda', 'femoral', 'pecho', 'hombros', 'cuadriceps', 'espalda', 'triceps', 'cuadriceps', 'femoral', null],
  );
  assert.deepEqual(['TrailRun', 'VirtualRide', 'WeightTraining', 'Senderismo', 'Padel'].map(kindFromSport), ['run', 'ride', 'strength', 'walk', 'other']);
});

test('sin datos no inventa nota ni consejos', () => {
  const m = buildModel([], settings, TODAY);
  assert.equal(m.score, null);
  assert.equal(m.level, 1);
  assert.deepEqual(m.insights, []);
  assert.ok(m.attributes.every((a) => a.value === null));
});

test('detecta falta de cardio, falta de pierna y subidas bruscas', () => {
  const base = Array.from({ length: 10 }, (_, i) => addDays('2026-10-05', i * 7)).flatMap((m) =>
    [0, 2, 4].map((d) => w(addDays(m, d), { exercises: [lift(80, 5, 6)] })));
  const ids = (ws: Workout[]) => buildModel(ws, settings, TODAY).insights.map((i) => i.id);
  assert.ok(ids(base).includes('cardio'));
  assert.ok(ids(base).includes('pierna'));
  assert.ok(!ids(base).includes('pico'));
  const spike = ['2026-12-13', '2026-12-15', '2026-12-17'].map((d) => w(d, { kind: 'run', source: 'strava', minutes: 150 }));
  assert.ok(ids([...base, ...spike]).includes('pico'));
});

test('la historia de ejemplo produce un modelo coherente', () => {
  const m = buildModel(demoWorkouts(TODAY), settings, TODAY);
  assert.ok(m.level > 10 && m.level < 50, `nivel ${m.level}`);
  assert.ok(m.score! > 0 && m.score! <= 100);
  assert.ok(m.attributes.every((a) => a.value !== null && a.value >= 0 && a.value <= 100));
  assert.ok(m.lifts.length > 0 && m.weeks.length > 55);
});

test('metas de kilómetros: un solo deporte, por semana, mes y año', () => {
  const run = (date: string, km: number, over: Partial<Workout> = {}) => w(date, { kind: 'run', source: 'strava', km, ...over });
  const km = { kind: 'run', week: 25, month: 100, year: 1000 } as const;
  const goals = changeGoal(settings.goals, '2026-12-18', 'hibrido', { ...GOALS.hibrido.targets, km });
  const ws = [run('2026-03-02', 900), run('2026-11-10', 120), run('2026-12-02', 18), run('2026-12-15', 20.1), run('2026-12-16', 50, { kind: 'walk' })];
  const before = buildModel(ws, settings, '2026-12-19');
  const after = buildModel(ws, { ...settings, goals }, '2026-12-19');
  assert.deepEqual(before.distance, []);
  assert.deepEqual(after.distance.map((x) => [x.label, x.done, x.target, x.met]), [['Carrera en diciembre', 38.1, 100, false], ['Carrera en 2026', 1058.1, 1000, true]]);
  assert.equal(after.distance[0]!.note, 'Faltan 61,9 km y quedan 13 días.');
  assert.deepEqual(after.week.missions.find((x) => x.id === 'cardio'), { id: 'cardio', label: 'Carrera esta semana', done: 20.1, target: 25, unit: 'km', met: false });
  assert.deepEqual(after.kmMonths.map((x) => x.km), [0, 0, 900, 0, 0, 0, 0, 0, 0, 0, 120, 38.1]);
  // El año conseguido suma; noviembre no, porque entonces no había meta.
  assert.equal(after.xp - before.xp, KM_XP.year);
  const advice = after.insights.find((i) => i.id === 'km-mes')!;
  assert.equal(advice.title, 'Te faltan 62 km para tu meta de diciembre');
  assert.match(advice.detail, /en 13 días, unos 33 por semana/);

  // Un mes a punto no se da por hecho, y al llegar suma su experiencia.
  const month = (n: number) => buildModel([run('2026-12-18', n)], { ...settings, goals }, '2026-12-31');
  assert.deepEqual([month(99.98).distance[0]!.done, month(99.98).distance[0]!.met, month(100).distance[0]!.met], [99.9, false, true]);
  assert.equal(month(100).xp - month(99.98).xp, KM_XP.month);

  assert.equal(validKmGoal(km), true);
  assert.equal(Math.round(weeklyKm({ ...km, week: 0 })), 23);
  for (const bad of [null, { ...km, kind: 'strength' }, { ...km, week: -1 }, { ...km, year: '1000' }, { ...km, week: 0, month: 0, year: 0 }]) assert.equal(validKmGoal(bad), false);
});
