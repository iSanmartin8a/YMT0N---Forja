// Dibuja el cromo del año en 1080 × 1920, la medida de una historia de Instagram.
// Lo importante queda lejos de los bordes de arriba y abajo, que tapa la propia aplicación.
import type { Feat, YearCard } from '../core/card.ts';
import { n0 } from '../core/format.ts';
import { clothTones, draw, H as SCENE_H, W as SCENE_W, type SceneState } from './scene.ts';

export const STORY = { width: 1080, height: 1920 };
const NAVY = '#0b0f24';
const PANEL = '#131936';
const INK = '#eef0ff';
const SOFT = '#aab3dd';
const GOLD = '#f2c14e';
const DARK = '#17122b';

const pixel = (size: number) => `400 ${size}px "Jersey 10"`;
const text = (size: number, weight = 500) => `${weight} ${size}px "Onest Variable"`;

/** Rectángulo con las esquinas en escalera, como las tarjetas del panel. */
function notched(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, step: number) {
  c.fillRect(x + step * 2, y, w - step * 4, h);
  c.fillRect(x + step, y + step, w - step * 2, h - step * 2);
  c.fillRect(x, y + step * 2, w, h - step * 4);
}

/** El tamaño más grande que cabe en ese ancho. */
function fit(c: CanvasRenderingContext2D, s: string, font: (size: number) => string, max: number, min: number, width: number): number {
  let size = max;
  for (c.font = font(size); size > min && c.measureText(s).width > width; c.font = font(size)) size -= 2;
  return size;
}

/** Parte en líneas; si no cabe, la última acaba en puntos suspensivos. */
function wrap(c: CanvasRenderingContext2D, s: string, width: number, max: number): string[] {
  const lines = [''];
  for (const word of s.split(' ')) {
    const next = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
    if (!lines.at(-1) || c.measureText(next).width <= width) lines[lines.length - 1] = next;
    else lines.push(word);
  }
  const cut = lines.length > max;
  return lines.slice(0, max).map((line, i) => {
    if (c.measureText(line).width <= width && !(cut && i === max - 1)) return line;
    let end = line;
    while (end && c.measureText(`${end}…`).width > width) end = end.slice(0, -1);
    return `${end.trimEnd()}…`;
  });
}

/** Las letras tienen que estar cargadas antes de pintar: en un lienzo no se cambian solas. */
export const cardFonts = (): Promise<unknown> => Promise.all([pixel(40), text(40), text(40, 700)].map((f) => document.fonts.load(f, 'Áñ 0')));

