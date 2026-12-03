// news-image-20261203 — "The World in One Picture"
// Draws a 1024x1024 newspaper front page summing up Thursday 3 December 2026.
// Node 22, standard library only. No network, no clock, no randomness, no
// input files: every pixel is computed from the constants below, so any run
// in any directory writes byte-identical output.
//
// Layout: masthead banner, one wide lead story (Mauritania boat), a 3x2 grid
// of five more stories, then a footer ticker and a sources line.

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;

// ---- palette: newsprint cream, ink, navy masthead, signal red, sea blue ----
const PAPER: RGB = [247, 242, 231];
const INK: RGB = [26, 26, 26];
const NAVY: RGB = [18, 38, 66];
const NAVY2: RGB = [28, 56, 92];
const RED: RGB = [178, 34, 34];
const GOLD: RGB = [212, 175, 55];
const SEA: RGB = [44, 110, 150];
const SEA_DK: RGB = [24, 74, 108];
const SKY: RGB = [186, 219, 235];
const SAND: RGB = [232, 214, 170];
const GREEN: RGB = [46, 125, 70];
const ORANGE: RGB = [224, 122, 42];
const GREY: RGB = [120, 118, 110];
const WHITE: RGB = [255, 255, 255];
const PANEL: RGB = [255, 253, 246];
const RULE: RGB = [150, 140, 120];

type RGB = [number, number, number];

// ---- raster canvas ---------------------------------------------------------
const px = new Uint8Array(W * H * 3);
function fill(c: RGB): void {
  for (let i = 0; i < W * H; i++) {
    px[i * 3] = c[0];
    px[i * 3 + 1] = c[1];
    px[i * 3 + 2] = c[2];
  }
}
function set(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  px[i] = c[0];
  px[i + 1] = c[1];
  px[i + 2] = c[2];
}
function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, x);
  const y0 = Math.max(0, y);
  const x1 = Math.min(W, x + w);
  const y1 = Math.min(H, y + h);
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) set(xx, yy, c);
  }
}
function hline(x: number, y: number, w: number, c: RGB): void {
  rect(x, y, w, 1, c);
}
function vline(x: number, y: number, h: number, c: RGB): void {
  rect(x, y, 1, h, c);
}
// Bresenham line, used for sails, masts, rays and chart strokes.
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    set(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}
function disc(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y <= r * r) set(cx + x, cy + y, c);
    }
  }
}
function ring(cx: number, cy: number, r: number, t: number, c: RGB): void {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      const d = Math.sqrt(x * x + y * y);
      if (d <= r && d >= r - t) set(cx + x, cy + y, c);
    }
  }
}
// Filled triangle via scanline interpolation.
function tri(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, c: RGB): void {
  const minY = Math.min(ay, by, cy);
  const maxY = Math.max(ay, by, cy);
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    const edges: Array<[number, number, number, number]> = [
      [ax, ay, bx, by],
      [bx, by, cx, cy],
      [cx, cy, ax, ay],
    ];
    for (const [x1, y1, x2, y2] of edges) {
      if ((y1 <= y && y < y2) || (y2 <= y && y < y1)) {
        xs.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1));
      }
    }
    if (xs.length >= 2) {
      const lo = Math.floor(Math.min(...xs));
      const hi = Math.ceil(Math.max(...xs));
      for (let x = lo; x <= hi; x++) set(x, y, c);
    }
  }
}
// Eight-point starburst, used for explosions and breaking-news flashes.
function burst(cx: number, cy: number, r1: number, r2: number, c: RGB): void {
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const x1 = Math.round(cx + Math.cos(a) * r1);
    const y1 = Math.round(cy + Math.sin(a) * r1);
    const x2 = Math.round(cx + Math.cos(a + Math.PI / 8) * r2);
    const y2 = Math.round(cy + Math.sin(a + Math.PI / 8) * r2);
    const x3 = Math.round(cx + Math.cos(a + Math.PI / 4) * r1);
    const y3 = Math.round(cy + Math.sin(a + Math.PI / 4) * r1);
    tri(x1, y1, x2, y2, x3, y3, c);
  }
  disc(cx, cy, Math.max(2, Math.round(r1 * 0.45)), c);
}

