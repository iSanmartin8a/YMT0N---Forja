// El personaje en píxeles, dibujado por código sobre fondo transparente.
// El equipo cambia con el rango, el arma con el objetivo, la hoguera crece con la
// racha de semanas y el resto lo elige cada uno.
import type { Look } from '../core/look.ts';
import type { GoalId } from '../core/types.ts';

export const W = 72;
export const H = 44;

export type SceneState = { goal: GoalId; rank: number; streak: number; look: Look };

// Mitad izquierda del cuerpo; la derecha es su espejo. El sombreado se calcula al pintar.
const HALF = [
  '........oooo',
  '......oohhhh',
  '.....ohhhhhh',
  '....ohhhhhhh',
  '....ohhhhhhh',
  '...ohhhhhhhh',
  '...ohhhhhhhh',
  '...ohhhhhshh',
  '...ohhhsssss',
  '...ohhssssss',
  '...ohsseesss',
  '...oosseesss',
  '....osseesss',
  '....osssssss',
  '....ossssssx',
  '.....ossssss',
  '......oossss',
  '....ooonnnnn',
  '..oommmonnnn',
  '.ommmmmttttt',
  '.ommmmottttt',
  '.oaaaoottttt',
  '.oaaaotttttt',
  '.oaaaotttttt',
  '.oggoBBBBBBk',
  '.oggootttttt',
  '.ossootttttt',
  '..ooootttttt',
  '....oppppppp',
  '....opppppoo',
  '....oppppo..',
  '....oppppo..',
  '....obbbbo..',
  '....obbbbo..',
  '...obbbbbo..',
  '...obbbbbo..',
  '...ooooooo..',
];
const BODY = HALF.map((r) => r + [...r].reverse().join(''));
export const HERO_W = 24;

type Tone = [light: string, mid: string, dark: string];
const OUT = '#0a0d22';
const GREEN: Tone = ['#6cc487', '#3f9a62', '#2a6f47'];
const RED: Tone = ['#ea7a6c', '#c44b45', '#8d3033'];
const BLUE: Tone = ['#7f9df0', '#4f70cf', '#354d9b'];
const TEAL: Tone = ['#6fd0dc', '#2b9fb0', '#1d7180'];
const GOAL_CLOTH: Record<GoalId, Tone> = { hibrido: GREEN, musculo: RED, fuerza: BLUE, resistencia: TEAL };
const CLOTH: Record<Exclude<Look['cloth'], 'objetivo'>, Tone> = {
  verde: GREEN, rojo: RED, azul: BLUE, turquesa: TEAL,
  morado: ['#b892ee', '#8a5fcb', '#603f97'],
  naranja: ['#f6b26b', '#d9822f', '#9c5717'],
  gris: ['#a9b0c6', '#747c96', '#4e556d'],
};
const SKIN: Record<Look['skin'], Tone> = {
  clara: ['#ffd9b3', '#f0b98d', '#cf8f69'],
  media: ['#f3c295', '#dba06f', '#b27a4e'],
  dorada: ['#dca273', '#c08150', '#935d36'],
  morena: ['#b57b50', '#935d39', '#6c4127'],
  oscura: ['#8a583c', '#6b412b', '#4a2b1c'],
};
const HAIR: Record<Look['hairColor'], Tone> = {
  negro: ['#4b4a63', '#2f2e42', '#1d1c2b'],
  castano: ['#8a5a3c', '#643f2a', '#452a1e'],
  rubio: ['#f7da8b', '#dcb355', '#a67f33'],
  pelirrojo: ['#ee8a4c', '#c45f2a', '#8b3f1b'],
  canoso: ['#eceff7', '#bcc3d4', '#858da3'],
  azul: ['#7db4ff', '#467fdb', '#2d559c'],
  rosa: ['#ff9fc8', '#df6a9f', '#9f4470'],
};
const LEATHER: Tone = ['#8a6244', '#664531', '#472e22'];
const PANTS: Tone = ['#5b5f92', '#43466f', '#2f3152'];
const WOOD: Tone = ['#a3754c', '#7b5537', '#543823'];
const SUEDE: Tone = ['#b98d60', '#8f6844', '#62462c'];
const IRON: Tone = ['#c3cad9', '#929cb2', '#626c85'];
const STEEL: Tone = ['#ffffff', '#cdd7ea', '#8f9dbd'];
const GOLD: Tone = ['#ffe9a6', '#f2c14e', '#b5822a'];
const LINEN: Tone = ['#f4f1e6', '#d8d2c2', '#a9a292'];

