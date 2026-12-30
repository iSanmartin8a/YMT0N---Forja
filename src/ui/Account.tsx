import { useState } from 'react';
import type { AppState } from '../core/api.ts';
import type { Call } from './App.tsx';
import { Brand } from './brands.tsx';
import { Box } from './ui.tsx';
import { HevyWizard, StravaWizard } from './Wizard.tsx';

type Props = { state: AppState; busy: string | null; call: Call };
const NAMES = { strava: 'Strava', hevy: 'Hevy' } as const;

export const when = (iso: string | null) =>
  iso ? `Sincronizado el ${new Date(iso).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'Sin sincronizar';

export const EnterWithGoogle = () => <a className="btn" href="/api/google/connect">Entrar con Google</a>;

/** Lo que ve quien aún no ha entrado. */
export function VisitorBox({ state }: { state: AppState }) {
  const { strava, hevy } = state.web!.connect;
  const sources = [strava && 'Strava', hevy && 'Hevy'].filter(Boolean).join(' y ');
  return (
    <Box title="Hazlo tuyo">
      <p>Ahora ves un historial de ejemplo. Para verlo con tus entrenos:</p>
      <ol className="steps">
        <li>Entra con tu cuenta de Google.</li>
        <li>{sources ? `Conecta ${sources} con un botón, o sube el archivo que exportan.` : 'Sube el archivo que exportan Strava y Hevy.'}</li>
        <li>Elige tu objetivo y empieza a subir de nivel.</li>
      </ol>
      <p className="row"><EnterWithGoogle /><a href="/privacidad">Qué se guarda de ti</a></p>
    </Box>
  );
}

const NEEDS = { strava: 'Requiere suscripción', hevy: 'Requiere Hevy Pro' } as const;

/** En la web, un botón que lleva a cada servicio; en local, un asistente para poner las claves propias. */
export function ConnectionsBox({ state, busy, call }: Props) {
  const [wizard, setWizard] = useState<'strava' | 'hevy' | null>(null);
  const Wizard = wizard === 'strava' ? StravaWizard : HevyWizard;
  return (
    <Box title="Conexiones">
      <ul className="connections">
        {(['strava', 'hevy'] as const).map((id) => {
          const { connected, lastSync } = state[id];
          const syncing = busy === `/api/sync/${id}`;
          return (
            <li key={id}>
              <Brand id={id} />
              <div><b>{NAMES[id]}</b><span className="muted">{connected ? when(lastSync) : !state.web ? (id === 'strava' && state.strava.configured ? 'Falta dar permiso en Strava' : NEEDS[id]) : state.web.connect[id] ? 'Sin conectar' : 'Todavía no disponible: importa su CSV'}</span></div>
              {connected ? (
                <span className="row">
                  <button className="link" disabled={!!busy} onClick={() => call('DELETE', `/api/${id}`)}>Desconectar</button>
                  <button className="btn quiet" disabled={!!busy} onClick={() => call('POST', `/api/sync/${id}`)}>{syncing ? 'Sincronizando…' : 'Sincronizar'}</button>
                </span>
              ) : !state.web ? <button className={`btn connect ${id}`} disabled={!!busy} onClick={() => setWizard(id)}>Conectar {NAMES[id]}</button>
                : state.web.connect[id] && <a className={`btn connect ${id}`} href={`/api/${id}/connect`}>Conectar {NAMES[id]}</a>}
            </li>
          );
        })}
      </ul>
      {wizard && <Wizard state={state} busy={busy} call={call} onClose={() => setWizard(null)} />}
    </Box>
  );
}

export function AccountBox({ state, busy, call }: Props) {
  const [sure, setSure] = useState(false);
  const leave = async (method: string, path: string) => { if (await call(method, path)) localStorage.clear(); };
  return (
    <Box title="Cuenta" aside={<span className="muted cut">{state.web!.user}</span>}>
      {sure ? (
        <>
          <p>Se borra todo lo que Forja guarda de ti y no se puede deshacer. En Strava y Hevy no cambia nada.</p>
          <p className="row">
            <button className="btn danger" disabled={!!busy} onClick={() => leave('DELETE', '/api/account')}>Borrar mi cuenta</button>
            <button className="btn quiet" disabled={!!busy} onClick={() => setSure(false)}>Cancelar</button>
          </p>
        </>
      ) : (
        <p className="row">
          <button className="btn quiet" disabled={!!busy} onClick={() => leave('POST', '/api/logout')}>Cerrar sesión</button>
          <button className="link" disabled={!!busy} onClick={() => setSure(true)}>Borrar cuenta</button>
          <a href="/privacidad">Privacidad</a>
        </p>
      )}
    </Box>
  );
}

export function Privacy({ contact }: { contact: string | null }) {
  return (
    <article className="card fixed privacy">
      <h2>Privacidad</h2>
      <p>Forja solo usa tus datos para enseñarte tu propio panel. No hay anuncios ni analítica, no se venden ni se comparten, y no se pasan a ninguna inteligencia artificial. Nadie más puede ver tu panel.</p>
      <h3>Qué se guarda</h3>
      <ul>
        <li><b>De Google:</b> tu correo y un identificador, para reconocerte al entrar. Forja nunca ve tu contraseña.</li>
        <li><b>De Strava, si la conectas:</b> nombre, deporte, fecha, duración, distancia, desnivel y pulso medio de tus actividades. Se borran a los 7 días como máximo y se vuelven a traer cuando entras.</li>
        <li><b>De Hevy, si la conectas:</b> tus entrenos con ejercicios, series, pesos y repeticiones, mientras siga conectada.</li>
        <li><b>De los archivos que subas:</b> los mismos datos de entreno, hasta que los quites.</li>
        <li><b>De ti:</b> el nombre y aspecto del personaje, tus objetivos y tus retos.</li>
      </ul>
      <p>Todo está en una base de datos alojada en Supabase, y los permisos de Strava y Hevy van cifrados. Forja solo lee: no publica ni cambia nada en tus cuentas.</p>
      <h3>Cómo borrarlo</h3>
      <ul>
        <li><b>Desconectar</b> Strava o Hevy en Ajustes borra lo que llegó por ahí. En Strava retira también el permiso; en Hevy puedes quitarlo en los ajustes de tu perfil, en «Apps and AI plugins».</li>
        <li><b>Borrar cuenta</b> elimina todo al momento.</li>
      </ul>
      <h3>Cookies</h3>
      <p>Solo las necesarias para mantener tu sesión abierta y completar las conexiones.</p>
      {contact && <p>Para cualquier duda o petición sobre tus datos: {contact}.</p>}
      <p><a href="/">Volver al panel</a></p>
    </article>
  );
}