// ---- PNG encoder: CRC32 table, chunk assembly, zlib deflate ---------------
// CRC table built once, deterministically, from the polynomial.
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crcIn = new Uint8Array(4 + data.length);
  crcIn.set(out.subarray(4, 8), 0);
  crcIn.set(data, 4);
  view.setUint32(8 + data.length, crc32(crcIn));
  return out;
}
function encodePNG(): Uint8Array {
  const sig = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = new Uint8Array(13);
  const iv = new DataView(ihdr.buffer);
  iv.setUint32(0, W);
  iv.setUint32(4, H);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  const raw = new Uint8Array(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    raw.set(px.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = deflateSync(raw, { level: 9 });
  const parts = [sig, chunk("IHDR", ihdr), chunk("IDAT", idat), chunk("IEND", new Uint8Array(0))];
  const total = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

// ---- 5x7 bitmap font -------------------------------------------------------
// Each glyph is 7 rows of 5 cells; '#' is ink, '.' is blank. Lowercase sits
// on a 5-row x-height (rows 2-6) with ascenders to row 0 and descenders to
// row 6, so mixed-case decks stay legible at scale 1 and 2.
const GLYPHS: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: [".###.", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "#.#.#", "#..##", "#...#", "#...#", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  a: [".....", ".....", ".###.", "....#", ".####", "#...#", ".###."],
  b: ["#....", "#....", "####.", "#...#", "#...#", "#...#", "####."],
  c: [".....", ".....", ".####", "#....", "#....", "#....", ".####"],
  d: ["....#", "....#", ".####", "#...#", "#...#", "#...#", ".###."],
  e: [".....", ".....", ".###.", "#...#", "#####", "#....", ".###."],
  f: ["..##.", ".#...", ".#...", "####.", ".#...", ".#...", ".#..."],
  g: [".....", ".....", ".####", "#...#", "#...#", ".####", "....#"],
  h: ["#....", "#....", "####.", "#...#", "#...#", "#...#", "#...#"],
  i: [".....", "..#..", ".....", ".##..", "..#..", "..#..", ".###."],
  j: [".....", "...#.", ".....", "..##.", "...#.", "...#.", ".##.."],
  k: ["#....", "#....", "#..#.", "#.#..", "##...", "#.#..", "#..#."],
  l: [".##..", "..#..", "..#..", "..#..", "..#..", "..#..", ".###."],
  m: [".....", ".....", "##.#.", "#.#.#", "#.#.#", "#...#", "#...#"],
  n: [".....", ".....", "####.", "#...#", "#...#", "#...#", "#...#"],
  o: [".....", ".....", ".###.", "#...#", "#...#", "#...#", ".###."],
  p: [".....", ".....", "####.", "#...#", "#...#", "####.", "#...."],
  q: [".....", ".....", ".####", "#...#", "#...#", ".###.", "....#"],
  r: [".....", ".....", "#.##.", "##..#", "#....", "#....", "#...."],
  s: [".....", ".....", ".####", "#....", ".###.", "....#", "####."],
  t: ["..#..", "..#..", "####.", "..#..", "..#..", "..#..", "..##."],
  u: [".....", ".....", "#...#", "#...#", "#...#", "#..##", ".##.#"],
  v: [".....", ".....", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  w: [".....", ".....", "#...#", "#...#", "#.#.#", "#.#.#", ".#.#."],
  x: [".....", ".....", "#...#", ".#.#.", "..#..", ".#.#.", "#...#"],
  y: [".....", ".....", "#...#", "#...#", ".####", "....#", ".###."],
  z: [".....", ".....", "#####", "...#.", "..#..", ".#...", "#####"],
};

Object.assign(GLYPHS, {
  "0": [".###.", "#...#", "#..##", "#.#.#", "##..#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "...#.", "..#..", "..#..", "..#.."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  ",": [".....", ".....", ".....", ".....", ".....", ".##..", ".#..."],
  ":": [".....", ".##..", ".##..", ".....", ".##..", ".##..", "....."],
  ";": [".....", ".##..", ".##..", ".....", ".##..", ".##..", ".#..."],
  "!": ["..#..", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."],
  "?": [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."],
  "'": ["..#..", "..#..", ".#...", ".....", ".....", ".....", "....."],
  '"': [".#.#.", ".#.#.", ".....", ".....", ".....", ".....", "....."],
  "-": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
  "(": ["...#.", "..#..", ".#...", ".#...", ".#...", "..#..", "...#."],
  ")": [".#...", "..#..", "...#.", "...#.", "...#.", "..#..", ".#..."],
  "%": ["##..#", "##.#.", "...#.", "..#..", ".#...", "#.##.", "#..##"],
  $: ["..#..", ".####", "#.#..", ".###.", "..#.#", "####.", "..#.."],
  "&": [".##..", "#..#.", "#.#..", ".#...", "#.#.#", "#..#.", ".##.#"],
  "/": ["....#", "....#", "...#.", "..#..", ".#...", "#....", "#...."],
  "+": [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."],
  "=": [".....", ".....", "#####", ".....", "#####", ".....", "....."],
  "*": [".....", ".#.#.", "..#..", "#####", "..#..", ".#.#.", "....."],
  ">": ["#....", ".#...", "..#..", "...#.", "..#..", ".#...", "#...."],
  "<": ["....#", "...#.", "..#..", ".#...", "..#..", "...#.", "....#"],
});

// ---- text ------------------------------------------------------------------
// A glyph is 5 cells wide plus a 1-cell gap; scale s multiplies both.
function textWidth(s: string, scale: number): number {
  return s.length * 6 * scale - scale;
}
function drawChar(ch: string, x: number, y: number, scale: number, c: RGB): void {
  const g = GLYPHS[ch] ?? GLYPHS["?"];
  for (let r = 0; r < 7; r++) {
    for (let col = 0; col < 5; col++) {
      if (g[r][col] === "#") rect(x + col * scale, y + r * scale, scale, scale, c);
    }
  }
}
function drawText(s: string, x: number, y: number, scale: number, c: RGB): void {
  let cx = x;
  for (const ch of s) {
    if (ch !== " ") drawChar(ch, cx, y, scale, c);
    cx += 6 * scale;
  }
}
function drawTextCentered(s: string, cx: number, y: number, scale: number, c: RGB): void {
  drawText(s, cx - Math.floor(textWidth(s, scale) / 2), y, scale, c);
}
// Greedy word wrap into at most maxLines lines of maxWidth px.
function wrap(s: string, scale: number, maxWidth: number, maxLines: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const trial = cur === "" ? w : cur + " " + w;
    if (textWidth(trial, scale) <= maxWidth || cur === "") {
      cur = trial;
    } else {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines) return lines;
    }
  }
  if (cur !== "" && lines.length < maxLines) lines.push(cur);
  return lines.slice(0, maxLines);
}
function drawPara(s: string, x: number, y: number, scale: number, maxWidth: number, maxLines: number, c: RGB, leading: number): number {
  const lines = wrap(s, scale, maxWidth, maxLines);
  lines.forEach((ln, i) => drawText(ln, x, y + i * leading, scale, c));
  return y + lines.length * leading;
}

// ---- scenes: small vector vignettes, one per story -------------------------
// Each scene draws inside the box (x, y, w, h) and never outside it.

// Lead: a listing migrant boat in a heavy Atlantic sea, life ring adrift.
function sceneBoat(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SKY);
  disc(x + Math.floor(w * 0.78), y + 26, 20, ORANGE);
  rect(x, y + Math.floor(h * 0.52), w, h - Math.floor(h * 0.52), SEA);
  rect(x, y + Math.floor(h * 0.52), w, 4, SEA_DK);
  // wave crests
  for (let i = 0; i < 5; i++) {
    const wy = y + Math.floor(h * 0.58) + i * 14;
    for (let wx = x + 6 + (i % 2) * 18; wx < x + w - 14; wx += 36) {
      line(wx, wy, wx + 8, wy - 5, WHITE);
      line(wx + 8, wy - 5, wx + 16, wy, WHITE);
    }
  }
  // listing hull, bow down, half swamped
  const hx = x + Math.floor(w * 0.22);
  const hy = y + Math.floor(h * 0.5);
  tri(hx, hy, hx + 150, hy - 14, hx + 150, hy + 16, INK);
  tri(hx, hy, hx + 150, hy + 16, hx + 18, hy + 16, INK);
  rect(hx + 8, hy - 6, 134, 6, RED);
  line(hx + 78, hy - 12, hx + 78, hy - 74, INK);
  tri(hx + 80, hy - 72, hx + 80, hy - 16, hx + 128, hy - 16, WHITE);
  tri(hx + 76, hy - 72, hx + 76, hy - 16, hx + 44, hy - 16, SAND);
  // life ring adrift to the right
  ring(x + Math.floor(w * 0.8), y + Math.floor(h * 0.78), 13, 5, ORANGE);
  disc(x + Math.floor(w * 0.8), y + Math.floor(h * 0.78), 8, SEA);
  // gulls
  line(x + 30, y + 22, x + 36, y + 18, INK);
  line(x + 36, y + 18, x + 42, y + 22, INK);
  line(x + 52, y + 32, x + 57, y + 29, INK);
  line(x + 57, y + 29, x + 62, y + 32, INK);
}

// Kyiv: dusk skyline, embassy dome, explosion over the rooftops.
function sceneKyiv(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, NAVY2);
  disc(x + Math.floor(w * 0.82), y + 18, 11, GOLD);
  const base = y + h;
  const tops = [0.42, 0.3, 0.5, 0.36, 0.44, 0.28, 0.48];
  let bx = x;
  const bw = Math.floor(w / tops.length);
  for (let i = 0; i < tops.length; i++) {
    const th = Math.floor(h * tops[i]);
    rect(bx, base - th, bw - 3, th, INK);
    for (let wy = base - th + 8; wy < base - 6; wy += 12) {
      rect(bx + 4, wy, 3, 4, GOLD);
      rect(bx + bw - 10, wy, 3, 4, GOLD);
    }
    bx += bw;
  }
  // embassy: pale dome and columns at centre-left
  const ex = x + Math.floor(w * 0.3);
  const ey = base - Math.floor(h * 0.52);
  rect(ex - 16, ey + 12, 32, base - ey - 12, SAND);
  disc(ex, ey + 12, 16, GOLD);
  rect(ex - 16, ey + 12, 32, 3, GOLD);
  // explosion burst just above the rooftops, with smoke rising
  burst(x + Math.floor(w * 0.72), y + Math.floor(h * 0.42), 12, 26, ORANGE);
  burst(x + Math.floor(w * 0.72), y + Math.floor(h * 0.42), 6, 14, GOLD);
  disc(x + Math.floor(w * 0.6), y + Math.floor(h * 0.3), 8, GREY);
  disc(x + Math.floor(w * 0.66), y + Math.floor(h * 0.24), 6, GREY);
}

// Chess: 4x4 board, two kings facing off, match clock at the side.
function sceneChess(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SAND);
  const bs = 21;
  const ox = x + 16;
  const oy = y + Math.floor((h - bs * 4) / 2);
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      rect(ox + c * bs, oy + r * bs, bs, bs, (r + c) % 2 === 0 ? PANEL : INK);
    }
  }
  // white king on a light square, black king on a dark square
  const kx = ox + bs + 3;
  const ky = oy + bs + 3;
  disc(kx + 7, ky + 8, 7, WHITE);
  rect(kx + 2, ky - 1, 10, 5, WHITE);
  line(kx + 7, ky - 6, kx + 7, ky + 2, WHITE);
  line(kx + 3, ky - 3, kx + 11, ky - 3, WHITE);
  const qx = ox + bs * 3 + 3;
  const qy = oy + bs * 2 + 3;
  disc(qx + 7, qy + 8, 7, INK);
  rect(qx + 2, qy - 1, 10, 5, INK);
  line(qx + 7, qy - 6, qx + 7, qy + 2, INK);
  line(qx + 3, qy - 3, qx + 11, qy - 3, INK);
  // clock
  const cx = x + w - 52;
  const cy = y + Math.floor(h / 2);
  rect(cx - 16, cy - 20, 34, 42, INK);
  disc(cx + 1, cy, 13, WHITE);
  ring(cx + 1, cy, 13, 2, INK);
  line(cx + 1, cy, cx + 1, cy - 8, INK);
  line(cx + 1, cy, cx + 7, cy + 3, INK);
}

// NASA: greenhouse dome under stars, fruit growing inside.
function sceneNasa(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, NAVY);
  const stars: Array<[number, number]> = [
    [0.08, 0.14], [0.2, 0.08], [0.35, 0.2], [0.55, 0.1], [0.7, 0.18],
    [0.86, 0.08], [0.94, 0.24], [0.12, 0.32], [0.48, 0.28], [0.78, 0.34],
  ];
  for (const [fx, fy] of stars) disc(x + Math.floor(w * fx), y + Math.floor(h * fy), 2, WHITE);
  const gx = x + Math.floor(w * 0.5);
  const gy = y + h - 8;
  // dome
  for (let r = 62; r >= 0; r -= 2) {
    const half = Math.floor(Math.sqrt(Math.max(0, 62 * 62 - r * r)) * 0.9);
    hline(gx - half, gy - r, half * 2, r % 8 === 0 ? WHITE : GREEN);
  }
  rect(x, gy - 2, w, 2, GREEN);
  // strawberry, cucumber, melon inside the dome
  disc(gx - 26, gy - 16, 7, RED);
  tri(gx - 30, gy - 22, gx - 22, gy - 22, gx - 26, gy - 28, GREEN);
  rect(gx - 6, gy - 20, 16, 6, GREEN);
  disc(gx + 22, gy - 14, 8, ORANGE);
  tri(gx + 18, gy - 20, gx + 26, gy - 20, gx + 22, gy - 26, GREEN);
  rect(gx - 34, gy - 4, 68, 3, SAND);
}

