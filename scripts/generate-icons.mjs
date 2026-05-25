// Generates icon16/48/128 PNGs into public/icons.
// Pure-Node (no native deps) — uses zlib + a tiny CRC32 to emit valid PNGs.
// The result is a rounded accent-color square with a centered "K".

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(__dirname, '..', 'public', 'icons');
mkdirSync(OUT_DIR, { recursive: true });

// Accent color: #5b7bff
const BG = [0x5b, 0x7b, 0xff];
const FG = [0xff, 0xff, 0xff];
const CORNER = 0.22; // fraction of side

// --- minimal 5x7 bitmap font for letter K ---
const K_5x7 = [
  [1, 0, 0, 0, 1],
  [1, 0, 0, 1, 0],
  [1, 0, 1, 0, 0],
  [1, 1, 0, 0, 0],
  [1, 0, 1, 0, 0],
  [1, 0, 0, 1, 0],
  [1, 0, 0, 0, 1],
];

function makePixels(size) {
  const px = new Uint8Array(size * size * 4);
  const r = Math.round(size * CORNER);

  // Background rounded square
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const inside = isInsideRoundedSquare(x + 0.5, y + 0.5, size, r);
      const i = (y * size + x) * 4;
      if (inside) {
        px[i] = BG[0];
        px[i + 1] = BG[1];
        px[i + 2] = BG[2];
        px[i + 3] = 0xff;
      } else {
        px[i + 3] = 0x00;
      }
    }
  }

  // Letter K, scaled up to ~58% of canvas, centered
  const charW = 5;
  const charH = 7;
  const scale = Math.max(1, Math.floor((size * 0.58) / charH));
  const drawW = charW * scale;
  const drawH = charH * scale;
  const ox = Math.floor((size - drawW) / 2);
  const oy = Math.floor((size - drawH) / 2);

  for (let cy = 0; cy < charH; cy++) {
    for (let cx = 0; cx < charW; cx++) {
      if (!K_5x7[cy][cx]) continue;
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const x = ox + cx * scale + dx;
          const y = oy + cy * scale + dy;
          if (x < 0 || y < 0 || x >= size || y >= size) continue;
          const i = (y * size + x) * 4;
          px[i] = FG[0];
          px[i + 1] = FG[1];
          px[i + 2] = FG[2];
          px[i + 3] = 0xff;
        }
      }
    }
  }
  return px;
}

function isInsideRoundedSquare(x, y, size, r) {
  const minX = Math.max(0, Math.min(x, size));
  const minY = Math.max(0, Math.min(y, size));
  let cx = minX;
  let cy = minY;
  if (x < r && y < r) {
    cx = r;
    cy = r;
  } else if (x > size - r && y < r) {
    cx = size - r;
    cy = r;
  } else if (x < r && y > size - r) {
    cx = r;
    cy = size - r;
  } else if (x > size - r && y > size - r) {
    cx = size - r;
    cy = size - r;
  } else {
    return true;
  }
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

// --- PNG encoder (RGBA, 8-bit, non-interlaced) ---
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(rgba, size) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Build raw scanlines (filter byte 0 per line).
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(
      raw,
      y * (stride + 1) + 1,
    );
  }
  const idat = deflateSync(raw);

  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

for (const size of [16, 48, 128]) {
  const px = makePixels(size);
  const buf = encodePng(px, size);
  const file = resolve(OUT_DIR, `icon${size}.png`);
  writeFileSync(file, buf);
  console.log(`  wrote ${file} (${buf.length} bytes)`);
}
