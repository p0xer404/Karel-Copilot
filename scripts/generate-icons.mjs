// Generates icon16/48/128 PNGs into public/icons.
// Pure-Node (no native deps) — uses zlib + a tiny CRC32 to emit valid PNGs.
//
// Design: Nothing-style dot-matrix glyph. Pure black ground, white dots forming
// a "K" constellation, with a single red registration dot in the corner — the
// signature signal accent. At larger sizes the dots are visible as discrete
// circles with negative space between them; at 16px they collapse to pixels.

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(__dirname, '..', 'public', 'icons');
mkdirSync(OUT_DIR, { recursive: true });

const BG = [0x0a, 0x0a, 0x0b]; // Nothing-black
const FG = [0xff, 0xff, 0xff]; // white dots
const SIG = [0xff, 0x3b, 0x30]; // signature red registration dot
const CORNER = 0.18;

// 5x7 K glyph — each "1" becomes a dot in the matrix.
const K_5x7 = [
  [1, 0, 0, 0, 1],
  [1, 0, 0, 1, 0],
  [1, 0, 1, 0, 0],
  [1, 1, 0, 0, 0],
  [1, 0, 1, 0, 0],
  [1, 0, 0, 1, 0],
  [1, 0, 0, 0, 1],
];

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function blend(dst, i, color, alpha) {
  // Straight alpha composite onto whatever is already at i (assumed opaque).
  const r = lerp(dst[i], color[0], alpha);
  const g = lerp(dst[i + 1], color[1], alpha);
  const b = lerp(dst[i + 2], color[2], alpha);
  dst[i] = r;
  dst[i + 1] = g;
  dst[i + 2] = b;
  dst[i + 3] = 0xff;
}

function makePixels(size) {
  const px = new Uint8Array(size * size * 4);
  const r = Math.round(size * CORNER);

  // Rounded square background.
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

  // Dot grid covering most of the canvas. Each cell holds a dot whose radius
  // is a fraction of the cell — so 16px renders nearly-filled pixels and the
  // bigger sizes show clear circular dots with gaps.
  const charW = 5;
  const charH = 7;
  // Cell size sized so the whole glyph occupies ~60% of the canvas.
  const cell = (size * 0.62) / charH;
  // Dot radius shrinks (proportionally) as the icon grows — gives a true matrix
  // feel at 48/128 while staying legible at 16.
  const dotRadius =
    size <= 20
      ? cell * 0.52   // ~filled
      : size <= 64
      ? cell * 0.34   // visible dots
      : cell * 0.28;  // very obvious dots

  const glyphW = cell * charW;
  const glyphH = cell * charH;
  const ox = (size - glyphW) / 2;
  const oy = (size - glyphH) / 2;

  for (let cy = 0; cy < charH; cy++) {
    for (let cx = 0; cx < charW; cx++) {
      if (!K_5x7[cy][cx]) continue;
      const dotX = ox + cx * cell + cell / 2;
      const dotY = oy + cy * cell + cell / 2;
      drawDot(px, size, dotX, dotY, dotRadius, FG);
    }
  }

  // Single red registration dot — top-right, off the glyph.
  // Suppressed at 16px (would just be visual noise).
  if (size >= 32) {
    const regR = size <= 64 ? size * 0.045 : size * 0.04;
    const regX = size - size * 0.16;
    const regY = size * 0.16;
    drawDot(px, size, regX, regY, regR, SIG);
  }

  return px;
}

function drawDot(px, size, cx, cy, radius, color) {
  // Anti-aliased disc. Subpixel coverage by sampling within each pixel.
  const r2 = radius * radius;
  const minX = Math.max(0, Math.floor(cx - radius - 1));
  const maxX = Math.min(size - 1, Math.ceil(cx + radius + 1));
  const minY = Math.max(0, Math.floor(cy - radius - 1));
  const maxY = Math.min(size - 1, Math.ceil(cy + radius + 1));
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      // 4x4 supersample.
      let hits = 0;
      for (let sy = 0; sy < 4; sy++) {
        for (let sx = 0; sx < 4; sx++) {
          const px2 = x + (sx + 0.5) / 4;
          const py2 = y + (sy + 0.5) / 4;
          const dx = px2 - cx;
          const dy = py2 - cy;
          if (dx * dx + dy * dy <= r2) hits++;
        }
      }
      if (hits === 0) continue;
      const alpha = hits / 16;
      const i = (y * size + x) * 4;
      // Only draw onto opaque background; if outside the rounded square skip.
      if (px[i + 3] === 0) continue;
      blend(px, i, color, alpha);
    }
  }
}

function isInsideRoundedSquare(x, y, size, r) {
  let cx = x;
  let cy = y;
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

  return Buffer.concat([
    sig,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [16, 48, 128]) {
  const px = makePixels(size);
  const buf = encodePng(px, size);
  const file = resolve(OUT_DIR, `icon${size}.png`);
  writeFileSync(file, buf);
  console.log(`  wrote ${file} (${buf.length} bytes)`);
}