export function drawCard(c: CanvasRenderingContext2D, card: YearCard, name: string, feat: Feat | undefined, scene: SceneState): void {
  const [light, mid, dark] = clothTones(scene.goal, scene.look);
  const { width, height } = STORY;
  const put = (s: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left') => {
    c.font = font; c.fillStyle = color; c.textAlign = align; c.fillText(s, x, y);
  };
  c.imageSmoothingEnabled = false;
  c.textBaseline = 'alphabetic';

  // Fondo del color de la ropa, con una trama que se cierra hacia abajo.
  c.fillStyle = mid;
  c.fillRect(0, 0, width, height);
  c.fillStyle = dark;
  const cell = 20;
  for (let y = 0; y < height; y += cell) for (let x = 0; x < width; x += cell) {
    const i = x / cell, j = y / cell;
    if (((i * 7 + j * 3) % 16) / 16 < (y / height) * 1.1 - 0.15) c.fillRect(x, y, cell, cell);
  }

  // Cromo: sombra, borde blanco e interior.
  const X = 80, Y = 210, W = 920, H = 1430, B = 24;
  c.fillStyle = NAVY;
  notched(c, X + 16, Y + 16, W, H, 12);
  c.fillStyle = '#ffffff';
  notched(c, X, Y, W, H, 12);
  const x = X + B, y = Y + B, w = W - B * 2;
  const right = x + w - 36;
  const left = x + 36;
  c.fillStyle = PANEL;
  c.fillRect(x, y, w, H - B * 2);

  // Escena: rayos en píxeles gordos y el personaje encima.
  const pale = `color-mix(in srgb, ${light}, #fff 28%)`; // más claro que la ropa, para que no se confundan
  const k = 14, artH = SCENE_H * k;
  c.save();
  c.beginPath();
  c.rect(x, y, w, artH);
  c.clip();
  for (let py = 0; py < artH; py += k) for (let px = 0; px < w; px += k) {
    const angle = Math.atan2(py - artH * 0.55, px - w / 2);
    c.fillStyle = Math.floor(((angle + Math.PI) / Math.PI) * 10) % 2 ? light : pale;
    c.fillRect(x + px, y + py, k, k);
  }
  const art = document.createElement('canvas');
  art.width = SCENE_W;
  art.height = SCENE_H;
  draw(art.getContext('2d')!, scene, 2, false);
  c.fillStyle = NAVY;
  c.fillRect(x, y + artH - k * 4, w, k * 4);
  c.drawImage(art, x + (w - SCENE_W * k) / 2, y, SCENE_W * k, artH);
  c.restore();

  // Nivel y año, en chapas pegadas a las esquinas de la escena.
  c.fillStyle = NAVY;
  c.font = pixel(150);
  const levelW = Math.max(150, c.measureText(String(card.level)).width) + 48;
  c.fillRect(x, y, levelW, 172);
  put('Nivel', x + levelW / 2, y + 42, text(32, 700), SOFT, 'center');
  put(String(card.level), x + levelW / 2, y + 150, pixel(150), GOLD, 'center');
  c.fillStyle = NAVY;
  c.fillRect(x + w - 190, y, 190, 92);
  put(String(card.year), x + w - 95, y + 70, pixel(88), INK, 'center');

  // Nombre, clase y experiencia.
  let line = y + artH + 92;
  const who = name.trim() || card.heroClass;
  const size = fit(c, who, pixel, 112, 64, right - left);
  put(wrap(c, who, right - left, 1)[0]!, left, line, pixel(size), INK);
  line += 52;
  put(name.trim() ? `${card.heroClass} · ${card.rank}` : card.rank, left, line, text(34), SOFT);
  put(`${n0(card.xp)} XP`, right, line, text(34, 700), GOLD, 'right');

  // Logro destacado.
  const boxY = line + 36;
  const boxH = 390;
  if (feat) {
    c.fillStyle = GOLD;
    notched(c, x + 20, boxY, w - 40, boxH, 8);
    const inner = w - 40 - 56;
    const bx = x + 48;
    let big = 92;
    let lines: string[] = [];
    for (; big >= 56; big -= 4) {
      c.font = pixel(big);
      lines = wrap(c, feat.title, inner, 9);
      if (lines.length <= 2 && lines.every((l) => c.measureText(l).width <= inner)) break;
    }
    if (big < 56) lines = wrap(c, feat.title, inner, 2);
    const used = lines.length * big * 0.86 + (feat.months ? 128 : 0) + 40;
    let ty = boxY + (boxH - used) / 2 + big * 0.68;
    for (const l of lines) { put(l, bx, ty, pixel(Math.max(56, big)), DARK); ty += big * 0.86; }
    if (feat.months) {
      const gap = 8;
      const cw = (inner - gap * 11) / 12;
      ty -= big * 0.86 - 24;
      feat.months.forEach((mo, i) => {
        const cx = bx + i * (cw + gap);
        c.fillStyle = mo.met ? DARK : '#d3a23a';
        c.fillRect(cx, ty, cw, 70);
        const km = n0(Math.floor(mo.km));
        const s = fit(c, km, pixel, 44, 22, cw - 6);
        put(km, cx + cw / 2, ty + 35 + s * 0.3, pixel(s), mo.met ? GOLD : DARK, 'center');
        put('EFMAMJJASOND'[i]!, cx + cw / 2, ty + 100, text(26, 700), DARK, 'center');
      });
      ty += 148;
    } else ty += 4;
    c.font = text(32);
    put(wrap(c, feat.note, inner, 1)[0]!, bx, ty, text(32), DARK);
  }

  // Los días mandan; kilómetros y horas acompañan.
  const base = Y + H - B - 84;
  const cols = [left, left + 330, left + 620];
  card.stats.forEach((s, i) => {
    const max = (i === 2 ? right : cols[i + 1]! - 24) - cols[i]!;
    put(s.value, cols[i]!, base, pixel(fit(c, s.value, pixel, 132, 60, max)), i ? INK : GOLD);
    const label = fit(c, s.label, (n) => text(n), 32, 22, max);
    put(s.label, cols[i]!, base + 46, text(label), SOFT);
  });

  const site = 'sanmartin8a.dev/forja';
  c.font = pixel(68);
  const brand = c.measureText('Forja').width + 28;
  c.font = text(30);
  const at = (width - brand - c.measureText(site).width) / 2;
  put('Forja', at, Y + H + 88, pixel(68), '#ffffff');
  put(site, at + brand, Y + H + 84, text(30), '#ffffff');
}
