// Cromo del año: se elige qué logro se destaca y se guarda como imagen para una historia.
import { useEffect, useMemo, useRef, useState } from 'react';
import { buildCard } from '../core/card.ts';
import { cardFonts, drawCard, STORY } from './card.ts';
import type { DetailProps } from './Hero.tsx';

export function CardDetail({ m, settings }: DetailProps) {
  const card = useMemo(() => buildCard(m, settings), [m, settings]);
  const [name, setName] = useState(settings.name);
  const [pick, setPick] = useState('');
  const [ready, setReady] = useState(false);
  const [said, setSaid] = useState('');
  const ref = useRef<HTMLCanvasElement>(null);
  const feat = card.feats.find((f) => f.id === pick) ?? card.feats[0];

  useEffect(() => { void cardFonts().finally(() => setReady(true)); }, []);
  useEffect(() => {
    if (!ready) return;
    drawCard(ref.current!.getContext('2d')!, card, name, feat, { goal: m.goal.goal, rank: m.rank, streak: m.streak.current, look: settings.look });
    setSaid('');
  }, [ready, card, name, feat, m, settings.look]);

  const image = () => new Promise<Blob>((ok, fail) => ref.current!.toBlob((b) => (b ? ok(b) : fail(new Error('sin imagen'))), 'image/png'));
  const save = async () => {
    const url = URL.createObjectURL(await image());
    const a = document.createElement('a');
    a.href = url;
    a.download = `Forja ${card.year}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': image() })]);
      setSaid('Imagen copiada.');
    } catch {
      setSaid('No se ha podido copiar. Usa «Guardar imagen».');
    }
  };

  return (
    <div className="year-card">
      <canvas ref={ref} {...STORY} role="img" aria-label={[
        `Cromo de ${name.trim() || card.heroClass} en ${card.year}: nivel ${card.level}, ${card.rank}`, feat?.title, ...card.stats.map((s) => `${s.value} ${s.label}`),
      ].filter(Boolean).join('. ')} />
      <div>
        <label>Nombre en el cromo<input type="text" maxLength={40} value={name} placeholder={card.heroClass} onChange={(e) => setName(e.target.value)} /></label>
        {card.feats.length > 0 && (
          <fieldset className="feats">
            <legend>Qué quieres destacar</legend>
            {card.feats.map((f) => (
              <label key={f.id}>
                <input type="radio" name="logro" checked={f === feat} onChange={() => setPick(f.id)} />
                <span>{f.title}<small>{f.note}</small></span>
              </label>
            ))}
          </fieldset>
        )}
        <div className="actions">
          <button className="btn" disabled={!ready} onClick={() => void save()}>Guardar imagen</button>
          <button className="btn quiet" disabled={!ready} onClick={() => void copy()}>Copiar</button>
        </div>
        <p className="muted" aria-live="polite">{said || 'Tiene el tamaño de una historia de Instagram. Pásala al móvil y súbela desde ahí. Puedes sacarla hasta el 31 de diciembre.'}</p>
      </div>
    </div>
  );
}
