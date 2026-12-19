import { dayNum } from './dates.ts';
import { monthOf, timeLeft, weeklyKm, type KmPeriod } from './distance.ts';
import { n0, n1 } from './format.ts';
import { GROUP_LABEL } from './muscles.ts';
import { balance, loadRatio, type Entry, type Lift, type Sets, type Week } from './model.ts';
import { GROUPS, KIND, type GoalPeriod, type KmGoal, type Workout } from './types.ts';

export type Tone = 'alerta' | 'mejora' | 'logro';
export type Insight = { id: string; tone: Tone; title: string; detail: string; priority: number };

type Ctx = {
  today: string; goal: GoalPeriod; workouts: Workout[]; entries: Entry[]; weeks: Week[];
  avgSets: Sets; avgCardio: number; avgKm: number; periods: KmPeriod[]; lifts: Lift[]; enoughData: boolean;
};

const list = (xs: string[]) => new Intl.ListFormat('es', { type: 'conjunction' }).format(xs);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Cada regla mira un dato, lo compara con el objetivo vigente y solo habla si hay
// algo que decir. `priority` ordena: lo que más te aleja de tu objetivo va primero.
export function buildInsights(c: Ctx): Insight[] {
  const out: Insight[] = [];
  const add = (tone: Tone, id: string, priority: number, title: string, detail: string) =>
    out.push({ id, tone, priority, title, detail });
  const { targets: t, goal } = c.goal;
  const last = c.workouts.at(-1);
  if (!last || !c.enoughData) return out;

  const idle = dayNum(c.today) - dayNum(last.date);
  if (idle >= 5) {
    add('alerta', 'parado', 90 + Math.min(idle, 9), `Llevas ${idle} días sin entrenar`,
      'Una sesión corta hoy vale más que una perfecta la semana que viene.');
  }

  const ratio = loadRatio(c.workouts, c.today);
  if (ratio !== null && ratio > 1.5) {
    add('alerta', 'pico', 85, 'Has subido la carga de golpe',
      `Tus últimos 7 días suman el ${n0(ratio * 100)} % de tu semana habitual. Mete un día suave o de descanso antes de seguir subiendo.`);
  }

  const trained = new Set(c.workouts.map((w) => dayNum(w.date)));
  let row = 0;
  for (let d = dayNum(last.date); trained.has(d); d--) row++;
  if (idle <= 1 && row >= 7) {
    add('alerta', 'sin-descanso', 80, `${row} días seguidos sin descansar`, 'Programa al menos un día libre esta semana.');
  }

  const past = c.weeks.slice(-5, -1);
  const avgDays = past.length ? past.reduce((a, w) => a + w.days, 0) / past.length : 0;
  if (past.length >= 2 && avgDays < t.days * 0.75) {
    add('mejora', 'constancia', 70, 'Te falta regularidad',
      `Entrenas ${n1(avgDays)} días por semana y tu objetivo es ${t.days}. Fija los días antes de añadir más volumen.`);
  }

  const weight = goal === 'resistencia' ? 78 : goal === 'hibrido' ? 68 : 40;
  if (t.km) kmInsights(c, t.km, weight, add);
  else if (t.cardioMin > 0 && c.avgCardio < t.cardioMin * 0.75) {
    add('mejora', 'cardio', weight, 'Te falta cardio',
      `Haces ${n0(c.avgCardio)} minutos por semana de los ${t.cardioMin} que te has marcado. Te faltan unos ${n0(t.cardioMin - c.avgCardio)}.`);
  }

  const strengthPerWeek = past.length ? past.reduce((a, w) => a + w.strength, 0) / past.length : 0;
  if (past.length >= 2 && t.strength > 0 && strengthPerWeek < t.strength * 0.7) {
    add('mejora', 'fuerza', goal === 'resistencia' ? 50 : 72, 'Te faltan sesiones de fuerza',
      `Haces ${n1(strengthPerWeek)} por semana y tu objetivo es ${t.strength}.`);
  }

  const total = GROUPS.reduce((a, g) => a + c.avgSets[g], 0);
  if (total > 0) {
    const low = GROUPS.filter((g) => c.avgSets[g] < t.sets * 0.6).sort((a, b) => c.avgSets[a] - c.avgSets[b]).slice(0, 3);
    if (low.length) {
      add('mejora', 'grupos', goal === 'musculo' ? 76 : 62,
        `${cap(list(low.map((g) => GROUP_LABEL[g].toLowerCase())))} ${low.length > 1 ? 'se quedan' : 'se queda'} atrás`,
        `${cap(list(low.map((g) => `${n1(c.avgSets[g])} series de ${GROUP_LABEL[g].toLowerCase()}`)))} por semana. Tu objetivo es ${t.sets} por grupo.`);
    }
    const b = balance(c.avgSets);
    if (b.push > b.pull * 1.5 && b.push >= 6) {
      add('mejora', 'empuje', 58, 'Empujas mucho más de lo que tiras',
        `${n0(b.push)} series de pecho, hombro y tríceps frente a ${n0(b.pull)} de espalda y bíceps. Añade un remo o un jalón.`);
    } else if (b.pull > b.push * 1.5 && b.pull >= 6) {
      add('mejora', 'tiron', 52, 'Tiras mucho más de lo que empujas',
        `${n0(b.pull)} series de espalda y bíceps frente a ${n0(b.push)} de pecho, hombro y tríceps.`);
    }
    if (b.lower < b.upper * 0.4 && b.upper >= 8) {
      add('mejora', 'pierna', 60, 'La pierna va por detrás',
        `${n0(b.lower)} series de tren inferior frente a ${n0(b.upper)} de superior por semana.`);
    }
  }

  const flat = c.lifts.filter((l) => l.recentSessions >= 3 && l.previousSessions >= 3 && l.recent! <= l.previous! * 1.002);
  if (flat.length) {
    add('mejora', 'estancado', goal === 'fuerza' ? 77 : 55,
      flat.length === 1 ? `${flat[0]!.title}, sin avanzar` : `${flat.length} ejercicios sin avanzar`,
      `${list(flat.map((l) => l.title))}: ${flat.length === 1 ? 'no supera' : 'no superan'} su 1RM estimado de hace un mes. Prueba a cambiar las repeticiones, subir menos peso cada vez o descansar una semana.`);
  }

  const prs = c.entries.filter((e) => dayNum(c.today) - dayNum(e.workout.date) < 14).flatMap((e) => e.prs);
  if (prs.length) {
    const names = [...new Set(prs)];
    add('logro', 'records', 30, `${prs.length} ${prs.length === 1 ? 'récord' : 'récords'} en dos semanas`,
      `${list(names.slice(0, 3))}${names.length > 3 ? ' y más' : ''}.`);
  }
  if (past.length >= 4 && past.every((w) => w.days >= t.days)) {
    add('logro', 'mes-completo', 35, 'Cuatro semanas cumpliendo', `Has llegado a ${t.days} días todas las semanas del último mes.`);
  }
  if (!t.km && t.cardioMin > 0 && c.avgCardio >= t.cardioMin) {
    add('logro', 'cardio-ok', 20, 'Cardio en su sitio', `${n0(c.avgCardio)} minutos por semana, por encima de tu objetivo.`);
  }
  return out.sort((a, b) => b.priority - a.priority);
}

