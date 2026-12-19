// Piezas que comparten el panel y las vistas detalle.
import { useEffect, useRef, useState } from 'react';
import { addDays, dayNum, daysInMonth } from '../core/dates.ts';
import type { DayMark, Entry, KmTarget, Lift, Mission, Model, Week } from '../core/model.ts';
import { GROUP_LABEL } from '../core/muscles.ts';
import type { Group } from '../core/types.ts';
import { draw, H, W, type SceneState } from './scene.ts';
import { Bar, hours, longDate, monthName, n0, n1, plural, shortDate } from './ui.tsx';

export const verdict = (s: number) => (s >= 80 ? 'Vas muy bien' : s >= 65 ? 'Vas bien' : s >= 45 ? 'Vas a medias' : 'Toca reaccionar');

export const xpLeft = (m: Model) => (m.levelNeed ? `Te faltan ${n0(m.levelNeed - m.levelXp)} XP para el nivel ${m.level + 1}.` : 'Nivel máximo: ya no hay más arriba.');
export const XpBar = ({ m }: { m: Model }) =>
  <Bar value={m.levelNeed ? m.levelXp : 1} max={m.levelNeed || 1} tone="xp" label="Experiencia para el siguiente nivel" />;

export function Portrait(scene: SceneState) {
  const { goal, rank, streak, look } = scene;
  const box = useRef<HTMLDivElement>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const [k, setK] = useState(4);
  // Cada píxel del dibujo ocupa un número entero de píxeles de pantalla: si no, se deforman.
  useEffect(() => {
    const o = new ResizeObserver(([e]) => {
      const { width, height } = e!.contentRect;
      setK(Math.max(1, Math.floor(Math.min(width / W, height / H) * devicePixelRatio) / devicePixelRatio));
    });
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  useEffect(() => {
    const c = ref.current!.getContext('2d')!;
    draw(c, scene, 1);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let frame = 1;
    const id = setInterval(() => { if (!document.hidden) draw(c, scene, ++frame); }, 200);
    return () => clearInterval(id);
  }, [goal, rank, streak, look]);
  return (
    <div className="portrait" ref={box}>
      <canvas ref={ref} width={W} height={H} style={{ width: W * k, height: H * k }} role="img"
        aria-label={`Tu personaje junto a una hoguera que crece con la racha: ${plural(streak, 'semana', 'semanas')}`} />
    </div>
  );
}

const kindOf = (d: DayMark | undefined) => (!d ? '' : d.strength && d.cardio ? 'both' : d.strength ? 'strength' : 'cardio');
export const isoDay = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

export const Flag = () => (
  <svg className="flag" viewBox="0 0 7 8" width="7" height="8" shapeRendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="M0 0h1v8H0zM1 0h5v1h1v2H6v1H1z" /></svg>
);

export const Refresh = () => (
  <svg className="refresh" viewBox="0 0 16 16" width="15" height="15" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="2" d="M13.2 9.4A5.4 5.4 0 1 1 11.8 4.2L13.6 6M14 1.8V6.4H9.4" /></svg>
);

/** Con `onPick`, los días de hoy en adelante son botones para apuntar o cambiar un reto. */
export function MonthGrid({ m, year, month, mini, onPick }: { m: Model; year: number; month: number; mini?: boolean; onPick?: (date: string) => void }) {
  const lead = (dayNum(isoDay(year, month, 1)) + 3) % 7;
  return (
    <div className={mini ? 'month mini' : 'month'}>
      {!mini && ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d) => <span key={d} className="dow" aria-hidden="true">{d}</span>)}
      {Array.from({ length: daysInMonth(year, month) }, (_, i) => isoDay(year, month, i + 1)).map((date, i) => {
        const mark = m.days.get(date);
        const races = m.challenges.filter((c) => c.date === date);
        const what = [...races.map((c) => `reto ${c.name}`), ...(mark ? [`${mark.names.join(', ')} (${hours(mark.minutes)})`] : [])];
        const pick = onPick && date >= m.today;
        const tip = what.length ? `${longDate(date)}: ${what.join('; ')}` : pick ? `${longDate(date)}: añadir reto` : undefined;
        const props = {
          'data-tip': tip, 'aria-label': mini && !pick ? undefined : tip ?? longDate(date),
          className: `day ${kindOf(mark)} ${races.length ? 'race' : ''} ${date === m.today ? 'today' : ''} ${date > m.today ? 'future' : ''}`,
          style: i === 0 ? { gridColumnStart: lead + 1 } : undefined,
        };
        const inside = mini ? null : <>{i + 1}{races.length > 0 && <Flag />}</>;
        // En la vista de año no se recorren con el tabulador: serían cientos de paradas.
        return pick
          ? <button key={date} {...props} tabIndex={mini ? -1 : undefined} onClick={() => onPick(date)}>{inside}</button>
          : <span key={date} {...props} tabIndex={mark && onPick && !mini ? 0 : undefined}>{inside}</span>;
      })}
    </div>
  );
}