type Head = 'nada' | 'cinta' | 'gema' | 'yelmo' | 'alado' | 'corona';
type Gear = { armor: Tone | null; weapon: Tone; limbs: Tone | null; head: Head; cape: 0 | 1 | 2; enchanted?: boolean; wings?: boolean };
// Una fila por rango, en el orden de RANKS (core/levels.ts). Cada una cambia lo que anuncia su texto.
const GEAR: Gear[] = [
  { armor: null, weapon: WOOD, limbs: null, head: 'nada', cape: 0 },
  { armor: null, weapon: IRON, limbs: null, head: 'cinta', cape: 0 },
  { armor: SUEDE, weapon: IRON, limbs: null, head: 'cinta', cape: 0 },
  { armor: IRON, weapon: IRON, limbs: null, head: 'gema', cape: 0 },
  { armor: IRON, weapon: IRON, limbs: null, head: 'gema', cape: 1 },
  { armor: IRON, weapon: STEEL, limbs: null, head: 'yelmo', cape: 1 },
  { armor: STEEL, weapon: STEEL, limbs: STEEL, head: 'yelmo', cape: 1 },
  { armor: STEEL, weapon: STEEL, limbs: STEEL, head: 'alado', cape: 2 },
  { armor: GOLD, weapon: STEEL, limbs: GOLD, head: 'corona', cape: 2 },
  { armor: GOLD, weapon: GOLD, limbs: GOLD, head: 'corona', cape: 2, enchanted: true },
  { armor: GOLD, weapon: GOLD, limbs: GOLD, head: 'corona', cape: 2, enchanted: true, wings: true },
];

const clothOf = (goal: GoalId, look: Look): Tone => (look.cloth === 'objetivo' ? GOAL_CLOTH[goal] : CLOTH[look.cloth]);
export const skinColor = (id: Look['skin']): string => SKIN[id][1];
export const hairColor = (id: Look['hairColor']): string => HAIR[id][1];
export const clothTones = (goal: GoalId, look: Look): readonly [string, string, string] => clothOf(goal, look);
export const clothColor = (id: Look['cloth'], goal: GoalId): string => (id === 'objetivo' ? GOAL_CLOTH[goal] : CLOTH[id])[1];

const mix = (a: string, b: string): string => {
  const at = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  return `#${[1, 3, 5].map((i) => Math.round((at(a, i) + at(b, i) * 2) / 3).toString(16).padStart(2, '0')).join('')}`;
};

type Px = (x: number, y: number, w: number, h: number, color: string) => void;

export function draw(c: CanvasRenderingContext2D, s: SceneState, frame: number, halo = true): void {
  c.clearRect(0, 0, W, H);
  const px: Px = (x, y, w, h, color) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  const x = (W - HERO_W) / 2;
  const floor = H - 5;

  // Halo tramado del color de la ropa: separa al personaje del fondo sin paisaje.
  c.globalAlpha = 0.3;
  if (halo) for (let dy = -20; dy <= 20; dy++) for (let dx = -20; dx <= 20; dx++) {
    const d = Math.hypot(dx, dy);
    if (d > 20 || (dx + dy) % 2) continue;
    if (d > 15 && (dx - dy) % 4) continue;
    px(W / 2 + dx, 20 + dy, 1, 1, clothOf(s.goal, s.look)[2]);
  }
  c.globalAlpha = 1;
  for (const [half, dy] of [[17, 0], [20, 1], [20, 2], [17, 3]] as const) px(W / 2 - half, floor - 1 + dy, half * 2, 1, '#0a0d22');

  fire(px, 10, floor + 1, s.streak, frame);
  hero(px, x, floor - BODY.length + 1, s, frame);
}

