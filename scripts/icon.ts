// Dibuja build/icon.png: la llama del panel, en píxeles, sobre una ficha redondeada.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

const FLAME = [
  '.....rr.....',
  '.....rrr....',
  '....rrrr....',
  '..r.rroorr..',
  '..rrrooorr..',
  '.rrroooorrr.',
  '.rroooyoorr.',
  'rrrooyyyoorr',
  'rrooyyyyoorr',
  'rrooywwyyorr',
  '.rroywwyoor.',
  '.rrooyyoorr.',
  '...rrrrrr...',
];
const COLOR: Record<string, number> = { r: 0xe0632b, o: 0xf0a83c, y: 0xffd672, w: 0xfff6d6 };
const SIZE = 1024, TILE = 824, RADIUS = 185, DOT = 44; // proporciones de los iconos de macOS
const edge = (SIZE - TILE) / 2;
const left = (SIZE - FLAME[0]!.length * DOT) / 2, top = (SIZE - FLAME.length * DOT) / 2;

const rows = Buffer.alloc(SIZE * (SIZE * 4 + 1));
for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
  // Distancia al borde redondeado, para suavizarlo.
  const dx = Math.max(edge + RADIUS - x, x - (SIZE - edge - RADIUS), 0), dy = Math.max(edge + RADIUS - y, y - (SIZE - edge - RADIUS), 0);
  const alpha = Math.min(1, Math.max(0, RADIUS - Math.hypot(dx, dy) + 0.5));
  const t = y / SIZE;
  const back = [0x24 - 0x18 * t, 0x2d - 0x1d * t, 0x60 - 0x38 * t];
  const dot = COLOR[FLAME[Math.floor((y - top) / DOT)]?.[Math.floor((x - left) / DOT)] ?? ''];
  const [r, g, b] = dot === undefined ? back : [dot >> 16, (dot >> 8) & 255, dot & 255];
  rows.set([r!, g!, b!, alpha * 255], y * (SIZE * 4 + 1) + 1 + x * 4);
}
const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const size = Buffer.alloc(4), crc = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([size, body, crc]);
};
const head = Buffer.alloc(13);
head.writeUInt32BE(SIZE, 0);
head.writeUInt32BE(SIZE, 4);
head.set([8, 6, 0, 0, 0], 8);
writeFileSync(join(import.meta.dirname, '../build/icon.png'), Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0)),
]));
