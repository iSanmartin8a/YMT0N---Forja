import { useState, type FormEvent } from 'react';
import type { AppState } from '../core/api.ts';
import { KM_GOALS, KM_KINDS, KM_MAX } from '../core/distance.ts';
import { changeGoal, GOAL_IDS, goalAt, GOALS } from '../core/goals.ts';
import { KIND, type GoalId, type Settings, type Targets } from '../core/types.ts';
import { AccountBox, ConnectionsBox, VisitorBox } from './Account.tsx';
import type { Call } from './App.tsx';
import { Box, plural, Seg, shortDate } from './ui.tsx';

type Props = { state: AppState; settings: Settings; today: string; busy: string | null; call: Call };

const FIELDS: { key: 'days' | 'strength' | 'sets'; label: string; max: number }[] = [
  { key: 'days', label: 'Días de entreno por semana', max: 7 },
  { key: 'strength', label: 'Sesiones de fuerza por semana', max: 14 },
  { key: 'sets', label: 'Series por músculo y semana', max: 60 },
];
const KM_FIELDS = [['week', 'Km por semana'], ['month', 'Km por mes'], ['year', 'Km por año']] as const;

function Goal({ settings, today, busy, call }: Omit<Props, 'state'>) {
  const now = goalAt(settings.goals, today);
  const [goal, setGoal] = useState<GoalId>(now.goal);
  const [targets, setTargets] = useState<Targets>(now.targets);
  const [streakDays, setStreakDays] = useState(settings.streakDays);
  const [saved, setSaved] = useState(false);
  const edit = <T,>(set: (v: T) => void) => (v: T) => { set(v); setSaved(false); };

  const { km } = targets;
  const none = !!km && !km.week && !km.month && !km.year;

  // Ajustar solo los números no es cambiar de objetivo.
  const path = settings.goals.filter((g, i, all) => g.goal !== all[i - 1]?.goal);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const changed = goal !== now.goal || JSON.stringify(targets) !== JSON.stringify(now.targets);
    const goals = changed ? changeGoal(settings.goals, today, goal, targets) : settings.goals;
    setSaved(await call('PUT', '/api/settings', { ...settings, streakDays, goals } satisfies Settings));
  };

  return (
    <Box title="Objetivo" className="goal">
      <form onSubmit={save}>
        <p>Cámbialo cuando quieras: lo ya ganado se queda.</p>
        <fieldset className="goals">
          <legend className="sr">Elige un objetivo</legend>
          {GOAL_IDS.map((id) => (
            <label key={id} className={goal === id ? 'on' : ''}>
              <input type="radio" name="goal" checked={goal === id}
                onChange={() => { edit(setGoal)(id); setTargets({ ...(id === now.goal ? now.targets : GOALS[id].targets), km }); }} />
              <b>{GOALS[id].label}</b><span className="muted">{GOALS[id].heroClass}</span><span>{GOALS[id].summary}</span>
            </label>
          ))}
        </fieldset>
        <div className="fields">
          {FIELDS.map((f) => (
            <label key={f.key}>{f.label}
              <input type="number" required min={f.key === 'days' ? 1 : 0} max={f.max} value={Number.isNaN(targets[f.key]) ? '' : targets[f.key]}
                onChange={(e) => edit(setTargets)({ ...targets, [f.key]: e.target.valueAsNumber })} />
            </label>
          ))}
          <label>Días mínimos para sumar racha
            <input type="number" required min={1} max={7} value={Number.isNaN(streakDays) ? '' : streakDays} onChange={(e) => edit(setStreakDays)(e.target.valueAsNumber)} />
          </label>
        </div>
        <fieldset className="cardio-goal">
          <legend>Cardio</legend>
          <div className="row">
            <Seg label="Medir el cardio en" value={km ? 'km' : 'min'} options={[['km', 'Kilómetros'], ['min', 'Minutos']]}
              onChange={(v) => edit(setTargets)({ ...targets, km: v === 'km' ? km ?? now.targets.km ?? KM_GOALS.run : undefined })} />
            {km && <Seg label="Deporte" value={km.kind} options={KM_KINDS.map((k) => [k, KIND[k]])} onChange={(k) => k !== km.kind && edit(setTargets)({ ...targets, km: KM_GOALS[k] })} />}
          </div>
          {km ? (
            <>
              <div className="fields three">
                {KM_FIELDS.map(([key, label]) => (
                  <label key={key}>{label}
                    <input type="number" min={0} max={KM_MAX} step="any" placeholder="Sin meta" required={none} value={km[key] || ''}
                      onChange={(e) => edit(setTargets)({ ...targets, km: { ...km, [key]: e.target.valueAsNumber || 0 } })} />
                  </label>
                ))}
              </div>
              <p className="muted">Deja en blanco las que no uses. Solo suma ese deporte.</p>
            </>
          ) : (
            <div className="fields">
              <label>Minutos de cardio por semana
                <input type="number" required min={0} max={3000} step={10} value={Number.isNaN(targets.cardioMin) ? '' : targets.cardioMin}
                  onChange={(e) => edit(setTargets)({ ...targets, cardioMin: e.target.valueAsNumber })} />
              </label>
            </div>
          )}
        </fieldset>
        <p className="row"><button className="btn" disabled={!!busy}>Guardar objetivo</button>{saved && <span role="status">Guardado</span>}</p>
      </form>
      {path.length > 1 && (
        <p className="muted">Tu recorrido: {path.map((g, i) => (i === 0 ? GOALS[g.goal].label : `${GOALS[g.goal].label} desde el ${shortDate(g.from)}`)).join(' → ')}.</p>
      )}
    </Box>
  );
}