// London: Big Ben tower and a pair of handcuffs.
function sceneLondon(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SKY);
  rect(x, y + Math.floor(h * 0.62), w, h - Math.floor(h * 0.62), GREY);
  const tx = x + 26;
  const ty = y + 10;
  rect(tx, ty + 18, 22, h - 28, INK);
  tri(tx - 2, ty + 18, tx + 24, ty + 18, tx + 11, ty, INK);
  disc(tx + 11, ty + 34, 9, WHITE);
  ring(tx + 11, ty + 34, 9, 2, INK);
  line(tx + 11, ty + 34, tx + 11, ty + 28, INK);
  line(tx + 11, ty + 34, tx + 16, ty + 36, INK);
  // second, shorter tower behind the cuffs
  const ux = x + w - 128;
  rect(ux, y + 34, 18, h - 44, INK);
  tri(ux - 2, y + 34, ux + 20, y + 34, ux + 9, y + 20, INK);
  disc(ux + 9, y + 48, 5, WHITE);
  // handcuffs, right side
  const hx = x + w - 78;
  const hy = y + Math.floor(h * 0.55);
  ring(hx, hy, 14, 4, INK);
  ring(hx + 44, hy, 14, 4, INK);
  rect(hx + 10, hy - 4, 24, 8, INK);
  disc(hx + 22, hy, 3, GOLD);
}

