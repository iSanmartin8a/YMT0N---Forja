// Vista detalle del personaje: atributos, niveles por temporada y aspecto.
import { useEffect, useRef, useState } from 'react';
import { MAX_LEVEL, RANKS, rankOf, xpForLevel } from '../core/levels.ts';
import { CLOTHS, HAIR_COLORS, HAIRS, SKINS, type Look } from '../core/look.ts';
import type { Model } from '../core/model.ts';
import type { Settings } from '../core/types.ts';
import type { Call } from './App.tsx';
import { Portrait, XpBar, xpLeft } from './parts.tsx';
import { clothColor, hairColor, skinColor } from './scene.ts';
import { Bar, n0, Seg } from './ui.tsx';

export type DetailProps = { m: Model; settings: Settings; call: Call; tab?: 'aspecto' | 'retos' | 'km' };
type HeroTab = 'atributos' | 'niveles' | 'aspecto';
type Draft = Pick<Settings, 'name' | 'look'>;
type Edit = (change: { name?: string; look?: Partial<Look> }) => void;

const TOP_XP = Array.from({ length: MAX_LEVEL - 1 }, (_, i) => xpForLevel(i + 1)).reduce((a, b) => a + b);
const entries = <K extends string>(o: Record<K, string>) => Object.entries(o) as [K, string][];

/** Guarda solo, medio segundo después del último cambio o al cerrar. */
function useDraft(settings: Settings, call: Call) {
  const [draft, setDraft] = useState<Draft>({ name: settings.name, look: settings.look });
  const latest = useRef({ draft, settings, call });
  latest.current = { draft, settings, call };
  const timer = useRef(0);
  const flush = () => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = 0;
    const l = latest.current;
    void l.call('PUT', '/api/settings', { ...l.settings, look: l.draft.look, name: l.draft.name.trim() } satisfies Settings);
  };
  useEffect(() => flush, []);
  const edit: Edit = (change) => {
    setDraft((d) => ({ name: change.name ?? d.name, look: { ...d.look, ...change.look } }));
    clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 500);
  };
  return [draft, edit] as const;
}

export function HeroDetail({ m, settings, call, tab: first }: DetailProps) {
  const [tab, setTab] = useState<HeroTab>(first === 'aspecto' ? 'aspecto' : 'atributos');
  const [trying, setTrying] = useState<number | null>(null); // rango que se está probando
  const [draft, edit] = useDraft(settings, call);
  const shown = tab === 'niveles' && trying !== null ? trying : m.rank;

  return (
    <div className="split hero-detail">
      <div>
        <Portrait goal={m.goal.goal} rank={shown} streak={m.streak.current} look={draft.look} />
        {shown === m.rank ? (
          <>
            <p className="lv"><span>Nivel</span><strong>{m.level}</strong><span>{RANKS[m.rank]!.name}</span></p>
            <XpBar m={m} />
            <p className="muted">{xpLeft(m)} Llevas {n0(m.xp)} en {m.seasons[0]!.year}.</p>
          </>
        ) : (
          <>
            <p className="lv"><span>Nivel</span><strong>{RANKS[shown]!.level}</strong><span>{RANKS[shown]!.name}</span></p>
            <p className="muted">{shown > m.rank ? 'Así irás cuando llegues.' : 'Así ibas en ese nivel.'}</p>
          </>
        )}
      </div>
      <div>
        <div className="tools"><Seg label="Apartado" value={tab} options={[['atributos', 'Atributos'], ['niveles', 'Niveles'], ['aspecto', 'Aspecto']]} onChange={setTab} /></div>
        {tab === 'atributos' && (
          <ul className="attrs long">
            {m.attributes.map((a) => (
              <li key={a.id}><span>{a.label}</span><Bar value={a.value ?? 0} label={a.label} /><b>{a.value ?? '–'}</b><p className="muted">{a.value === null ? 'Faltan datos para calcularlo.' : a.why}</p></li>
            ))}
          </ul>
        )}
        {tab === 'niveles' && <Levels m={m} shown={shown} onTry={setTrying} />}
        {tab === 'aspecto' && <Editor m={m} draft={draft} edit={edit} />}
      </div>
    </div>
  );
}

