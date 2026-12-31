import '@fontsource-variable/onest/index.css';
import '@fontsource/jersey-10/400.css';
import '../src/ui/style.css';
import './landing.css';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { GOAL_IDS, GOALS } from '../src/core/goals.ts';
import { RANKS } from '../src/core/levels.ts';
import { DEFAULT_LOOK } from '../src/core/look.ts';
import type { GoalId } from '../src/core/types.ts';
import { Brand } from '../src/ui/brands.tsx';
import { Portrait } from '../src/ui/parts.tsx';
import { Seg } from '../src/ui/ui.tsx';
import { DOWNLOADS } from './downloads.ts';

/** El personaje de verdad: el mismo dibujo que en la aplicación. */
function Evolution() {
  const [rank, setRank] = useState(5);
  const [goal, setGoal] = useState<GoalId>('hibrido');
  const { level, name, gear } = RANKS[rank]!;
  return (
    <div className="l-hero-pic">
      <div className="l-portrait"><Portrait goal={goal} rank={rank} streak={2 + rank * 2} look={DEFAULT_LOOK} /></div>
      <div className="l-rank" aria-live="polite">
        <p className="lv"><span>Nivel</span><strong>{level}</strong></p>
        <p><b>{name}</b><span className="muted">{gear}</span></p>
      </div>
      <label className="l-range"><span className="sr">Nivel del personaje</span>
        <input type="range" min={0} max={RANKS.length - 1} value={rank} aria-valuetext={`Nivel ${level}, ${name}`} onChange={(e) => setRank(e.target.valueAsNumber)} />
      </label>
      <Seg label="Objetivo" value={goal} options={GOAL_IDS.map((id) => [id, GOALS[id].label])} onChange={setGoal} />
    </div>
  );
}

function Landing() {
  return (
    <div className="land">
      <header className="l-top">
        <p className="l-brand">
          <a className="l-logo" href="#inicio">Forja</a>
          <a className="l-by" href="https://sanmartin8a.dev/" aria-label="Portfolio de @sanmartin8a">
            @sanmartin8a
            <svg viewBox="0 0 12 12" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M3 9 9 3M4 3h5v5" /></svg>
          </a>
        </p>
        <nav aria-label="Secciones"><a href="#panel">Panel</a><a href="#conectar">Conectar</a><a href="#descargar">Descargar</a></nav>
      </header>

      <main>
        <section className="l-hero" id="inicio">
          <div>
            <h1>Entrena tú. Sube de nivel tu personaje.</h1>
            <p className="l-lead">Forja lee tus entrenos de Hevy y Strava y los convierte en experiencia, atributos y misiones. Y te dice qué estás descuidando.</p>
            <p className="row"><a className="btn l-big" href="#descargar">Descargar Forja</a><a href="#panel">Probar el panel</a></p>
            <p className="muted">Para Mac y Windows. Sin cuenta: tus datos se quedan en tu ordenador.</p>
          </div>
          <Evolution />
        </section>

        <section id="panel" aria-labelledby="t-panel">
          <h2 id="t-panel">Todo tu año, en una pantalla</h2>
          <p className="l-lead">Este es el panel de verdad, con un historial inventado. Pulsa cualquier tarjeta para ver el detalle.</p>
          <iframe className="l-demo" src={`${import.meta.env.BASE_URL}demo.html`} title="Panel de ejemplo de Forja" loading="lazy" />
          <p className="l-demo-link"><a className="btn quiet" href={`${import.meta.env.BASE_URL}demo.html`}>Abrir el panel de ejemplo</a></p>
          <dl className="l-facts">
            <div><dt>Cien niveles, un año</dt><dd>El 1 de enero vuelves al nivel 1. Llegar al 100 está puesto para que casi nadie lo consiga.</dd></div>
            <div><dt>Seis atributos que suben y bajan</dt><dd>Fuerza, músculo, resistencia, equilibrio, constancia y recuperación, según tus últimas semanas.</dd></div>
            <div><dt>Tu objetivo manda</dt><dd>Híbrido, músculo, fuerza o resistencia. Cámbialo cuando quieras: lo ganado se queda.</dd></div>
            <div><dt>Carreras a la vista</dt><dd>Apunta tus retos en el calendario y verás los días que faltan.</dd></div>
          </dl>
        </section>

        <section id="conectar" aria-labelledby="t-conectar">
          <h2 id="t-conectar">Trae tus entrenos como prefieras</h2>
          <div className="l-ways">
            <div>
              <h3>Con un archivo</h3>
              <p>Exporta tu historial en CSV y suéltalo en Forja. No hace falta ninguna suscripción.</p>
              <p className="muted">Para añadir entrenos nuevos, importa otro archivo. Nada se duplica.</p>
            </div>
            <div>
              <h3>Conexión automática</h3>
              <p>Forja se actualiza al abrirla. Un asistente te guía la primera vez.</p>
              <ul>
                <li><Brand id="hevy" /><span><b>Hevy:</b> necesitas Hevy Pro y pegar una clave.</span></li>
                <li><Brand id="strava" /><span><b>Strava:</b> necesitas suscripción y crear tu propia aplicación en su web. Son unos minutos.</span></li>
              </ul>
            </div>
          </div>
        </section>

        <section id="descargar" aria-labelledby="t-descargar">
          <h2 id="t-descargar">Descarga Forja</h2>
          <ul className="l-downloads">
            {DOWNLOADS.map((d) => (
              <li key={d.id}>
                <div><b>{d.name}</b><span className="muted">{d.detail}</span></div>
                {d.url ? <a className="btn" href={d.url}>Descargar</a> : <span className="l-soon">Próximamente</span>}
              </li>
            ))}
          </ul>
          <details>
            <summary>Mi ordenador avisa al abrirla</summary>
            <p>La aplicación todavía no está firmada, así que el sistema no reconoce a su autor.</p>
            <p><b>En Mac:</b> intenta abrirla una vez, ve a Ajustes del Sistema → Privacidad y seguridad y pulsa «Abrir igualmente».</p>
            <p><b>En Windows:</b> pulsa «Más información» y después «Ejecutar de todas formas».</p>
          </details>
          <details>
            <summary>Qué pasa con mis datos</summary>
            <p>Forja no tiene servidores ni cuentas. Los entrenos se guardan en tu ordenador y las claves, cifradas por el sistema. La aplicación solo se comunica con Hevy y Strava, y solo si las conectas.</p>
            <p>Strava no permite conservar más de 7 días lo que se descarga con su conexión: Forja lo borra y lo vuelve a traer entero al abrirla.</p>
          </details>
        </section>
      </main>

      <footer className="muted">Forja es un proyecto independiente, sin relación con Hevy ni Strava. Sus nombres y logotipos son de sus dueños.</footer>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Landing />);
