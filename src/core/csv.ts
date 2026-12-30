import { instant } from './dates.ts';
import { plain } from './muscles.ts';

/** CSV con comillas, saltos de línea dentro de campos y separador por coma o punto y coma. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const head = src.slice(0, src.search(/\r?\n|$/));
  const sep = (head.match(/;/g)?.length ?? 0) > (head.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch !== '"') field += ch;
      else if (src[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

export function parseNumber(raw: string | undefined): number | null {
  let s = (raw ?? '').trim();
  if (!s) return null;
  const comma = s.lastIndexOf(',');
  const dot = s.lastIndexOf('.');
  if (comma > dot) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const MONTHS: Record<string, number> = {
  jan: 0, ene: 0, feb: 1, mar: 2, apr: 3, abr: 3, may: 4, jun: 5, jul: 6,
  aug: 7, ago: 7, sep: 8, set: 8, oct: 9, nov: 10, dec: 11, dic: 11,
};

/** Fechas de las exportaciones: ISO, «28 Mar 2025, 17:29» y «Mar 28, 2025, 5:29:11 PM», en la hora de esa zona. */
export function parseDate(raw: string | undefined, tz?: string): Date | null {
  const s = plain((raw ?? '').replace(/[\u00a0\u202f]/g, ' '));
  const build = (y: number, mo: number, d: number, h: number, mi: number, se: number) => {
    const date = instant(tz, y, mo, d, h, mi, se);
    return Number.isNaN(date.getTime()) ? null : date;
  };
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[t ](\d{2}):(\d{2})(?::(\d{2}))?)?/.exec(s);
  if (iso) {
    if (/(z|[+-]\d{2}:?\d{2})$/.test(s) && iso[4]) return new Date(raw!.trim());
    return build(+iso[1]!, +iso[2]! - 1, +iso[3]!, +(iso[4] ?? 0), +(iso[5] ?? 0), +(iso[6] ?? 0));
  }
  const time = String.raw`,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(a|p)?`;
  const dmy = new RegExp(String.raw`^(\d{1,2})\s+(?:de\s+)?([a-z]+)\.?\s+(?:de\s+)?(\d{4})` + time).exec(s);
  const mdy = new RegExp(String.raw`^([a-z]+)\.?\s+(\d{1,2}),?\s+(\d{4})` + time).exec(s);
  const m = dmy ?? mdy;
  if (!m) return null;
  const month = MONTHS[(dmy ? m[2]! : m[1]!).slice(0, 3)];
  if (month === undefined) return null;
  let h = +m[4]!;
  if (m[7]) h = (h % 12) + (m[7] === 'p' ? 12 : 0);
  return build(+m[3]!, month, +(dmy ? m[1]! : m[2]!), h, +m[5]!, +(m[6] ?? 0));
}