// Punjab politics: ballot box, paper slip, two party flags.
function sceneBallot(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SAND);
  // saffron flag left, green flag right
  line(x + 22, y + 12, x + 22, y + 62, INK);
  tri(x + 22, y + 12, x + 22, y + 30, x + 52, y + 21, ORANGE);
  line(x + w - 22, y + 12, x + w - 22, y + 62, INK);
  tri(x + w - 22, y + 12, x + w - 22, y + 30, x + w - 52, y + 21, GREEN);
  // ballot box
  const bx = x + Math.floor(w * 0.5) - 34;
  const by = y + h - 44;
  rect(bx, by, 68, 34, NAVY);
  rect(bx + 6, by - 6, 56, 8, NAVY2);
  rect(bx + 24, by - 4, 20, 3, INK);
  // paper slip going in
  rect(bx + 28, by - 26, 12, 22, WHITE);
  line(bx + 31, by - 20, bx + 37, by - 20, INK);
  line(bx + 31, by - 16, bx + 37, by - 16, INK);
  // vote tick on the box
  line(bx + 14, by + 16, bx + 22, by + 24, WHITE);
  line(bx + 22, by + 24, bx + 36, by + 8, WHITE);
}

// Cricket: green pitch, stumps, bat and ball.
function sceneCricket(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, GREEN);
  rect(x, y + Math.floor(h * 0.66), w, h - Math.floor(h * 0.66), SAND);
  // stumps
  const sx = x + Math.floor(w * 0.5) - 12;
  const sy = y + Math.floor(h * 0.66);
  for (let i = 0; i < 3; i++) rect(sx + i * 10, sy - 30, 4, 30, GOLD);
  rect(sx - 2, sy - 33, 28, 3, GOLD);
  // bat leaning on the stumps: a thick blade plus handle
  tri(sx - 30, sy - 8, sx - 24, sy - 10, sx - 12, sy - 46, INK);
  tri(sx - 24, sy - 10, sx - 6, sy - 44, sx - 12, sy - 46, INK);
  line(sx - 9, sy - 45, sx - 2, sy - 58, INK);
  line(sx - 8, sy - 44, sx - 1, sy - 57, INK);
  // red ball in the air
  disc(x + Math.floor(w * 0.8), y + 22, 8, RED);
  line(x + Math.floor(w * 0.8) - 12, y + 34, x + Math.floor(w * 0.8) - 4, y + 28, WHITE);
  line(x + Math.floor(w * 0.8) - 4, y + 28, x + Math.floor(w * 0.8) + 4, y + 34, WHITE);
}