function fire(px: Px, x: number, y: number, streak: number, frame: number): void {
  px(x - 5, y - 1, 10, 1, WOOD[2]);
  px(x - 4, y - 2, 8, 1, WOOD[1]);
  px(x - 2, y - 3, 5, 1, WOOD[0]);
  if (streak === 0) {
    for (let i = 0; i < 3; i++) px(x - 3 + i * 3, y - 2, 1, 1, (i + frame) % 3 ? '#b5442e' : '#f0a83c');
    px(x + (frame % 2), y - 7 - (frame % 4), 1, 1, '#6b74a8');
    return;
  }
  const height = Math.min(26, 6 + streak * 1.5);
  const wide = Math.min(4, 1.5 + streak / 4);
  const layer = (color: string, scale: number, phase: number) => {
    const h = Math.round(height * scale);
    for (let i = 0; i < h; i++) {
      const t = i / h;
      const half = Math.max(1, Math.round((1 - t) * wide * scale + Math.sin(t * Math.PI) * 1.6 * scale));
      px(x - half + Math.round(Math.sin((frame + phase) * 1.1 + i * 0.6) * t * 1.6), y - 3 - i, half * 2, 1, color);
    }
  };
  layer('#d4492f', 1, 0);
  layer('#f0a83c', 0.7, 2);
  layer('#fff0b8', 0.38, 4);
  for (let i = 0; i < Math.min(4, streak); i++) px(x - 4 + ((i * 5 + frame) % 9), y - height + 2 - ((frame + i * 5) % 12), 1, 1, '#f0a83c');
}

function hero(px: Px, x: number, top: number, s: SceneState, frame: number): void {
  const bob = frame % 6 < 3 ? 0 : 1;
  const blink = frame % 23 === 0;
  const { look } = s;
  const gear = GEAR[s.rank]!;
  const cloth = clothOf(s.goal, look);
  const skin = SKIN[look.skin];
  const hair = HAIR[look.hairColor];
  const up = top + bob;
  const limbs = gear.limbs ?? LEATHER;
  const tones: Record<string, Tone> = {
    h: look.hair === 'rapado' ? [mix(hair[0], skin[0]), mix(hair[1], skin[1]), mix(hair[2], skin[2])] : hair,
    s: skin, x: skin, n: gear.armor ? LINEN : SUEDE, m: gear.armor ?? cloth, t: cloth,
    a: PANTS, g: limbs, B: LEATHER, k: gear.armor && gear.armor !== SUEDE ? gear.armor : IRON, p: PANTS, b: limbs,
  };

  if (gear.wings) wings(px, x, up, frame);
  if (gear.cape) cape(px, x, up, cloth, gear.cape, frame);
  if (look.hair === 'coleta') ponytail(px, x, up, hair, frame);
  if (look.hair === 'rizado') curls(px, x, up, hair);

  BODY.forEach((row, y) => {
    const yy = (y < 28 ? up : top) + y;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i]!;
      if (ch === '.') continue;
      if (ch === 'o') { px(x + i, yy, 1, 1, look.hair === 'rizado' && y < 11 ? hair[1] : OUT); continue; }
      if (ch === 'e') { px(x + i, yy, 1, 1, blink && y !== 12 ? skin[1] : y === 10 && i % 2 ? '#ffffff' : OUT); continue; }
      const [light, mid, dark] = tones[ch]!;
      const right = row[i + 1] ?? 'o';
      const above = BODY[y - 1]?.[i] ?? 'o';
      const shade = right === 'o' || i >= 18 ? dark : above === 'o' || row[i - 1] === 'o' ? light : mid;
      px(x + i, yy, 1, 1, ch === 'x' ? skin[2] : shade);
    }
  });
  if (bob) px(x + 5, top + 28, 14, 1, PANTS[2]);
  if (look.beard) beard(px, x, up, hair, skin);
  if (look.hair === 'largo') longHair(px, x, up, hair);
  if (look.headgear) headgear(px, x, up, gear.head, gear.armor ?? IRON, cloth);
  const wx = x + (s.goal === 'fuerza' ? 25 : 22);
  weapon(px, wx, up, s.goal, gear.weapon, gear.enchanted ? (frame % 8 < 4 ? '#7fe9ff' : '#3fb4e0') : OUT, frame);
  if (gear.enchanted) for (let i = 0; i < 5; i++) px(wx - 4 + ((i * 7 + frame) % 11), up + 26 - ((frame + i * 6) % 26), 1, 1, i % 2 ? '#d6f8ff' : '#7fe9ff');
}

function longHair(px: Px, x: number, y: number, [light, mid, dark]: Tone): void {
  for (let i = 8; i < 21; i++) {
    const end = i === 20;
    px(x + 2, y + i, 4, 1, OUT);
    px(x + 18, y + i, 4, 1, OUT);
    if (end) continue;
    px(x + 3, y + i, 1, 1, light); px(x + 4, y + i, 1, 1, mid);
    px(x + 19, y + i, 1, 1, mid); px(x + 20, y + i, 1, 1, dark);
  }
}

