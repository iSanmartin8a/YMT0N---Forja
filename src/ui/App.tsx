import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppState } from '../core/api.ts';
import { localDate } from '../core/dates.ts';
import { mergeWorkouts } from '../core/dedupe.ts';
import { demoWorkouts } from '../core/demo.ts';
import { defaultSettings } from '../core/goals.ts';
import { RANKS, rankOf } from '../core/levels.ts';
import { buildModel } from '../core/model.ts';
import { Brand } from './brands.tsx';
import { raceFacts } from './Challenges.tsx';
import { Panel, type Open } from './Panel.tsx';
import { Flag, Refresh } from './parts.tsx';
import { SettingsView } from './Settings.tsx';
import { countdown, TipLayer } from './ui.tsx';

export type Call = (method: string, path: string, body?: unknown) => Promise<boolean>;
type Notice = { text: string; error: boolean; keep?: boolean }; // keep: no lo borra la siguiente sincronización

const NOTICES: Record<string, Notice> = {
  'strava-conectado': { text: 'Strava conectado. Trayendo tus actividades…', error: false },
  'strava-cancelado': { text: 'No se ha completado la conexión con Strava. Inténtalo de nuevo desde Ajustes.', error: true },
  'strava-sin-permiso': { text: 'Strava no ha dado permiso para leer tus actividades. Conecta otra vez y deja marcada esa casilla.', error: true },
  'strava-sin-configurar': { text: 'Guarda primero el Client ID y el Client Secret de Strava.', error: true },
  'strava-error': { text: 'Strava ha rechazado la conexión. Revisa el Client ID y el Client Secret.', error: true },
};
const RESYNC = 30 * 60_000;
/** La hora si es de hoy; si no, también el día. */
const clock = (at: string) => {
  const d = new Date(at);
  const time = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  return localDate(d) === localDate(new Date()) ? time : `${d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}, ${time}`;
};

