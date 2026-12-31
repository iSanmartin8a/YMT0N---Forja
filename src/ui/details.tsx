// Vistas detalle: lo que no cabe en las tarjetas del panel.
import { useState, type ComponentType } from 'react';
import { yearOf } from '../core/dates.ts';
import { KM_XP } from '../core/distance.ts';
import { GOALS } from '../core/goals.ts';
import { MISSION_XP } from '../core/model.ts';
import { GROUPS, KIND, type Challenge } from '../core/types.ts';
import { Ahead, ChallengeForm, ChallengeList, type Draft } from './Challenges.tsx';
import { CardDetail } from './CardDetail.tsx';
import { HeroDetail, type DetailProps } from './Hero.tsx';
import { change, entryFacts, kg, kmFacts, Legend, missionFacts, MonthColumns, MonthGrid, MuscleBar, Ring, Spark, Tone, verdict, weekRange, WeekColumns } from './parts.tsx';
import { Bar, fullDate, hours, monthName, n0, n1, plural, Seg } from './ui.tsx';

type Body = ComponentType<DetailProps>;

const Calendar: Body = ({ m, call, tab }) => {
  const [view, setView] = useState<'año' | 'mes' | 'retos'>(tab === 'retos' ? 'retos' : 'año');
  const [draft, setDraft] = useState<Draft | null>(tab === 'retos' && m.challenges.length === 0 ? { date: '' } : null);
  const [at, setAt] = useState({ y: Number(m.today.slice(0, 4)), mo: Number(m.today.slice(5, 7)) });
  const thisYear = m.years[0]!.year;
  const lastYear = Math.max(thisYear + 1, ...m.challenges.map((c) => yearOf(c.date)));
  const s = m.years.find((y) => y.year === at.y) ?? m.years[0]!;
  const now = s.year === thisYear;
  const firstYear = m.years.at(-1)!.year;
  const diff = s.lastYearSameDate === null ? null : s.trained - s.lastYearSameDate;
  const most = Math.max(1, ...m.years.map((y) => y.trained));
  const move = (n: number) => setAt(({ y, mo }) => {
    const k = view === 'año' ? (y + n) * 12 + mo - 1 : y * 12 + mo - 1 + n;
    return { y: Math.floor(k / 12), mo: (k % 12) + 1 };
  });
  const isLast = at.y >= lastYear && (view === 'año' || at.mo === 12);
  const isFirst = at.y <= firstYear && (view === 'año' || at.mo === 1);
  const edit = (d: Draft) => { setDraft(d); setView('retos'); };
  const editRace = (c: Challenge) => edit({ id: c.id, date: c.date, name: c.name, kind: c.kind, km: c.km });
  const pick = (date: string) => {
    const there = m.challenges.find((c) => c.date === date);
    if (there) editRace(there); else edit({ date });
  };

  return (
    <div className="split cal-detail">
      {view === 'retos' || at.y > thisYear ? <Ahead m={m} list={view !== 'retos'} onEdit={editRace} /> : <div>
        <p className="big"><strong>{n0(s.trained)}</strong><span>{now ? `días entrenados de los ${s.elapsed} que lleva ${s.year}` : `días entrenados de los ${s.total} de ${s.year}`}</span></p>
        <p className="muted">
          {n1(s.perWeek)} días por semana de media
          {diff === null ? '' : diff === 0 ? ', igual que el año pasado a estas alturas' : `, ${n0(Math.abs(diff))} ${diff > 0 ? 'más' : 'menos'} que el año pasado a estas alturas`}.
        </p>
        <dl className="facts">
          <div><dt>Racha</dt><dd>{plural(m.streak.current, 'semana', 'semanas')}</dd></div>
          <div><dt>Mejor racha</dt><dd>{plural(m.streak.best, 'semana', 'semanas')}</dd></div>
          <div><dt>Fuerza en {s.year}</dt><dd>{plural(s.strength, 'sesión', 'sesiones')}</dd></div>
          <div><dt>Cardio en {s.year}</dt><dd>{plural(s.cardio, 'sesión', 'sesiones')}</dd></div>
          <div><dt>Horas en {s.year}</dt><dd>{n0(s.hours)}</dd></div>
          <div><dt>Km en {s.year}</dt><dd>{n0(s.km)}</dd></div>
        </dl>
        {m.years.length > 1 && (
          <div className="years" role="group" aria-label="Días entrenados por año">
            {m.years.slice(0, 14).toReversed().map((y) => (
              <button key={y.year} aria-pressed={y.year === at.y} onClick={() => setAt({ y: y.year, mo: at.mo })} data-tip={`${y.year}: ${plural(y.trained, 'día', 'días')}`} aria-label={`${y.year}: ${plural(y.trained, 'día', 'días')}`}>
                <i style={{ height: `${(y.trained / most) * 100}%` }} /><span>{String(y.year).slice(2)}</span>
              </button>
            ))}
          </div>
        )}
      </div>}
      <div>
        <div className="cal-nav">
          {view === 'retos' ? <h3 className="left">{!draft ? 'Retos' : draft.id ? 'Cambiar reto' : 'Nuevo reto'}</h3> : (
            <>
              <button onClick={() => move(-1)} disabled={isFirst} aria-label="Anterior">‹</button>
              <h3>{view === 'mes' ? `${monthName(at.y, at.mo)} ${at.y}` : at.y}</h3>
              <button onClick={() => move(1)} disabled={isLast} aria-label="Siguiente">›</button>
            </>
          )}
          <Seg label="Vista" value={view} options={[['año', 'Año'], ['mes', 'Mes'], ['retos', 'Retos']]} onChange={(v) => { setView(v); setDraft(null); }} />
        </div>
        {view === 'retos' ? (draft
          ? <ChallengeForm key={draft.id ?? draft.date} draft={draft} call={call} onDone={() => setDraft(null)} />
          : <ChallengeList m={m} onEdit={editRace} onAdd={() => setDraft({ date: '' })} />
        ) : view === 'mes' ? <MonthGrid m={m} year={at.y} month={at.mo} onPick={pick} /> : (
          <div className="year">
            {Array.from({ length: 12 }, (_, i) => <div key={i}><h4>{monthName(at.y, i + 1).slice(0, 3)}</h4><MonthGrid m={m} year={at.y} month={i + 1} mini onPick={pick} /></div>)}
          </div>
        )}
        {view !== 'retos' && <Legend both />}
      </div>
    </div>
  );
};