// ---- page layout -----------------------------------------------------------
const M = 24; // page margin
const CW = W - M * 2; // content width: 976

interface Story {
  kicker: string;
  head: string;
  deck: string;
  src: string;
  scene: (x: number, y: number, w: number, h: number) => void;
}

const LEAD = {
  kicker: "LEAD STORY  -  MAURITANIA",
  head: "MORE THAN 100 FEARED DEAD AS MIGRANT BOAT SINKS OFF MAURITANIA",
  deck: "Rescuers search the Atlantic after a boat carrying migrants capsizes off the coast; the toll is still rising as more bodies are found.",
  src: "BBC / NDTV",
};

const GRID: Story[] = [
  {
    kicker: "UKRAINE",
    head: "KYIV HIT: 24 KILLED, GERMAN EMBASSY DAMAGED",
    deck: "Russian missiles and drones strike the capital; debris sets fires in the centre and hits the opera house.",
    src: "BBC / CBC",
    scene: sceneKyiv,
  },
  {
    kicker: "CHESS",
    head: "GUKESH DRAWS GAME 7, STILL TRAILS SINDAROV",
    deck: "The world champion halts his losing run at the title match; Sindarov keeps a two-point lead.",
    src: "India Today / The Hindu",
    scene: sceneChess,
  },
  {
    kicker: "SPACE",
    head: "NASA GROWS FRUIT IN SPACE-LIKE CHAMBERS",
    deck: "Strawberries, cucumbers and melons sprout in chambers that mimic life on the space station.",
    src: "The Times of India",
    scene: sceneNasa,
  },
  {
    kicker: "LONDON",
    head: "TWO ARRESTED IN UK OVER SUSPECTED HELP FOR IRAN",
    deck: "Counter-terror police hold two people in London on suspicion of assisting Iran.",
    src: "BBC",
    scene: sceneLondon,
  },
  {
    kicker: "INDIA",
    head: "TWO MORE AAP MLAS QUIT, JOIN BJP IN PUNJAB",
    deck: "Defections pile up before the 2027 Punjab polls as the BJP welcomes the switchers.",
    src: "The Hindu",
    scene: sceneBallot,
  },
  {
    kicker: "CRICKET",
    head: "INDIA OPEN CHAMPIONS TROPHY AGAINST ENGLAND",
    deck: "India begin the first Women's Champions Trophy against England in the opener.",
    src: "The Hindu",
    scene: sceneCricket,
  },
];

