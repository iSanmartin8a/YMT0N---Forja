import { useState, type FormEvent, type ReactNode } from 'react';
import type { AppState } from '../core/api.ts';
import type { Call } from './App.tsx';
import { Detail } from './ui.tsx';

type Props = { state: AppState; busy: string | null; call: Call; onClose: () => void };

const Out = ({ to, children }: { to: string; children: ReactNode }) => <a className="btn quiet" href={to} target="_blank" rel="noreferrer">{children}</a>;

/** Un valor que hay que llevar a otra página, con su botón de copiar. */
function Copy({ label, value }: { label: string; value: string }) {
  const [done, setDone] = useState(false);
  const copy = () => navigator.clipboard.writeText(value).then(() => { setDone(true); setTimeout(() => setDone(false), 2000); }, () => {});
  return (
    <li><span>{label}</span><code>{value}</code>
      <button type="button" className="link" onClick={copy} aria-label={`Copiar ${value}`}><span aria-live="polite">{done ? 'Copiado' : 'Copiar'}</span></button>
    </li>
  );
}

export function HevyWizard({ busy, call, onClose }: Props) {
  const [apiKey, setKey] = useState('');
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (await call('PUT', '/api/hevy', { apiKey })) { onClose(); await call('POST', '/api/sync/hevy'); }
  };
  return (
    <Detail title="Conectar Hevy" onClose={onClose}>
      <form className="wizard" onSubmit={save}>
        <p>Necesitas <b>Hevy Pro</b>. Si no lo tienes, cierra esta ventana e importa el CSV: verás los mismos entrenos.</p>
        <ol>
          <li><h3>Crea tu clave</h3><p>Entra con tu cuenta de Hevy, crea una clave y cópiala.</p><Out to="https://developers.hevy.com/api-key">Abrir la página de Hevy</Out></li>
          <li><h3>Pégala aquí</h3>
            <label>Clave de API de Hevy<input type="password" autoComplete="off" required value={apiKey} onChange={(e) => setKey(e.target.value)} /></label>
          </li>
        </ol>
        <p className="muted">La clave se queda en este ordenador. Forja solo lee tus entrenos: no cambia nada en Hevy.</p>
        <p className="row end"><button className="btn" disabled={!!busy}>{busy ? 'Comprobando…' : 'Comprobar y conectar'}</button></p>
      </form>
    </Detail>
  );
}

const STEPS = ['Crear la aplicación', 'Pegar las claves', 'Dar permiso'];

export function StravaWizard({ state, busy, call, onClose }: Props) {
  const [step, setStep] = useState(state.strava.configured ? 2 : 0);
  const [clientId, setId] = useState('');
  const [clientSecret, setSecret] = useState('');
  const [opened, setOpened] = useState(false);
  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (await call('PUT', '/api/strava', { clientId, clientSecret })) setStep(2);
  };
  return (
    <Detail title="Conectar Strava" onClose={onClose}>
      <div className="wizard">
        <ol className="progress" aria-label="Pasos">
          {STEPS.map((s, i) => <li key={s} className={i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}><b>{i + 1}</b>{s}</li>)}
        </ol>

        {step === 0 && (
          <>
            <p>Strava pide que cada persona cree su propia «aplicación». Es un formulario corto, se hace una vez y nadie más la ve. Necesitas <b>suscripción a Strava</b>; si no la tienes, importa el CSV.</p>
            <Out to="https://www.strava.com/settings/api">Abrir la página de Strava</Out>
            <p>Rellena el formulario con estos valores. En lo demás, elige lo que quieras; si te pide un icono, sirve cualquier imagen.</p>
            <ul className="copies">
              <Copy label="Nombre de la aplicación" value="Mi panel de entrenos" />
              <Copy label="Sitio web" value="http://localhost" />
              <Copy label="Dominio de devolución de llamada" value="localhost" />
            </ul>
            <p className="muted">¿Ya tenías una aplicación en Strava? Puedes usarla si su dominio de devolución de llamada es <code>localhost</code>.</p>
            <p className="row end"><button className="btn" onClick={() => setStep(1)}>Ya la he creado</button></p>
          </>
        )}

        {step === 1 && (
          <form onSubmit={save}>
            <p>En esa misma página de Strava verás el <b>ID de cliente</b> y el <b>secreto del cliente</b>. No copies los tokens de acceso o de actualización: no hacen falta.</p>
            <label>ID de cliente (Client ID)<input inputMode="numeric" pattern="\s*[0-9]+\s*" title="Es un número" autoComplete="off" required value={clientId} onChange={(e) => setId(e.target.value)} /></label>
            <label>Secreto del cliente (Client Secret)<input type="password" autoComplete="off" required value={clientSecret} onChange={(e) => setSecret(e.target.value)} /></label>
            <p className="muted">Se quedan en este ordenador.</p>
            <p className="row end"><button type="button" className="btn quiet" onClick={() => setStep(0)}>Atrás</button><button className="btn" disabled={!!busy}>Guardar y seguir</button></p>
          </form>
        )}

        {step === 2 && (
          <>
            <p>Falta que Strava te pregunte si dejas leer tus actividades. Deja marcadas las casillas y pulsa <b>Autorizar</b>.{state.desktop && ' Se abre en tu navegador; al terminar, Forja se actualiza sola.'}</p>
            <p className="row"><a className="btn connect strava" href="/api/strava/connect" onClick={() => setOpened(true)}>Dar permiso en Strava</a></p>
            <div role="status">{opened && state.desktop && <p>Esperando tu respuesta en el navegador…</p>}</div>
            <p className="muted">Strava no deja conservar sus datos más de 7 días. Forja los vuelve a descargar enteros al abrirla, así que no pierdes tu historial.</p>
            <p className="row end"><button className="btn quiet" onClick={() => setStep(1)}>Cambiar las claves</button></p>
          </>
        )}
      </div>
    </Detail>
  );
}