function ImportBox({ state, busy, call }: Props) {
  const [over, setOver] = useState(false);
  const [done, setDone] = useState('');
  const help = (id: 'hevy' | 'strava') => !state[id].connected; // si ya está conectado, sobra
  const load = async (file: File | undefined) => {
    if (!file) return;
    setDone('');
    if (await call('POST', '/api/import', { csv: await file.text() })) setDone(`${file.name} importado.`);
  };
  return (
    <Box title="Importar CSV" className="import">
      <p>{state.web ? 'Si no quieres conectar tus cuentas.' : 'Lo más fácil: sin claves ni suscripción.'} Repetirlo no duplica nada.</p>
      <label className={`drop ${over ? 'over' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); void load(e.dataTransfer.files[0]); }}>
        <input type="file" accept=".csv,text/csv" disabled={!!busy} onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} />
        <b>{busy === '/api/import' ? 'Importando…' : 'Suelta aquí el CSV o haz clic para elegirlo'}</b>
      </label>
      <div role="status">{done && <p>{done}</p>}</div>
      <ul className="plainlist">
        {help('hevy') && <li><b>Hevy:</b> en la app, Ajustes → Exportar e importar datos → Exportar entrenos.</li>}
        {help('strava') && <li><b>Strava:</b> pide tu archivo desde Ajustes → Mi cuenta en la web. Te llega un ZIP: descomprímelo y sube solo <code>activities.csv</code>.</li>}
      </ul>
      {(['hevy', 'strava'] as const).map((k) => state[k].imported > 0 && (
        <p key={k} className="row">
          <span>{plural(state[k].imported, 'entreno importado', 'entrenos importados')} de {k === 'hevy' ? 'Hevy' : 'Strava'}</span>
          <button className="btn quiet" disabled={!!busy} onClick={() => call('DELETE', `/api/import/${k}`)}>Quitar</button>
        </p>
      ))}
    </Box>
  );
}

/** Copia de los datos, para cambiar de ordenador o pasar de la versión del navegador a la aplicación. */
function BackupBox({ busy, call }: Props) {
  const [file, setFile] = useState<{ name: string; backup: unknown } | null>(null);
  const [said, setSaid] = useState('');
  const save = async () => {
    setSaid('');
    const res = await fetch('/api/backup').catch(() => null);
    if (!res?.ok) return setSaid('No se ha podido crear la copia. Prueba otra vez.');
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: `forja-${new Date().toISOString().slice(0, 10)}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const choose = async (f: File | undefined) => {
    if (!f) return;
    setSaid('');
    try { setFile({ name: f.name, backup: JSON.parse(await f.text()) }); } catch { setSaid('Ese archivo no es una copia de Forja.'); }
  };
  const restore = async () => { if (await call('POST', '/api/restore', { backup: file!.backup })) setSaid('Copia recuperada.'); setFile(null); };
  return (
    <Box title="Copia de seguridad" className="backup">
      {file ? (
        <>
          <p>«{file.name}» sustituye tus ajustes y tus retos, y añade los entrenos que te falten.</p>
          <p className="row"><button className="btn" disabled={!!busy} onClick={restore}>Recuperar</button><button className="btn quiet" onClick={() => setFile(null)}>Cancelar</button></p>
        </>
      ) : (
        <>
          <p>Entrenos, ajustes y retos. No incluye tus claves ni lo descargado de Strava.</p>
          <p className="row">
            <button className="btn quiet" disabled={!!busy} onClick={save}>Guardar copia</button>
            <label className="filelink"><input className="sr" type="file" accept=".json,application/json" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} /><span className="link">Recuperar una copia</span></label>
          </p>
        </>
      )}
      <div role="status">{said && <p>{said}</p>}</div>
    </Box>
  );
}

export function SettingsView(p: Props) {
  return (
    <div className="settings">
      <Goal settings={p.settings} today={p.today} busy={p.busy} call={p.call} />
      <div className="stack">
        {!p.state.web ? <><ConnectionsBox {...p} /><ImportBox {...p} /><BackupBox {...p} /></>
          : p.state.web.user ? <><ConnectionsBox {...p} /><ImportBox {...p} /><AccountBox {...p} /></>
          : <VisitorBox state={p.state} />}
      </div>
    </div>
  );
}