export const Legend = ({ both }: { both?: boolean }) => (
  <ul className="legend">
    <li><i className="day strength" />Fuerza</li>
    <li><i className="day cardio" />Cardio</li>
    {both && <li><i className="day both" />Los dos</li>}
    {both && <li><i className="day race" />Reto</li>}
  </ul>
);

const niceStep = (max: number, ticks: number) => [30, 60, 120, 180, 240, 300, 600].find((s) => max / s <= ticks) ?? 1200;

export function WeekColumns({ weeks, ticks, focusable }: { weeks: Week[]; ticks: number; focusable?: boolean }) {
  const max = Math.max(60, ...weeks.map((w) => w.strengthMin + w.cardioMin));
  const step = niceStep(max, ticks);
  const top = Math.ceil(max / step) * step;
  const every = Math.max(1, Math.round(weeks.length / 4));
  return (
    <div className="chart">
      <div className="plot">
        {Array.from({ length: top / step + 1 }, (_, i) => i * step).map((t) => (
          <div key={t} className="grid" style={{ bottom: `${(t / top) * 100}%` }}><span>{n1(t / 60)} h</span></div>
        ))}
        <div className={weeks.length > 30 ? 'cols dense' : 'cols'}>
          {weeks.map((w) => (
            <div key={w.start} className="col" tabIndex={focusable ? 0 : undefined}
              data-tip={`Semana del ${shortDate(w.start)}: ${hours(w.strengthMin)} de fuerza y ${hours(w.cardioMin)} de cardio en ${plural(w.days, 'día', 'días')}`}>
              {w.cardioMin > 0 && <i className="cardio" style={{ height: `${(w.cardioMin / top) * 100}%` }} />}
              {w.strengthMin > 0 && <i className="strength" style={{ height: `${(w.strengthMin / top) * 100}%` }} />}
            </div>
          ))}
        </div>
      </div>
      <div className="xaxis">{weeks.map((w, i) => <span key={w.start}>{(weeks.length - 1 - i) % every === 0 ? shortDate(w.start) : ''}</span>)}</div>
    </div>
  );
}

/** Kilómetros por mes, con una línea en la meta si la hay. */
export function MonthColumns({ months, target, sport }: { months: Model['kmMonths']; target: number; sport: string }) {
  const max = Math.max(1, target * 1.1, ...months.map((x) => x.km));
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500].find((s) => max / s <= 5) ?? 1000;
  const top = Math.ceil(max / step) * step;
  return (
    <div className="chart">
      <div className="plot">
        {Array.from({ length: top / step + 1 }, (_, i) => i * step).map((t) => (
          <div key={t} className="grid" style={{ bottom: `${(t / top) * 100}%` }}><span>{n0(t)}</span></div>
        ))}
        <div className="cols">
          {months.map(({ id, km }) => {
            const name = `${monthName(Number(id.slice(0, 4)), Number(id.slice(5)))} de ${id.slice(0, 4)}`;
            const met = target > 0 && km >= target;
            const text = `${name[0]!.toUpperCase()}${name.slice(1)}: ${n1(km)} km de ${sport}${met ? ', meta cumplida' : ''}`;
            return (
              <div key={id} className="col" tabIndex={0} role="img" aria-label={text} data-tip={text}>
                {km > 0 && <i className={met ? 'cardio met' : 'cardio'} style={{ height: `${(km / top) * 100}%` }} />}
              </div>
            );
          })}
        </div>
        {target > 0 && <em className="goal-line" style={{ bottom: `${(target / top) * 100}%` }} />}
      </div>
      <div className="xaxis">{months.map(({ id }) => <span key={id}>{monthName(2026, Number(id.slice(5))).slice(0, 3)}</span>)}</div>
    </div>
  );
}