const Advice: Body = ({ m }) => {
  if (m.score === null) return <p>Con dos semanas de historia y cuatro entrenos ya puedo decirte cómo vas y qué te falta.</p>;
  const weights = GOALS[m.goal.goal].weights;
  return (
    <div className="split advice-detail">
      <div>
        <p className="big row"><strong>{m.score}</strong><span>{verdict(m.score)}</span></p>
        <p className="muted">Es la media de tus atributos. Con el objetivo «{GOALS[m.goal.goal].label}» pesan así:</p>
        <table><tbody>{m.attributes.toSorted((a, b) => weights[b.id] - weights[a.id]).map((a) => (
          <tr key={a.id}><td>{a.label}</td><td>{a.value ?? '–'}</td><td className="muted">{Math.round(weights[a.id] * 100)} %</td></tr>
        ))}</tbody></table>
      </div>
      <ul className="insights full">
        {m.insights.length === 0 && <li><p>Nada que corregir ahora mismo. Sigue igual.</p></li>}
        {m.insights.map((i) => <li key={i.id} className={i.tone}><Tone tone={i.tone} /><div><h3>{i.title}</h3><p className="muted">{i.detail}</p></div></li>)}
      </ul>
    </div>
  );
};

const Weeks: Body = ({ m, tab }) => {
  const goal = m.goal.targets.km;
  const [view, setView] = useState<'tiempo' | 'km'>(goal && tab === 'km' ? 'km' : 'tiempo');
  const [n, setN] = useState(26);
  const [as, setAs] = useState<'gráfico' | 'tabla'>('gráfico');
  const weeks = m.weeks.slice(-(as === 'tabla' ? 12 : n));
  const views = goal && <Seg label="Vista" value={view} options={[['tiempo', 'Tiempo'], ['km', 'Kilómetros']]} onChange={setView} />;
  if (goal && view === 'km') {
    return (
      <>
        <div className="tools km-tools">{views}</div>
        <div className={m.distance.length ? 'split km-detail' : 'km-detail'}>
          {m.distance.length > 0 && (
            <ul>
              {m.distance.map((x) => <li key={x.id}><Ring x={x} /><div><h3>{x.label}</h3><p>{kmFacts(x)}</p><p className="muted">{x.note}</p></div></li>)}
              <li><p className="muted">Cumplir el mes da {KM_XP.month} XP y cumplir el año, {n0(KM_XP.year)}. Las metas se cambian en Ajustes.</p></li>
            </ul>
          )}
          <div>
            <div className="tall months"><MonthColumns months={m.kmMonths} target={goal.month} sport={KIND[goal.kind].toLowerCase()} /></div>
            <p className="muted">Km de {KIND[goal.kind].toLowerCase()} en los últimos 12 meses.{goal.month > 0 && ` La línea blanca es tu meta, ${n1(goal.month)} al mes. En verde, los meses que llegan.`}</p>
          </div>
        </div>
      </>
    );
  }
  return (
    <>
      <div className="tools">
        {views}
        <Seg label="Formato" value={as} options={[['gráfico', 'Gráfico'], ['tabla', 'Tabla']]} onChange={setAs} />
        {as === 'gráfico' ? <Seg label="Periodo" value={n} options={[[12, '12 semanas'], [26, '6 meses'], [52, '1 año']]} onChange={setN} /> : <span className="muted">Últimas 12 semanas</span>}
        <Legend />
      </div>
      {as === 'gráfico' ? <div className="tall"><WeekColumns weeks={weeks} ticks={5} focusable /></div> : (
        <table>
          <thead><tr><th>Semana</th><th>Días</th><th>Fuerza</th><th>Cardio</th></tr></thead>
          <tbody>{weeks.toReversed().map((w) => <tr key={w.start}><td>{weekRange(w)}</td><td>{w.days}</td><td>{hours(w.strengthMin)}</td><td>{hours(w.cardioMin)}</td></tr>)}</tbody>
        </table>
      )}
    </>
  );
};

