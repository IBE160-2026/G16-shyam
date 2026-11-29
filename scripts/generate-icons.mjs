// The two committed PWA icons, drawn once and checked in as binary PNGs
// (AC 1, AC 5, AD-18).
//
// Run by hand after a theme change, never by `build` or `lint` — the manifest
// only ever *references* these two files, and vite-plugin-pwa does not draw
// icons. This script is the one place that does, and it runs exactly once per
// invocation: `node scripts/generate-icons.mjs`.
//
// Both colours come from src/ui/theme.css at generation time rather than from
// a hex literal here — check-hex.mjs exempts only that one file, and a PNG is
// binary and outside check-hex.mjs's scanned extensions entirely, which is why
// the *output* is a PNG and not a committed SVG (see the spec's Design Notes).
//
// The motif is the priority ladder's own geometry (UX-DR10, PriorityLadder.tsx):
// three bars of rising height, bottom-aligned, all filled — the one mark this
// product already draws for "this is a task that needs doing."
//
// PNG encoding uses node:zlib only, as required (no new dependency): a PNG's
// IDAT chunk is exactly a zlib stream over filtered scanlines, which is what
// zlib.deflateSync already produces.
//
// Usage: node scripts/generate-icons.mjs

import { deflateSync } from 'node:zlib';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const THEME_PATH = join(ROOT, 'src', 'ui', 'theme.css');
const OUT_DIR = join(ROOT, 'public', 'icons');

/** One custom property's hex value out of theme.css, read at generation time. */
function themeColor(property) {
  const css = readFileSync(THEME_PATH, 'utf8');
  const match = new RegExp(`--${property}:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(css);
  if (match?.[1] === undefined) {
    throw new Error(`generate-icons: theme.css has no custom property --${property}`);
  }
  return match[1];
}

/** `#rrggbb` to an `[r, g, b]` byte triple. */
function rgb(hex) {
  const digits = hex.slice(1);
  return [0, 2, 4].map((at) => Number.parseInt(digits.slice(at, at + 2), 16));
}

const INK = rgb(themeColor('color-ink'));
const SURFACE = rgb(themeColor('color-surface'));

/**
 * The ladder's own proportions (PriorityLadder.tsx's `RUNGS`): 2.8 px bars,
 * 1.4 px apart, at heights 3.2 / 6.4 / 9.6 — a 1:2:3 ratio bottom-aligned on
 * one baseline. The icon scales this bounding box to 60% of its own width and
 * centers it, rather than retyping new proportions for a second surface.
 */
const BAR_WIDTH = 2.8;
const GAP = 1.4;
const HEIGHTS = [3.2, 6.4, 9.6];
const LADDER_WIDTH = BAR_WIDTH * HEIGHTS.length + GAP * (HEIGHTS.length - 1);
const LADDER_FRACTION = 0.6;

/** CRC-32, table-based — the checksum every PNG chunk carries (no dependency). */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) === 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function u32(value) {
  const buffer = Buffer.alloc(4);
  buffer.writeUInt32BE(value >>> 0, 0);
  return buffer;
}

/** One PNG chunk: length, type, data, CRC-32 over type+data. */
function chunk(type, data) {
  const typeBytes = Buffer.from(type, 'ascii');
  return Buffer.concat([
    u32(data.length),
    typeBytes,
    data,
    u32(crc32(Buffer.concat([typeBytes, data]))),
  ]);
}

/** A size×size RGBA bitmap: the surface fill, then the ladder's bars on top. */
function drawIcon(size) {
  const pixels = new Uint8Array(size * size * 4);

  function fillRect(x0, y0, x1, y1, colour) {
    const left = Math.max(0, Math.round(x0));
    const top = Math.max(0, Math.round(y0));
    const right = Math.min(size, Math.round(x1));
    const bottom = Math.min(size, Math.round(y1));
    for (let y = top; y < bottom; y += 1) {
      for (let x = left; x < right; x += 1) {
        const at = (y * size + x) * 4;
        pixels[at] = colour[0];
        pixels[at + 1] = colour[1];
        pixels[at + 2] = colour[2];
        pixels[at + 3] = 255;
      }
    }
  }

  fillRect(0, 0, size, size, SURFACE);

  const scale = (size * LADDER_FRACTION) / LADDER_WIDTH;
  const barWidth = BAR_WIDTH * scale;
  const gap = GAP * scale;
  const heights = HEIGHTS.map((height) => height * scale);
  const ladderWidth = barWidth * heights.length + gap * (heights.length - 1);
  const startX = (size - ladderWidth) / 2;
  const baseline = size / 2 + Math.max(...heights) / 2;

  heights.forEach((height, index) => {
    const x0 = startX + index * (barWidth + gap);
    fillRect(x0, baseline - height, x0 + barWidth, baseline, INK);
  });

  return pixels;
}

/** The whole PNG file for one bitmap: signature, IHDR, IDAT, IEND. */
function encodePng(size, pixels) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type 6: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter method
  ihdr[12] = 0; // interlace

  // One filter byte (0: None) prepended to every scanline, exactly as PNG's
  // uncompressed-filter format requires before the bytes are deflated.
  const stride = size * 4;
  const raw = Buffer.alloc(size * (stride + 1));
  for (let y = 0; y < size; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    Buffer.from(pixels.buffer, y * stride, stride).copy(raw, rowStart + 1);
  }

  const idat = deflateSync(raw);

  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync(OUT_DIR, { recursive: true });

for (const size of [192, 512]) {
  const png = encodePng(size, drawIcon(size));
  const path = join(OUT_DIR, `icon-${String(size)}.png`);
  writeFileSync(path, png);
  console.log(`generate-icons: wrote ${path} (${String(png.length)} bytes)`);
}
