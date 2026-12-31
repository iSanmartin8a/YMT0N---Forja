import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildCard, cardSeason } from './card.ts';
import { demoWorkouts } from './demo.ts';
import { defaultSettings } from './goals.ts';
import { buildModel } from './model.ts';
import type { Settings, Workout } from './types.ts';

const TODAY = '2026-12-31';
const run = (date: string, km: number, extra: Partial<Workout> = {}): Workout => ({
  id: `${date}:${km}`, source: 'strava', origin: 'api', kind: 'run', name: 'Carrera', start: `${date}T10:00:00Z`, date,
  minutes: km * 6, exercises: [], km, elevation: null, avgHr: null, url: null, ...extra,
});
const months = (km: (m: number) => number) => Array.from({ length: 12 }, (_, i) => run(`2026-${String(i + 1).padStart(2, '0')}-15`, km(i + 1)));
const card = (ws: Workout[], change: Partial<Settings> = {}, today = TODAY) => {
  const settings = { ...defaultSettings(), ...change };
  return buildCard(buildModel(ws, settings, today), settings);
};

test('el cromo se puede sacar los últimos quince días del año', () => {
  const open = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`).filter(cardSeason);
  assert.equal(open.length, 15);
  assert.equal(open[0], '2026-12-17');
  assert.equal(cardSeason('2027-01-01'), false);
});

test('100 km todos los meses sale primero, aunque no haya meta puesta', () => {
  const c = card(months((m) => (m === 3 ? 100 : 118)));
  assert.equal(c.feats[0]!.title, '100 km corriendo todos los meses');
  assert.match(c.feats[0]!.note, /marzo, con 100 km/);
  assert.equal(c.feats[0]!.months!.length, 12);
});

test('la meta propia manda si se cumple, y no se redondea hacia arriba', () => {
  const goals = (month: number) => [{ ...defaultSettings().goals[0]!, targets: { ...defaultSettings().goals[0]!.targets, km: { kind: 'run' as const, week: 0, month, year: 0 } } }];
  assert.equal(card(months(() => 112), { goals: goals(110) }).feats[0]!.title, '110 km corriendo todos los meses');
  const short = card(months((m) => (m === 12 ? 99.9 : 120)), { goals: goals(100) }).feats;
  assert.equal(short[0]!.title, '75 km corriendo todos los meses');
  const most = short.find((f) => f.id === 'mayoria-run')!;
  assert.equal(most.title, '11 meses con 100 km corriendo');
  assert.equal(most.months!.filter((x) => x.met).length, 11);
});

test('solo cuenta el año en curso', () => {
  const c = card([run('2025-12-30', 500), ...months(() => 20)]);
  assert.deepEqual(c.stats.map((s) => s.value), ['12', '240', '24']);
  assert.ok(!c.feats.some((f) => f.id.startsWith('meses')));
});

test('sin apenas datos no falla y los ejemplos dan para elegir', () => {
  assert.deepEqual(card([]).feats, []);
  assert.deepEqual(card([run('2026-12-20', 0.5)]).stats[0], { value: '1', label: 'día entrenado' });
  const demo = card(demoWorkouts(TODAY));
  assert.ok(demo.feats.length >= 5);
  assert.equal(new Set(demo.feats.map((f) => f.id)).size, demo.feats.length);
});
