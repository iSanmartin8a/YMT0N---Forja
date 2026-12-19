// Retos dentro de la vista del calendario: cuenta atrás, lista y formulario.
import { useState, type FormEvent } from 'react';
import type { ChallengeView } from '../core/challenges.ts';
import type { Model } from '../core/model.ts';
import { KIND, type Challenge, type Kind } from '../core/types.ts';
import type { Call } from './App.tsx';
import { Flag } from './parts.tsx';
import { countdown, fullDate, hours, n0, n1, plural, Seg } from './ui.tsx';

export type Draft = Partial<Challenge> & { date: string };

const DISTANCES: Partial<Record<Kind, [number, string][]>> = { run: [[5, '5K'], [10, '10K'], [21.1, 'Media'], [42.2, 'Maratón']] };
const KINDS = (['run', 'ride', 'swim', 'walk', 'strength', 'other'] as const).map((k): [Kind, string] => [k, KIND[k]]);

export const raceFacts = (c: Challenge): string => [fullDate(c.date), KIND[c.kind], c.km ? `${n1(c.km)} km` : ''].filter(Boolean).join(' · ');

const weeksAndDays = (days: number): string => {
  const [w, d] = [Math.floor(days / 7), days % 7];
  return `Son ${plural(w, 'semana', 'semanas')}${d ? ` y ${plural(d, 'día', 'días')}` : ''}.`;
};

/** Columna izquierda cuando se mira al futuro: cuánto falta y, si hace falta, qué más viene. */
export function Ahead({ m, list, onEdit }: { m: Model; list: boolean; onEdit: (c: Challenge) => void }) {
  const { next } = m;
  if (!next) return <div><h3>Sin retos a la vista</h3><p className="muted">Apunta una carrera u otra cita con fecha y verás aquí los días que faltan.</p></div>;
  const rest = m.challenges.filter((c) => c.daysLeft >= 0 && c.id !== next.id);
  return (
    <div className="ahead">
      <p className="big">
        {next.daysLeft === 0 ? <strong>Hoy</strong> : <strong>{n0(next.daysLeft)}</strong>}
        <span>{next.daysLeft === 0 ? 'es' : next.daysLeft === 1 ? 'día para' : 'días para'} {next.name}</span>
      </p>
      <p className="muted">{raceFacts(next)}.{next.daysLeft >= 14 && ` ${weeksAndDays(next.daysLeft)}`}</p>
      {list && rest.length > 0 && (
        <>
          <h3>Después</h3>
          <ul className="races">{rest.slice(0, 5).map((c) => <Row key={c.id} c={c} onEdit={onEdit} />)}</ul>
        </>
      )}
    </div>
  );
}

function Row({ c, onEdit }: { c: ChallengeView; onEdit: (c: Challenge) => void }) {
  return (
    <li>
      <button className={c.daysLeft < 0 ? 'past' : ''} onClick={() => onEdit(c)} aria-label={`Editar ${c.name}`}>
        <Flag />
        <span><b>{c.name}</b><small>{raceFacts(c)}</small></span>
        {c.done ? <em className="won">★ Conseguido en {hours(c.done.minutes)}</em> : <em>{c.daysLeft < 0 ? 'Pasado' : countdown(c.daysLeft)}</em>}
      </button>
    </li>
  );
}

export function ChallengeList({ m, onEdit, onAdd }: { m: Model; onEdit: (c: Challenge) => void; onAdd: () => void }) {
  const ahead = m.challenges.filter((c) => c.daysLeft >= 0);
  const past = m.challenges.filter((c) => c.daysLeft < 0).toReversed();
  return (
    <>
      {m.challenges.length > 0 && <ul className="races">{[...ahead, ...past].map((c) => <Row key={c.id} c={c} onEdit={onEdit} />)}</ul>}
      <p><button className="btn" onClick={onAdd}>Añadir reto</button></p>
      <p className="muted">También puedes pulsar cualquier día futuro del calendario. Un reto se marca solo como conseguido cuando sincronizas un entreno de ese día, del mismo deporte y con esa distancia.</p>
    </>
  );
}

export function ChallengeForm({ draft, call, onDone }: { draft: Draft; call: Call; onDone: () => void }) {
  const [c, setC] = useState({ name: '', kind: 'run' as Kind, km: null as number | null, ...draft });
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<typeof c>) => setC((old) => ({ ...old, ...change }));
  const send = async (method: string, path: string, body?: unknown) => {
    setBusy(true);
    if (await call(method, path, body)) onDone();
    else setBusy(false);
  };
  const save = (e: FormEvent) => { e.preventDefault(); void send('PUT', '/api/challenges', c); };
  const quick = DISTANCES[c.kind];
  return (
    <form className="editor race-form" onSubmit={save}>
      <label><span>Nombre</span><input type="text" required maxLength={60} autoFocus data-autofocus value={c.name} placeholder="Media maratón de…" onChange={(e) => set({ name: e.target.value })} /></label>
      <label><span>Fecha</span><input type="date" required value={c.date} onChange={(e) => set({ date: e.target.value })} /></label>
      <div><span>Deporte</span><Seg label="Deporte" value={c.kind} options={KINDS} onChange={(kind) => set({ kind })} /></div>
      {c.kind !== 'strength' && (
        <div><span>Distancia</span>
          <div className="row">
            {quick && <Seg label="Distancias habituales" value={c.km ?? 0} options={quick} onChange={(km) => set({ km })} />}
            <label className="km"><input type="number" aria-label="Distancia en kilómetros, opcional" min={0.1} max={2000} step="any" value={c.km ?? ''} onChange={(e) => set({ km: e.target.value === '' ? null : e.target.valueAsNumber })} /> km</label>
          </div>
        </div>
      )}
      <p className="row">
        <button className="btn" disabled={busy}>{draft.id ? 'Guardar cambios' : 'Guardar reto'}</button>
        <button type="button" className="btn quiet" onClick={onDone}>Cancelar</button>
        {draft.id && <button type="button" className="link" disabled={busy} onClick={() => send('DELETE', `/api/challenges?id=${draft.id}`)}>Borrar reto</button>}
      </p>
    </form>
  );
}
