import { cardSeason } from '../core/card.ts';
import { GOALS } from '../core/goals.ts';
import { RANKS } from '../core/levels.ts';
import type { Model } from '../core/model.ts';
import { GROUPS, type Settings } from '../core/types.ts';
import type { Call } from './App.tsx';
import { DETAILS, type DetailId } from './details.tsx';
import type { DetailProps } from './Hero.tsx';
import { change, entryFacts, kg, kmFacts, Legend, missionFacts, MonthGrid, MuscleBar, Portrait, Ring, Spark, Tone, verdict, WeekColumns, XpBar, xpLeft } from './parts.tsx';
import { Bar, Card, Detail, monthName, n0, plural, weekdayDate } from './ui.tsx';

export type Open = { id: DetailId; tab?: DetailProps['tab'] } | null;

/** `whole`: los datos son de verdad y están completos, así que se puede sacar el cromo del año. */
export function Panel({ m, settings, call, open, setOpen, whole = false }: { m: Model; settings: Settings; call: Call; open: Open; setOpen: (o: Open) => void; whole?: boolean }) {
  const { name, look } = settings;
  const title = (id: DetailId) => (id === 'semanas' && m.goal.targets.km ? 'Tiempo y kilómetros' : DETAILS[id].title);
  const card = (id: DetailId) => ({ area: id, title: title(id), onOpen: () => setOpen({ id }) });
  const year = m.years[0]!;
  const met = m.week.missions.filter((x) => x.met).length;
  const Body = open && DETAILS[open.id].Body;

  return (
    <>
      <div className="panel">
        <section className="card hero" style={{ gridArea: 'personaje' }} onClick={() => setOpen({ id: 'personaje' })} aria-label="Personaje">
          <button className="dress" aria-haspopup="dialog" onClick={(e) => { e.stopPropagation(); setOpen({ id: 'personaje', tab: 'aspecto' }); }}>Personalizar</button>
          {whole && cardSeason(m.today) && year.trained > 0 && (
            <button className="btn keepsake" aria-haspopup="dialog" onClick={(e) => { e.stopPropagation(); setOpen({ id: 'cromo' }); }}>Tu cromo de {year.year}</button>
          )}
          <Portrait goal={m.goal.goal} rank={m.rank} streak={m.streak.current} look={look} />
          <div className="who">
            <h2><button aria-haspopup="dialog">{name || 'Tu personaje'}</button></h2>
            <p className="lv"><span>Nivel</span><strong>{m.level}</strong></p>
            <p className="muted">{GOALS[m.goal.goal].heroClass} · {RANKS[m.rank]!.name}</p>
            <p className="muted num">{n0(m.levelXp)}{m.levelNeed ? ` / ${n0(m.levelNeed)}` : ''} XP</p>
          </div>
          <div data-tip={`${xpLeft(m)} El 1 de enero empieza otra temporada desde el nivel 1.`}><XpBar m={m} /></div>
          <ul className="attrs">
            {m.attributes.map((a) => (
              <li key={a.id} data-tip={a.value === null ? 'Faltan datos para calcularlo.' : a.why}>
                <span>{a.label}</span><Bar value={a.value ?? 0} label={a.label} /><b>{a.value ?? '–'}</b>
              </li>
            ))}
          </ul>
        </section>

        <Card {...card('calendario')} aside={`${monthName(year.year, Number(m.today.slice(5, 7)))} ${year.year}`}>
          <div className="cal">
            <div className="cal-facts">
              <p className="big"><strong>{n0(year.trained)}</strong><span>de {year.elapsed} días entrenados este año</span></p>
              <p className="streak" data-tip={m.streak.weekDone ? 'Esta semana ya suma.' : `Entrena ${plural(m.streak.daysLeft, 'día más', 'días más')} esta semana para ${m.streak.current ? 'mantener' : 'empezar'} la racha.`}>
                <b>{plural(m.streak.current, 'semana', 'semanas')}</b><span>de racha, récord {m.streak.best}</span>
              </p>
            </div>
            <MonthGrid m={m} year={year.year} month={Number(m.today.slice(5, 7))} />
          </div>
        </Card>

        <Card {...card('consejo')} aside={GOALS[m.goal.goal].label}>
          {m.score === null ? <p className="empty">Con dos semanas de historia y cuatro entrenos ya puedo decirte cómo vas.</p> : (
            <>
              <p className="big row"><strong>{m.score}</strong><span>{verdict(m.score)}</span></p>
              <ul className="lines insights">
                {m.insights.slice(0, 4).map((i) => <li key={i.id} className={i.tone} data-tip={i.detail}><Tone tone={i.tone} /><div><span>{i.title}</span><p className="muted cut">{i.detail}</p></div></li>)}
              </ul>
            </>
          )}
        </Card>

        <Card {...card('semanas')} aside={<Legend />}>
          <div className="volume">
            <WeekColumns weeks={m.weeks.slice(-12)} ticks={3} />
            {m.distance.length > 0 && (
              <button className="rings" aria-haspopup="dialog" aria-label={`Kilómetros. ${m.distance.map((x) => `${x.label}: ${kmFacts(x)}`).join('. ')}`}
                onClick={(e) => { e.stopPropagation(); setOpen({ id: 'semanas', tab: 'km' }); }}>
                {m.distance.map((x) => <Ring key={x.id} x={x} />)}
              </button>
            )}
          </div>
        </Card>

        <Card {...card('musculos')} aside={`Objetivo ${m.goal.targets.sets} por semana`}>
          <div className="hbars two">{GROUPS.map((g) => <MuscleBar key={g} m={m} group={g} />)}</div>
        </Card>

        <Card {...card('marcas')} aside="1RM estimado">
          {m.lifts.length === 0 ? <p className="empty">Aquí saldrán los ejercicios que repitas al menos tres veces en 12 semanas.</p> : (
            <ul className="lines lifts">
              {m.lifts.slice(0, 5).map((l) => (
                <li key={l.key}><span className="cut" title={l.title}>{l.title}</span><Spark lift={l} /><b>{kg(l.recent)}</b><small>{change(l)}</small></li>
              ))}
            </ul>
          )}
        </Card>

        <Card {...card('bitacora')} aside={m.entries.length ? plural(m.entries.length, 'entreno', 'entrenos') : undefined}>
          {m.entries.length === 0 ? <p className="empty">Tus últimos entrenos aparecerán aquí.</p> : (
            <ul className="lines log">
              {m.entries.slice(-5).toReversed().map((e) => (
                <li key={e.workout.id}>
                  <i className={`day ${e.workout.kind === 'strength' ? 'strength' : 'cardio'}`} />
                  <span className="cut" title={e.workout.name}>{e.workout.name}</span>
                  <small>{weekdayDate(e.workout.date)} · {entryFacts(e).slice(0, 2).join(' · ')}</small>
                  <b>+{n0(e.xp)}</b>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card {...card('misiones')} aside={`${met} de ${m.week.missions.length}`}>
          <ul className="missions">
            {m.week.missions.map((x) => (
              <li key={x.id} className={x.met ? 'met' : ''}>
                <p><span>{x.label}</span><b>{missionFacts(x)}</b></p>
                <Bar value={x.done} max={x.target} tone={x.met ? 'done' : 'plain'} label={`${x.label}, ${x.unit}`} />
              </li>
            ))}
          </ul>
        </Card>
      </div>
      {open && Body && <Detail key={open.id} title={open.id === 'personaje' && name ? name : title(open.id)} onClose={() => setOpen(null)}><Body m={m} settings={settings} call={call} tab={open.tab} /></Detail>}
    </>
  );
}