function Levels({ m, shown, onTry }: { m: Model; shown: number; onTry: (rank: number) => void }) {
  const seasons = m.seasons.slice(0, 14).toReversed();
  const best = Math.max(...seasons.map((s) => s.level));
  return (
    <div className="levels">
      <p className="muted">
        Cada 1 de enero vuelves al nivel 1 y el año que acaba se queda guardado. Llegar al {MAX_LEVEL} pide {n0(TOP_XP)} XP en un solo año.
        {m.lastSeasonLevel !== null && m.lastSeasonLevel > 1 && ` El año pasado, a estas alturas, ibas por el nivel ${m.lastSeasonLevel}.`}
      </p>
      <ol className="ranks">
        {RANKS.map((r, i) => (
          <li key={r.name}>
            <button className={i <= m.rank ? 'on' : ''} aria-pressed={i === shown} onClick={() => onTry(i)}>
              <b>{r.level}</b><span>{r.name}</span><small>{r.gear}</small>
            </button>
          </li>
        ))}
      </ol>
      {seasons.length > 1 && (
        <ul className="seasons" aria-label="Nivel alcanzado cada año">
          {seasons.map((s, i) => {
            const tip = `${s.year}: nivel ${s.level}, ${RANKS[rankOf(s.level)]!.name}, ${n0(s.xp)} XP`;
            return (
              <li key={s.year} className={i === seasons.length - 1 ? 'now' : ''} data-tip={tip} aria-label={tip}>
                <b>{s.xp ? s.level : ''}</b><i style={{ height: `calc(${s.xp ? s.level / best : 0} * var(--bars))` }} /><span>{String(s.year).slice(2)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function Editor({ m, draft, edit }: { m: Model; draft: Draft; edit: Edit }) {
  const { look } = draft;
  const set = (change: Partial<Look>) => edit({ look: change });
  return (
    <div className="editor">
      <label><span>Nombre</span><input type="text" maxLength={40} value={draft.name} placeholder="Tu personaje" onChange={(e) => edit({ name: e.target.value })} /></label>
      <div><span>Piel</span><Swatches label="Piel" value={look.skin} options={entries(SKINS)} color={skinColor} onChange={(skin) => set({ skin })} /></div>
      <div><span>Peinado</span><Seg label="Peinado" value={look.hair} options={entries(HAIRS)} onChange={(hair) => set({ hair })} /></div>
      <div><span>Color de pelo</span><Swatches label="Color de pelo" value={look.hairColor} options={entries(HAIR_COLORS)} color={hairColor} onChange={(c) => set({ hairColor: c })} /></div>
      <div><span>Barba</span><Seg label="Barba" value={look.beard ? 'si' : 'no'} options={[['no', 'No'], ['si', 'Sí']]} onChange={(v) => set({ beard: v === 'si' })} /></div>
      <div><span>Ropa</span><Swatches label="Ropa" value={look.cloth} options={entries(CLOTHS)} color={(id) => clothColor(id, m.goal.goal)} onChange={(cloth) => set({ cloth })} /></div>
      <div><span>Cinta o casco</span><Seg label="Cinta o casco" value={look.headgear ? 'si' : 'no'} options={[['si', 'A la vista'], ['no', 'Oculto']]} onChange={(v) => set({ headgear: v === 'si' })} /></div>
      <p className="muted">Se guarda solo. El arma depende de tu objetivo; el resto del equipo, de tu nivel; y la hoguera, de tu racha.</p>
    </div>
  );
}

function Swatches<T extends string>({ label, value, options, color, onChange }: { label: string; value: T; options: [T, string][]; color: (id: T) => string; onChange: (v: T) => void }) {
  return (
    <div className="swatches" role="group" aria-label={label}>
      {options.map(([id, name]) => (
        <button key={id} aria-pressed={value === id} aria-label={name} data-tip={name} className={id === 'objetivo' ? 'auto' : ''} style={{ background: color(id) }} onClick={() => onChange(id)} />
      ))}
    </div>
  );
}
