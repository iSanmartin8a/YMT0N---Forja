import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppState } from '../core/api.ts';
import { localDate } from '../core/dates.ts';
import { mergeWorkouts } from '../core/dedupe.ts';
import { demoWorkouts } from '../core/demo.ts';
import { defaultSettings } from '../core/goals.ts';
import { RANKS, rankOf } from '../core/levels.ts';
import { buildModel } from '../core/model.ts';
import { EnterWithGoogle, Privacy } from './Account.tsx';
import { Brand } from './brands.tsx';
import { raceFacts } from './Challenges.tsx';
import { Panel, type Open } from './Panel.tsx';
import { Flag, Refresh } from './parts.tsx';
import { SettingsView } from './Settings.tsx';
import { countdown, plural, TipLayer } from './ui.tsx';

export type Call = (method: string, path: string, body?: unknown) => Promise<boolean>;
type View = 'panel' | 'ajustes' | 'privacidad';
type Notice = { text: string; error: boolean; keep?: boolean }; // keep: no lo borra la siguiente sincronización

const NOTICES: Record<string, Notice> = {
  'google-conectado': { text: 'Sesión iniciada.', error: false },
  'google-cancelado': { text: 'No se ha completado la entrada con Google. Inténtalo de nuevo.', error: true },
  'google-error': { text: 'Google no ha aceptado la entrada. Prueba otra vez en un rato.', error: true },
  'sin-sesion': { text: 'Tu sesión ha caducado. Entra otra vez para conectar tus cuentas.', error: true },
  'hevy-conectado': { text: 'Hevy conectado. Trayendo tus entrenos…', error: false },
  'hevy-cancelado': { text: 'No se ha completado la conexión con Hevy. Inténtalo de nuevo desde Ajustes.', error: true },
  'hevy-error': { text: 'Hevy no ha aceptado la conexión. Prueba más tarde o importa su CSV.', error: true },
  'strava-conectado': { text: 'Strava conectado. Trayendo tus actividades…', error: false },
  'strava-cancelado': { text: 'No se ha completado la conexión con Strava. Inténtalo de nuevo desde Ajustes.', error: true },
  'strava-sin-permiso': { text: 'Strava no ha dado permiso para leer tus actividades. Conecta otra vez y deja marcada esa casilla.', error: true },
  'strava-sin-configurar': { text: 'Guarda primero el Client ID y el Client Secret de Strava.', error: true },
  'strava-error': { text: 'Strava ha rechazado la conexión. Revisa el Client ID y el Client Secret.', error: true },
};
// En la web la aplicación de Strava es la de Forja: nadie tiene claves que revisar.
const WEB_NOTICES: Record<string, Notice> = {
  'strava-error': { text: 'Strava no ha aceptado la conexión. Puede que Forja haya llegado a su límite de personas: mientras tanto, importa tu CSV.', error: true },
};
const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;
const RESYNC = 30 * 60_000;
/** La hora si es de hoy; si no, también el día. */
const clock = (at: string) => {
  const d = new Date(at);
  const time = d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  return localDate(d) === localDate(new Date()) ? time : `${d.toLocaleDateString('es-ES', { day: 'numeric', month: 'short' })}, ${time}`;
};

