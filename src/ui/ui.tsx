import { n0, n1 } from '../core/format.ts';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** Tarjeta del panel: toda ella abre el detalle; el botón del título es su acceso por teclado. */
export function Card({ area, title, aside, onOpen, children }: { area: string; title: string; aside?: ReactNode; onOpen: () => void; children: ReactNode }) {
  return (
    <section className="card" style={{ gridArea: area }} onClick={onOpen} aria-label={title}>
      <header>
        <h2><button aria-haspopup="dialog">{title}</button></h2>
        {aside && <div className="aside">{aside}</div>}
      </header>
      <div className="body">{children}</div>
    </section>
  );
}

/** Tarjeta fija, sin vista detalle. */
export function Box({ title, aside, className = '', children }: { title: string; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`card fixed ${className}`} aria-label={title}>
      <header><h2>{title}</h2>{aside && <div className="aside">{aside}</div>}</header>
      {children}
    </section>
  );
}

export function Detail({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (d.open) return;
    d.showModal(); // lleva el foco al botón de cerrar; si hay un formulario, mejor a su primer campo
    d.querySelector<HTMLElement>('[data-autofocus]')?.focus();
  }, []);
  // close() devuelve el foco a donde estaba; onClose no espera al evento, que puede llegar tarde
  // y cerrar otra vista abierta entretanto.
  const close = () => { ref.current!.close(); onClose(); };
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === ref.current) close(); }}>
      <div className="sheet">
        <header>
          <h2>{title}</h2>
          <button className="close" onClick={close} aria-label="Cerrar">×</button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

/**
 * Una sola ayuda flotante para toda la página: la muestra cualquier elemento con data-tip.
 * Es un popover para quedar por encima también de las vistas detalle.
 */
export function TipLayer() {
  const [tip, setTip] = useState<{ text: string; x: number; y: number; below: boolean } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const show = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>('[data-tip]');
      if (!el) return setTip(null);
      const r = el.getBoundingClientRect();
      const below = r.top < 110;
      setTip({ text: el.dataset.tip!, x: Math.min(innerWidth - 135, Math.max(135, r.left + r.width / 2)), y: below ? r.bottom + 8 : r.top - 8, below });
    };
    const hide = () => setTip(null);
    document.addEventListener('pointerover', show);
    document.addEventListener('focusin', show);
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', hide);
    document.addEventListener('click', hide, true);
    addEventListener('scroll', hide, true);
    return () => {
      document.removeEventListener('pointerover', show);
      document.removeEventListener('focusin', show);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('keydown', hide);
      document.removeEventListener('click', hide, true);
      removeEventListener('scroll', hide, true);
    };
  }, []);
  useLayoutEffect(() => {
    const el = ref.current!;
    if (el.matches(':popover-open')) el.hidePopover();
    if (tip) el.showPopover();
  }, [tip]);
  return <div ref={ref} popover="manual" role="tooltip" className={`tip ${tip?.below ? 'below' : ''}`} style={tip ? { left: tip.x, top: tip.y } : undefined}>{tip?.text}</div>;
}

/** Barra por tramos, como las de vida. `xp` es continua porque crece poco a poco. */
export function Bar({ value, max = 100, tone = 'plain', label }: { value: number; max?: number; tone?: 'plain' | 'xp' | 'done'; label: string }) {
  const pct = Math.min(100, max > 0 ? (value / max) * 100 : 0);
  return (
    <div className={`bar ${tone}`} role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(max, Math.round(value))}>
      <i style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Seg<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{text}</button>)}
    </div>
  );
}

export { n0, n1 };
export const plural = (n: number, one: string, many: string): string => `${n0(n)} ${n === 1 ? one : many}`;
export const countdown = (days: number): string => (days === 0 ? 'Es hoy' : days === 1 ? 'Mañana' : `${n0(days)} días`);
export const hours = (min: number): string => (min < 60 ? `${n0(min)} min` : `${Math.floor(Math.round(min) / 60)} h ${String(Math.round(min) % 60).padStart(2, '0')}`);

const utc = (date: string) => new Date(`${date}T00:00:00Z`);
const fmt = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('es-ES', { ...o, timeZone: 'UTC' });
const short = fmt({ day: 'numeric', month: 'short' });
const weekday = fmt({ weekday: 'short', day: 'numeric' });
const full = fmt({ day: 'numeric', month: 'short', year: 'numeric' });
const long = fmt({ weekday: 'long', day: 'numeric', month: 'long' });
const month = fmt({ month: 'long' });
export const shortDate = (d: string): string => short.format(utc(d));
export const weekdayDate = (d: string): string => weekday.format(utc(d)).replace(',', '');
export const fullDate = (d: string): string => full.format(utc(d));
export const longDate = (d: string): string => long.format(utc(d));
export const monthName = (y: number, m: number): string => month.format(new Date(Date.UTC(y, m - 1, 1)));