export function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [view, setView] = useState<'panel' | 'ajustes'>(() => (location.hash === '#ajustes' ? 'ajustes' : 'panel'));
  const [open, setOpen] = useState<Open>(null); // vista detalle
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [today, setToday] = useState(() => localDate(new Date()));
  const started = useRef(false);

  const call = useCallback<Call>(async (method, path, body) => {
    setBusy(path);
    try {
      const res = await fetch(path, {
        method, headers: { 'x-forja': '1', 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = (await res.json()) as AppState & { error?: string };
      if (!res.ok) throw new Error(data.error ?? 'Algo ha fallado.');
      setState(data);
      setNotice((n) => (n?.keep ? n : null));
      return true;
    } catch (e) {
      const offline = e instanceof TypeError || e instanceof SyntaxError;
      setNotice({ text: offline ? 'No llego al servidor de Forja. Comprueba que sigue abierto en la terminal.' : (e as Error).message, error: true });
      return false;
    } finally {
      setBusy(null);
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const code = new URLSearchParams(location.search).get('aviso');
      if (code) history.replaceState(null, '', '/');
      const res = await fetch('/api/state').catch(() => null);
      if (!res?.ok) return setNotice({ text: 'No llego al servidor de Forja. Comprueba que sigue abierto en la terminal.', error: true });
      const s = (await res.json()) as AppState;
      setState(s);
      if (code && NOTICES[code]) setNotice(NOTICES[code]!);
      const stale = (at: string | null) => !at || Date.now() - Date.parse(at) > RESYNC;
      if (s.hevy.connected && stale(s.hevy.lastSync) && !(await call('POST', '/api/sync/hevy'))) return;
      if (s.strava.connected && stale(s.strava.lastSync)) await call('POST', '/api/sync/strava');
    })();
  }, [call]);

  useEffect(() => {
    const id = setInterval(() => setToday(localDate(new Date())), 60_000);
    return () => clearInterval(id);
  }, []);

  const workouts = useMemo(() => mergeWorkouts(state?.workouts ?? []), [state]);
  const demo = !!state && workouts.length === 0;
  const settings = useMemo(() => state?.settings ?? defaultSettings(), [state]);
  const model = useMemo(() => buildModel(demo ? demoWorkouts(today) : workouts, settings, today, state?.challenges), [demo, workouts, settings, today, state?.challenges]);

  // Avisos de nivel y de año nuevo, solo con los datos completos: si los de Strava han
  // caducado, el nivel baja hasta que se vuelven a traer.
  useEffect(() => {
    if (!state || demo || (state.strava.connected && !state.strava.lastSync)) return;
    const [now, last] = model.seasons;
    const [year, level] = (localStorage.getItem('forja-temporada') ?? '0:0').split(':').map(Number) as [number, number];
    if (year === now!.year && now!.level <= level) return;
    localStorage.setItem('forja-temporada', `${now!.year}:${now!.level}`);
    const say = (text: string) => setNotice({ text, error: false, keep: true });
    if (year === now!.year) {
      const rank = RANKS[rankOf(now!.level)]!;
      say(`¡Subes al nivel ${now!.level}!${rank.level > level ? ` Nuevo rango: ${rank.name}. ${rank.gear}.` : ''}`);
    } else if (year && last?.xp) {
      say(`Empieza la temporada ${now!.year} desde el nivel 1. En ${last.year} llegaste al ${last.level}, ${RANKS[rankOf(last.level)]!.name}.`);
    }
  }, [state, demo, model.seasons]);

  const go = (v: 'panel' | 'ajustes') => { setView(v); history.replaceState(null, '', v === 'ajustes' ? '#ajustes' : '/'); scrollTo(0, 0); };
  const connected = state?.hevy.connected || state?.strava.connected;
  const syncAll = async () => {
    if (state?.hevy.connected && !(await call('POST', '/api/sync/hevy'))) return;
    if (state?.strava.connected) await call('POST', '/api/sync/strava');
  };

  const synced = ([['strava', 'Strava', state?.strava.lastSync], ['hevy', 'Hevy', state?.hevy.lastSync]] as const).filter(([, , at]) => !!at);
  const lastSync = synced.map(([, , at]) => at!).sort().at(-1);
  const syncing = busy?.includes('sync');

  return (
    <div className="app">
      <header className="top">
        <h1>Forja</h1>
        <nav aria-label="Secciones">
          <button aria-current={view === 'panel' ? 'page' : undefined} onClick={() => go('panel')}>Panel</button>
          <button aria-current={view === 'ajustes' ? 'page' : undefined} onClick={() => go('ajustes')}>Ajustes</button>
        </nav>
        {demo && <p className="demo"><b>Datos de ejemplo.</b> {view === 'panel' && <button className="link" onClick={() => go('ajustes')}>Traer mis entrenos</button>}</p>}
        {connected && (
          <button className={syncing ? 'sync busy' : 'sync'} disabled={!!busy} onClick={syncAll} aria-label={syncing ? 'Sincronizando' : `Sincronizar.${lastSync ? ` Última vez: ${clock(lastSync)}` : ''}`}
            data-tip={lastSync ? `Sincronizar ahora. Última vez: ${synced.map(([, name, at]) => `${name} ${clock(at!)}`).join(', ')}` : undefined}>
            {synced.map(([id]) => <Brand key={id} id={id} />)}
            <span>{syncing ? 'Sincronizando…' : lastSync ? clock(lastSync) : 'Sincronizar'}</span>
            <Refresh />
          </button>
        )}
        {state && (
          <button className={model.next ? 'next' : 'next none'} aria-haspopup="dialog" data-tip={model.next ? `Próximo reto: ${model.next.name}. ${raceFacts(model.next)}` : undefined}
            onClick={() => { go('panel'); setOpen({ id: 'calendario', tab: 'retos' }); }}>
            <Flag />{model.next ? <><span className="cut">{model.next.name}</span><b>{countdown(model.next.daysLeft)}</b></> : <span>Añadir reto</span>}
          </button>
        )}
      </header>

      <main>
        {state && (view === 'ajustes'
          ? <SettingsView state={state} settings={settings} today={today} busy={busy} call={call} />
          : <Panel m={model} settings={settings} call={call} open={open} setOpen={setOpen} />)}
      </main>

      <div aria-live="polite">
        {notice && <Toast key={notice.text} notice={notice} onClose={() => setNotice(null)} />}
      </div>
      <TipLayer />
    </div>
  );
}

/** Es un popover para verse también por encima de una vista detalle abierta. */
function Toast({ notice, onClose }: { notice: Notice; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current!.showPopover(), []);
  return <div ref={ref} popover="manual" className={`toast ${notice.error ? 'error' : ''}`}>{notice.text}<button onClick={onClose} aria-label="Cerrar aviso">×</button></div>;
}