/** A partir de 100 sobran los decimales; hacia abajo, para no dar por hecha una meta. */
const km = (n: number) => (n < 100 ? n1(n) : n0(Math.floor(n)));
export const missionFacts = (x: Mission) => (x.unit === 'km' ? `${km(x.done)} / ${n1(x.target)} km` : `${n1(x.done)} / ${n1(x.target)}`);
export const kmFacts = (x: KmTarget) => `${km(x.done)} de ${n1(x.target)} km`;

/** Meta de kilómetros en círculo. */
export function Ring({ x }: { x: KmTarget }) {
  const value = n0(Math.floor(x.done));
  return (
    <span className={x.met ? 'ring met' : 'ring'} data-tip={`${x.label}: ${kmFacts(x)}. ${x.note}`}>
      <svg viewBox="0 0 80 80" aria-hidden="true">
        <circle cx="40" cy="40" r="35" />
        <circle cx="40" cy="40" r="35" pathLength="100" strokeDasharray={`${Math.min(100, (x.done / x.target) * 100)} 100`} transform="rotate(-90 40 40)" />
        <text x="40" y="41" style={value.length > 5 ? { fontSize: 19 } : undefined}>{value}</text>
      </svg>
      <b>{x.when}</b>
      <small>de {n1(x.target)} km</small>
    </span>
  );
}

export function MuscleBar({ m, group, focusable }: { m: Model; group: Group; focusable?: boolean }) {
  const target = m.goal.targets.sets;
  const max = Math.max(target * 1.25, ...Object.values(m.avgSets), 1);
  const value = m.avgSets[group];
  return (
    <div className="hbar" tabIndex={focusable ? 0 : undefined}
      data-tip={`${GROUP_LABEL[group]}: ${n1(value)} series por semana de las ${target} de tu objetivo.`}>
      <span>{GROUP_LABEL[group]}</span>
      <div className="track"><i style={{ width: `${(value / max) * 100}%` }} /><em style={{ left: `${(target / max) * 100}%` }} /></div>
      <b>{n1(value)}</b>
    </div>
  );
}

export function Spark({ lift }: { lift: Lift }) {
  const pts = lift.history.slice(-14).map((h) => h.e1rm);
  const lo = Math.min(...pts);
  const hi = Math.max(...pts);
  const xy = pts.map((p, i) => [4 + (i / Math.max(1, pts.length - 1)) * 62, 19 - ((p - lo) / Math.max(0.01, hi - lo)) * 14] as const);
  const [ex, ey] = xy.at(-1)!;
  return (
    <svg className="spark" viewBox="0 0 72 24" width="72" height="24" aria-hidden="true">
      <polyline points={xy.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ')} />
      <circle cx={ex} cy={ey} r="4" />
    </svg>
  );
}

export const kg = (n: number | null) => (n === null ? '–' : `${n0(n)} kg`);
export function change(l: Lift): string {
  if (l.recent === null || l.previous === null) return '–';
  const d = (l.recent / l.previous - 1) * 100;
  return Math.abs(d) < 0.5 ? '= igual' : `${d > 0 ? '▲' : '▼'} ${n1(Math.abs(d))} %`;
}

export const entryFacts = ({ workout: w, sets }: Entry): string[] =>
  [hours(w.minutes), w.km ? `${n1(w.km)} km` : '', sets ? plural(sets, 'serie', 'series') : ''].filter(Boolean);

export const weekRange = (w: Week) => `${shortDate(w.start)} – ${shortDate(addDays(w.start, 6))}`;

const TONES = { alerta: ['!', 'Cuidado'], mejora: ['▲', 'A mejorar'], logro: ['★', 'Logro'] } as const;
export const Tone = ({ tone }: { tone: keyof typeof TONES }) => <i className="badge" role="img" aria-label={TONES[tone][1]}>{TONES[tone][0]}</i>;