const Muscles: Body = ({ m }) => (
  <>
    <p className="muted">Series por semana, media del último mes. La marca vertical es tu objetivo: {m.goal.targets.sets}. El calentamiento no cuenta y un músculo secundario suma media serie.</p>
    <div className="hbars">{GROUPS.map((g) => <MuscleBar key={g} m={m} group={g} focusable />)}</div>
    <p className="muted">{m.attributes.find((a) => a.id === 'equilibrio')!.why}</p>
  </>
);

const Lifts: Body = ({ m }) => (
  <>
    <p className="muted">Los ejercicios que más has repetido en 12 semanas. El 1RM estimado es el peso con el que podrías hacer una sola repetición. El cambio compara los últimos 28 días con los 28 anteriores.</p>
    {m.lifts.length > 0 && (
      <table>
        <thead><tr><th>Ejercicio</th><th>Evolución</th><th>Último mes</th><th>Cambio</th><th>Récord</th></tr></thead>
        <tbody>{m.lifts.map((l) => <tr key={l.key}><td>{l.title}</td><td><Spark lift={l} /></td><td>{kg(l.recent)}</td><td>{change(l)}</td><td>{kg(l.best)}</td></tr>)}</tbody>
      </table>
    )}
  </>
);

const Log: Body = ({ m }) => {
  const [kind, setKind] = useState<'todo' | 'fuerza' | 'cardio'>('todo');
  const [page, setPage] = useState(0);
  const [PAGE] = useState(() => Math.min(9, Math.max(5, Math.floor((innerHeight - 190) / 72)))); // los que caben sin scroll
  const list = m.entries.filter((e) => kind === 'todo' || (e.workout.kind === 'strength') === (kind === 'fuerza')).toReversed();
  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  return (
    <>
      <div className="tools">
        <Seg label="Tipo" value={kind} options={[['todo', 'Todo'], ['fuerza', 'Fuerza'], ['cardio', 'Cardio']]} onChange={(v) => { setKind(v); setPage(0); }} />
        <div className="pager">
          <button onClick={() => setPage(page - 1)} disabled={page === 0} aria-label="Más recientes">‹</button>
          <span>{page + 1} de {n0(pages)}</span>
          <button onClick={() => setPage(page + 1)} disabled={page >= pages - 1} aria-label="Más antiguos">›</button>
        </div>
      </div>
      <ul className="entries">
        {list.slice(page * PAGE, (page + 1) * PAGE).map((e) => (
          <li key={e.workout.id}>
            <i className={`day ${e.workout.kind === 'strength' ? 'strength' : 'cardio'}`} />
            <div>
              <h3>{e.workout.name}</h3>
              <p className="muted">{[fullDate(e.workout.date), KIND[e.workout.kind], ...entryFacts(e), e.workout.avgHr ? `${n0(e.workout.avgHr)} ppm` : ''].filter(Boolean).join(' · ')}</p>
              {e.prs.length > 0 && <p className="pr">★ Récord: {e.prs.join(', ')}</p>}
            </div>
            {e.workout.url && <a href={e.workout.url} target="_blank" rel="noreferrer">{e.workout.source === 'strava' ? 'Ver en Strava' : 'Ver en Hevy'}</a>}
            <b>+{n0(e.xp)} XP</b>
          </li>
        ))}
      </ul>
    </>
  );
};