type Add = (tone: Tone, id: string, priority: number, title: string, detail: string) => void;

/** Ritmo frente a las metas de distancia. Un mes flojo no se arregla de golpe, así que avisa del salto. */
function kmInsights(c: Ctx, goal: KmGoal, weight: number, add: Add): void {
  const sport = KIND[goal.kind].toLowerCase();
  const month = c.periods.find((p) => p.id.length === 7);
  const year = c.periods.find((p) => p.id.length === 4);
  const weekly = weeklyKm(goal);
  let behind = false;

  if (month && !month.met) {
    const { left, gone, elapsed } = timeLeft(month.id, c.today);
    if (elapsed >= 7 && month.done < month.target * gone * 0.85) {
      behind = true;
      const rest = month.target - month.done;
      const pace = (rest / left) * 7;
      const time = left === 1 ? 'y solo queda hoy' : left < 7 ? `en ${left} días` : `en ${left} días, unos ${n0(pace)} por semana`;
      add('mejora', 'km-mes', weight, `Te faltan ${n0(Math.ceil(rest))} km para tu meta de ${monthOf(month.id)}`,
        `Llevas ${n1(month.done)} de ${n1(month.target)} km de ${sport}. Son ${n0(Math.ceil(rest))} ${time}.${
          pace > c.avgKm * 1.3 ? ` Tu media del último mes es de ${n0(c.avgKm)} por semana: si no sale, mejor quedarte corto que forzar.` : ''}`);
    }
  }
  if (year && !year.met) {
    const { gone, elapsed } = timeLeft(year.id, c.today);
    if (elapsed >= 30 && year.done < year.target * gone * 0.9) {
      behind = true;
      add('mejora', 'km-año', weight - 2, `Vas por detrás de tu meta de ${year.id}`,
        `Llevas ${n0(year.done)} km de ${sport} y a estas alturas tocarían ${n0(year.target * gone)} para llegar a ${n0(year.target)}.`);
    }
  }
  if (!behind && c.avgKm < weekly * 0.75) {
    add('mejora', 'cardio', weight, 'Te faltan kilómetros',
      `Haces ${n0(c.avgKm)} km de ${sport} por semana y tu meta pide unos ${n0(weekly)}.`);
  } else if (!behind && c.avgKm >= weekly) {
    add('logro', 'cardio-ok', 20, 'Cardio en su sitio', `${n0(c.avgKm)} km de ${sport} por semana, a la altura de tu meta.`);
  }
  if (month?.met) add('logro', 'km-mes', 32, `Meta de ${monthOf(month.id)} conseguida`, `Llevas ${n1(month.done)} km de ${sport} y te habías marcado ${n1(month.target)}.`);
  if (year?.met) add('logro', 'km-año', 28, `Meta de ${year.id} conseguida`, `Llevas ${n0(year.done)} km de ${sport} y te habías marcado ${n0(year.target)}.`);
}