export function App() {
  const [state, setState] = useState<AppState | null>(null);
  const [view, setView] = useState<View>(() => (location.pathname === '/privacidad' ? 'privacidad' : location.hash === '#ajustes' ? 'ajustes' : 'panel'));
  const [open, setOpen] = useState<Open>(null); // vista detalle
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [today, setToday] = useState(() => localDate(new Date()));
  const started = useRef(false);

  const web = state?.web; // solo en la versión con cuentas
  const visitor = !!web && !web.user;
  const lost = useRef('');
  const latest = useRef<AppState | null>(null);
  useEffect(() => {
    lost.current = state?.desktop ? 'Forja ha dejado de responder. Ciérrala y vuelve a abrirla.' : web ? 'No llego a Forja. Comprueba tu conexión y prueba otra vez.' : 'No llego al servidor de Forja. Comprueba que sigue abierto en la terminal.';
  }, [web, state?.desktop]);

  const call = useCallback<Call>(async (method, path, body) => {
    setBusy(path);
    try {
      const res = await fetch(path, {
        method, headers: { 'x-forja': '1', 'x-tz': TIME_ZONE, 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = (await res.json()) as AppState & { error?: string };
      if (!res.ok) {
        // La sesión o el permiso ya no valen: lo que se ve tiene que reflejarlo.
        if (res.status === 401 || res.status === 409) await fetch('/api/state').then(async (r) => r.ok && setState((await r.json()) as AppState)).catch(() => {});
        throw new Error(data.error ?? 'Algo ha fallado.');
      }
      setState(data);
      latest.current = data;
      setNotice((n) => (n?.keep && (!data.web || data.web.user) ? n : null)); // al salir de la cuenta no queda nada suyo
      return true;
    } catch (e) {
      const offline = e instanceof TypeError || e instanceof SyntaxError;
      setNotice({ text: offline ? lost.current : (e as Error).message, error: true });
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
      if (!res?.ok) return setNotice({ text: 'No llego al servidor de Forja. Comprueba que sigue en marcha y recarga la página.', error: true });
      const s = (await res.json()) as AppState;
      setState(s);
      const said = code && ((s.web && WEB_NOTICES[code]) || NOTICES[code]);
      if (said) setNotice(said);
      // En la web, mientras falte algo por conectar, se vuelve a donde están los botones.
      const missing = (['strava', 'hevy'] as const).some((id) => s.web?.connect[id] && !s[id].connected);
      if (missing && (/^(strava|hevy)-/.test(code ?? '') || (code === 'google-conectado' && !s.workouts.length))) setView('ajustes');
      const stale = (at: string | null) => !at || Date.now() - Date.parse(at) > RESYNC;
      if (s.hevy.connected && stale(s.hevy.lastSync) && !(await call('POST', '/api/sync/hevy'))) return;
      // En local, si el permiso no ha salido, el asistente está en Ajustes.
      if (!s.web && /^strava-/.test(code ?? '') && !s.strava.connected) setView('ajustes');
      if (!s.strava.connected || !stale(s.strava.lastSync) || !(await call('POST', '/api/sync/strava'))) return;
      if (code === 'strava-conectado') {
        const n = latest.current!.workouts.filter((w) => w.source === 'strava' && w.origin === 'api').length;
        setNotice({ text: n ? `Strava está conectado: ${plural(n, 'actividad', 'actividades')} en tu historial.` : 'Strava está conectado, pero no tiene ninguna actividad.', error: false });
      }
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

  // Si los datos de Strava han caducado, el nivel baja hasta que se vuelven a traer.
  const whole = !!state && !demo && !(state.strava.connected && !state.strava.lastSync);

  // Avisos de nivel y de año nuevo, solo con los datos completos.
  useEffect(() => {
    if (!whole) return;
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
  }, [whole, model.seasons]);

  const go = (v: 'panel' | 'ajustes') => { setView(v); history.replaceState(null, '', v === 'ajustes' ? '/#ajustes' : '/'); scrollTo(0, 0); };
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
        {demo && <p className="demo"><b>Datos de ejemplo.</b> {view === 'panel' && !visitor && <button className="link" onClick={() => go('ajustes')}>Traer mis entrenos</button>}</p>}
        {visitor && view !== 'ajustes' && <EnterWithGoogle />}
        {connected && (
          <button className={syncing ? 'sync busy' : 'sync'} disabled={!!busy} onClick={syncAll} aria-label={syncing ? 'Sincronizando' : `Sincronizar.${lastSync ? ` Última vez: ${clock(lastSync)}` : ''}`}
            data-tip={lastSync ? `Sincronizar ahora. Última vez: ${synced.map(([, name, at]) => `${name} ${clock(at!)}`).join(', ')}` : undefined}>
            {synced.map(([id]) => <Brand key={id} id={id} />)}
            <span>{syncing ? 'Sincronizando…' : lastSync ? clock(lastSync) : 'Sincronizar'}</span>
            <Refresh />
          </button>
        )}
        {state && !visitor && (
          <button className={model.next ? 'next' : 'next none'} aria-haspopup="dialog" data-tip={model.next ? `Próximo reto: ${model.next.name}. ${raceFacts(model.next)}` : undefined}
            onClick={() => { go('panel'); setOpen({ id: 'calendario', tab: 'retos' }); }}>
            <Flag />{model.next ? <><span className="cut">{model.next.name}</span><b>{countdown(model.next.daysLeft)}</b></> : <span>Añadir reto</span>}
          </button>
        )}
      </header>

      <main>
        {state && (view === 'ajustes'
          ? <SettingsView state={state} settings={settings} today={today} busy={busy} call={call} />
          : web && view === 'privacidad' ? <Privacy contact={web.contact} />
          : <Panel m={model} settings={settings} call={call} open={open} setOpen={setOpen} whole={whole} />)}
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