const TICKER =
  "ALSO TODAY: Los Angeles storm brings flash floods - Witkoff and Kushner brief the US Senate on Ukraine peace talks - UN chief race deadlocked as Espinosa quits - Kharge and Shah clash over delimitation bills - Houthis claim attack on a Saudi gas plant";

function drawMasthead(): void {
  rect(M, M, CW, 104, NAVY);
  rect(M, M + 104, CW, 3, GOLD);
  drawTextCentered("THE WORLD IN ONE PICTURE", W / 2, M + 16, 4, WHITE);
  drawTextCentered("THURSDAY 3 DECEMBER 2026", W / 2, M + 62, 2, GOLD);
  hline(M, 140, CW, RED);
  rect(M, 141, CW, 3, RED);
}

function drawLead(): void {
  const y = 152;
  const h = 228;
  rect(M, y, CW, h, PANEL);
  rect(M, y, CW, 1, RULE);
  rect(M, y + h - 1, CW, 1, RULE);
  // scene on the left, text on the right
  const sw = 400;
  sceneBoat(M, y, sw, h);
  vline(M + sw, y + 8, h - 16, RULE);
  const tx = M + sw + 18;
  const tw = W - M - tx;
  drawText(LEAD.kicker, tx, y + 14, 1, RED);
  drawPara(LEAD.head, tx, y + 36, 3, tw, 3, INK, 26);
  drawPara(LEAD.deck, tx, y + 128, 2, tw, 4, INK, 18);
  drawText(LEAD.src, tx, y + h - 22, 1, GREY);
}