const Missions: Body = ({ m }) => (
  <div className="split">
    <ul className="missions">
      {m.week.missions.map((x) => (
        <li key={x.id} className={x.met ? 'met' : ''}>
          <p><span>{x.label}</span><b>{missionFacts(x)}{x.unit === 'km' ? '' : ` ${x.unit}`}</b></p>
          <Bar value={x.done} max={x.target} tone={x.met ? 'done' : 'plain'} label={x.label} />
        </li>
      ))}
      <li><p className="muted">Cada misión cumplida da {MISSION_XP} XP. Se renuevan el lunes.</p></li>
    </ul>
    <table>
      <thead><tr><th>Semanas anteriores</th><th>Cumplidas</th></tr></thead>
      <tbody>{m.weeks.slice(-9, -1).toReversed().map((w) => (
        <tr key={w.start}><td>{weekRange(w)}</td><td>{w.missions.filter((x) => x.met).length} de {w.missions.length}</td></tr>
      ))}</tbody>
    </table>
  </div>
);

export const DETAILS = {
  personaje: { title: 'Personaje', Body: HeroDetail },
  cromo: { title: 'Tu cromo del año', Body: CardDetail },
  calendario: { title: 'Calendario', Body: Calendar },
  consejo: { title: '¿Entreno bien?', Body: Advice },
  semanas: { title: 'Tiempo por semana', Body: Weeks },
  musculos: { title: 'Series por músculo', Body: Muscles },
  marcas: { title: 'Marcas principales', Body: Lifts },
  bitacora: { title: 'Bitácora', Body: Log },
  misiones: { title: 'Misiones de la semana', Body: Missions },
} satisfies Record<string, { title: string; Body: Body }>;
export type DetailId = keyof typeof DETAILS;