function ponytail(px: Px, x: number, y: number, [light, mid, dark]: Tone, frame: number): void {
  const sway = frame % 6 < 3 ? 0 : 1;
  [3, 4, 5, 5, 5, 5, 4, 4, 4, 3, 3, 2, 1].forEach((w, i) => {
    const left = x + 4 - w - (i > 5 ? sway : 0);
    px(left - 1, y + 4 + i, w + 2, 1, OUT);
    px(left, y + 4 + i, w, 1, i > 9 ? dark : mid);
    px(left, y + 4 + i, 1, 1, light);
  });
  px(x + 3, y + 17, 1, 1, OUT);
}

function curls(px: Px, x: number, y: number, [light, mid, dark]: Tone): void {
  const half = [5, 8, 10, 11, 12, 12, 12, 12, 12, 12, 11, 11, 9, 7];
  half.forEach((h, i) => px(x + 12 - h, y - 2 + i, h * 2, 1, OUT));
  half.forEach((h, i) => {
    if (i === 0 || i === half.length - 1) return;
    for (let k = -h + 1; k < h - 1; k++) {
      const curl = (k * 2 + i * 3 + 60) % 7;
      px(x + 12 + k, y - 2 + i, 1, 1, curl === 0 ? light : curl === 3 || k > h - 4 ? dark : mid);
    }
  });
}

function beard(px: Px, x: number, y: number, [, mid, dark]: Tone, skin: Tone): void {
  px(x + 5, y + 12, 1, 2, mid); px(x + 18, y + 12, 1, 2, dark);
  px(x + 9, y + 13, 6, 1, mid);
  px(x + 5, y + 14, 14, 1, mid); px(x + 10, y + 14, 4, 1, skin[2]);
  px(x + 6, y + 15, 12, 1, mid); px(x + 16, y + 14, 3, 1, dark);
  px(x + 8, y + 16, 8, 1, dark);
}

/** Corta y lisa, o hasta los pies con ribete dorado. */
function cape(px: Px, x: number, y: number, [, mid, dark]: Tone, size: 1 | 2, frame: number): void {
  const length = size === 1 ? 13 : 16;
  for (let i = 0; i < length; i++) {
    const flare = Math.floor(i / (size === 1 ? 3 : 4)) + (i > length - 5 && frame % 6 < 3 ? 1 : 0);
    const w = (size === 1 ? 24 : 22) + flare * 2;
    const left = x + 12 - w / 2;
    const row = y + 19 + i;
    px(left - 1, row, w + 2, 1, OUT);
    if (i === length - 1) continue;
    px(left, row, w, 1, dark);
    px(left, row, 2, 1, size === 2 ? GOLD[1] : mid);
    px(left + w - 2, row, 2, 1, size === 2 ? GOLD[2] : mid);
    if (size === 2 && i === length - 2) px(left, row, w, 1, GOLD[1]);
  }
}

function wings(px: Px, x: number, y: number, frame: number): void {
  const beat = frame % 8 < 4 ? 0 : 1;
  // Cinco plumas por lado, de la más alta a la más baja: largo, inicio y caída.
  [[15, 4], [16, 8], [14, 12], [11, 16], [8, 20]].forEach(([len, at], f) => {
    for (let i = 0; i < len!; i++) {
      const rise = Math.round((i / len!) * (f < 3 ? 7 - f * 2 : 0)) - beat;
      const color = i > len! - 4 ? '#ffffff' : (i + f) % 2 ? '#bff1ff' : '#8fdcf5';
      for (const left of [x + 5 - i, x + 18 + i]) { px(left, y + at! + 5 - rise, 1, 3, color); px(left, y + at! + 8 - rise, 1, 1, '#4f9fc4'); }
    }
  });
}