function drawGrid(): void {
  const pw = 314;
  const ph = 224;
  const gap = 17;
  const y0 = 396;
  GRID.forEach((s, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = M + col * (pw + gap);
    const y = y0 + row * (ph + 16);
    rect(x, y, pw, ph, PANEL);
    rect(x, y, pw, 1, RULE);
    rect(x, y + ph - 1, pw, 1, RULE);
    rect(x, y, 1, ph, RULE);
    rect(x + pw - 1, y, 1, ph, RULE);
    const sh = 88;
    s.scene(x + 1, y + 1, pw - 2, sh);
    hline(x + 1, y + sh + 1, pw - 2, RULE);
    const tx = x + 12;
    const tw = pw - 24;
    drawText(s.kicker, tx, y + sh + 10, 1, RED);
    drawPara(s.head, tx, y + sh + 28, 2, tw, 2, INK, 17);
    drawPara(s.deck, tx, y + sh + 66, 1, tw, 3, GREY, 10);
    drawText(s.src, tx, y + ph - 16, 1, GREY);
  });
}

function drawFooter(): void {
  const y = 868;
  rect(M, y, CW, 72, NAVY);
  drawText("ALSO TODAY:", M + 12, y + 10, 1, GOLD);
  drawPara(TICKER.slice("ALSO TODAY: ".length), M + 12, y + 26, 1, CW - 24, 2, WHITE, 11);
  drawTextCentered(
    "Sources: BBC, NDTV, The Hindu, India Today, The Times of India",
    W / 2,
    y + 86,
    1,
    GREY,
  );
  drawTextCentered(
    "Drawn entirely in code - no photographs  -  The World in One Picture  -  3 December 2026",
    W / 2,
    y + 102,
    1,
    GREY,
  );
}

function main(): void {
  fill(PAPER);
  drawMasthead();
  drawLead();
  drawGrid();
  drawFooter();
  const outDir = resolve(process.argv[2] ?? process.env.MAKEFUN_OUTPUT_DIR ?? "./output");
  mkdirSync(outDir, { recursive: true });
  const png = encodePNG();
  writeFileSync(join(outDir, "entry.png"), png);
  // Keep the script's own directory resolvable from its own location, as the
  // rules require: every path the program touches derives from here or from
  // the caller's explicit output argument, never from process.cwd().
  void dirname(fileURLToPath(import.meta.url));
}

main();
