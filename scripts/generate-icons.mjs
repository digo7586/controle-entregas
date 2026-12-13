// Gera os ícones PWA (PNG) sem dependências — roda no build.
// Se os ícones oficiais (logo verde pacote+dinheiro neon) já existirem no
// repo, NÃO sobrescreve: eles são a arte aprovada, este desenho é só
// fallback para um clone sem os binários.
import { deflateSync } from 'node:zlib';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'icons');
mkdirSync(outDir, { recursive: true });

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x / size, y / size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Fundo azul arredondado + caixa branca (pacote) no centro.
function pixel(u, v) {
  const r = 0.18;
  const dx = Math.max(r - u, u - (1 - r), 0);
  const dy = Math.max(r - v, v - (1 - r), 0);
  if (dx * dx + dy * dy > r * r) return [0, 0, 0, 0];
  const inBox = u > 0.28 && u < 0.72 && v > 0.34 && v < 0.72;
  const tape = u > 0.465 && u < 0.535 && v > 0.34 && v < 0.72;
  const flap = v > 0.34 && v < 0.42 && u > 0.28 && u < 0.72;
  if (tape || flap) return [37, 99, 235, 255];
  if (inBox) return [255, 255, 255, 255];
  return [37, 99, 235, 255];
}

if (existsSync(join(outDir, 'icon-192.png')) && existsSync(join(outDir, 'icon-512.png'))) {
  console.log('ícones oficiais já existem — mantidos');
} else {
  for (const size of [192, 512]) {
    writeFileSync(join(outDir, `icon-${size}.png`), png(size, pixel));
  }
  console.log('ícones gerados (fallback)');
}