function headgear(px: Px, x: number, y: number, head: Head, [light, mid, dark]: Tone, cloth: Tone): void {
  if (head === 'nada') return;
  if (head === 'cinta' || head === 'gema') {
    px(x + 4, y + 6, 16, 2, cloth[1]);
    px(x + 4, y + 6, 9, 1, cloth[0]);
    px(x + 18, y + 6, 2, 2, cloth[2]);
    if (head === 'gema') { px(x + 10, y + 5, 4, 4, GOLD[2]); px(x + 10, y + 5, 3, 3, GOLD[1]); px(x + 11, y + 6, 2, 2, '#e0523f'); px(x + 11, y + 6, 1, 1, '#ffb3a6'); }
  } else if (head === 'corona') {
    px(x + 4, y + 3, 16, 4, OUT);
    px(x + 5, y + 3, 14, 3, mid);
    px(x + 5, y + 3, 8, 1, light);
    px(x + 5, y + 6, 14, 1, dark);
    for (const i of [5, 9, 13, 17]) { px(x + i - 1, y - 1, 4, 4, OUT); px(x + i, y, 2, 4, i > 12 ? dark : mid); px(x + i, y, 1, 2, light); }
    px(x + 11, y + 4, 2, 2, '#e0523f');
  } else { // yelmo abierto
    px(x + 5, y + 2, 14, 5, mid);
    px(x + 8, y + 1, 8, 1, mid);
    px(x + 6, y + 2, 5, 2, light);
    px(x + 4, y + 4, 16, 3, mid);
    px(x + 4, y + 7, 2, 5, mid);
    px(x + 18, y + 4, 2, 8, dark);
    px(x + 4, y + 7, 16, 1, dark);
    px(x + 11, y, 2, 7, head === 'alado' ? GOLD[1] : cloth[1]);
    if (head !== 'alado') return;
    px(x + 4, y + 7, 16, 1, GOLD[1]);
    [[2, 0], [3, 2], [4, 4], [3, 6], [2, 8]].forEach(([w, dy]) => {
      px(x + 3 - w!, y - 1 + dy!, w! + 1, 3, OUT); px(x + 20, y - 1 + dy!, w! + 1, 3, OUT);
    });
    [[2, 0], [3, 2], [4, 4], [3, 6], [2, 8]].forEach(([w, dy]) => {
      px(x + 4 - w!, y + dy!, w!, 1, '#ffffff'); px(x + 4 - w!, y + 1 + dy!, w!, 1, LINEN[1]);
      px(x + 20, y + dy!, w!, 1, LINEN[0]); px(x + 20, y + 1 + dy!, w!, 1, LINEN[2]);
    });
  }
}

function weapon(px: Px, x: number, y: number, goal: GoalId, [light, mid, dark]: Tone, edge: string, frame: number): void {
  if (goal === 'hibrido') { // espada
    px(x - 1, y + 4, 5, 20, edge);
    px(x, y + 3, 3, 1, edge);
    px(x, y + 5, 1, 18, light); px(x + 1, y + 4, 1, 19, mid); px(x + 2, y + 5, 1, 18, dark);
    px(x - 4, y + 23, 11, 3, edge); px(x - 3, y + 24, 9, 1, '#f2c14e');
    px(x - 1, y + 26, 5, 5, edge); px(x, y + 25, 3, 4, WOOD[1]); px(x, y + 29, 3, 1, '#f2c14e');
    if (frame % 17 < 2) px(x, y + 7 + (frame % 17) * 5, 1, 3, '#ffffff');
    return;
  }
  // Las demás van en un mango largo.
  px(x - 1, y + 5, 4, 31, edge);
  px(x, y + 6, 1, 29, WOOD[0]); px(x + 1, y + 6, 1, 29, WOOD[2]);
  if (goal === 'fuerza') { // martillo
    px(x - 6, y + 2, 14, 10, edge);
    px(x - 5, y + 3, 12, 8, mid); px(x - 5, y + 3, 12, 2, light); px(x - 5, y + 9, 12, 2, dark);
    px(x - 1, y + 3, 4, 8, '#f2c14e');
  } else if (goal === 'musculo') { // hacha
    [4, 5, 6, 7, 7, 8, 8, 7, 7, 6, 5, 4].forEach((w, i) => {
      px(x + 2, y + 4 + i, w + 1, 1, edge);
      if (i === 0 || i === 11) return;
      px(x + 2, y + 4 + i, w - 1, 1, i < 6 ? mid : dark);
      px(x + w, y + 4 + i, 1, 1, light);
    });
  } else { // cayado con farol
    px(x - 1, y + 3, 8, 3, edge); px(x, y + 4, 6, 1, WOOD[0]);
    px(x + 3, y + 6, 6, 8, edge); px(x + 4, y + 7, 4, 6, frame % 9 < 2 ? '#fff0b8' : '#f0a83c');
    px(x + 5, y + 8, 2, 3, '#fff0b8');
  }
}
