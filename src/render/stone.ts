import { clamp, hash2, hexToRgb, makeRng, TAU, valueNoise } from '../engine/math';
import type { Rock, Vent } from '../sim/environment';
import { drawGlow } from './sprites';

/**
 * Boulders and hydrothermal vents, sculpted once as height fields and lit per pixel, then stamped.
 * The light falls from the upper left everywhere in the game, so the sprites are never rotated or mirrored.
 */

interface StoneStyle { base: string; dark: string; crust: [string, string]; crustK: number; soot?: number }

/** Dry stone per era; `wet` under water. */
const STYLES: Record<string, StoneStyle> = {
  wet: { base: '#7c8f8f', dark: '#1a2b32', crust: ['#5a7f62', '#94655f'], crustK: 0.5 },
  6: { base: '#a39c88', dark: '#4a4438', crust: ['#93a472', '#c9b77c'], crustK: 0.36 },
  7: { base: '#b4835c', dark: '#54331f', crust: ['#8d9455', '#dcb888'], crustK: 0.24 },
  8: { base: '#959482', dark: '#3a3d30', crust: ['#5f8440', '#a7b56a'], crustK: 0.58 },
  9: { base: '#6e665e', dark: '#26211d', crust: ['#a59c90', '#8a8076'], crustK: 0.4, soot: 0.5 },
  10: { base: '#9f9b88', dark: '#434336', crust: ['#6b8f42', '#b9c07a'], crustK: 0.52 },
};
const VARIANTS = 4;
const SIZE = 320;
/** half-width of a sprite, in rock radii: the stone fills most of it, the shadow the rest */
export const REACH = 1.42;

const cache = new Map<string, HTMLCanvasElement>();
let cacheEra = 0;

/** A boulder lying on the ground (or the sea floor): shadow, faceted mass, and what grows on it. */
export function drawBoulder(ctx: CanvasRenderingContext2D, r: Rock, era: number, dry: boolean) {
  if (era !== cacheEra) { cache.clear(); cacheEra = era; } // a life only moves forward: let the last era's stones go
  const style = dry ? String(clamp(era, 6, 10)) : 'wet';
  const v = Math.floor(r.seed * 97) % VARIANTS, key = `${style}|${v}`;
  let img = cache.get(key);
  if (!img) { img = bakeBoulder(STYLES[style], v + (dry ? 0 : 10), dry); cache.set(key, img); }
  const d = r.r * REACH;
  ctx.drawImage(img, r.x - d, r.y - d, d * 2, d * 2);
}

function bakeBoulder(st: StoneStyle, variant: number, dry: boolean): HTMLCanvasElement {
  const rnd = makeRng(501 + variant * 77);
  // a convex mass cut by planes: steep ones make the outline, shallow ones the broken top
  const planes: [number, number, number][] = [];
  const n = 9 + Math.floor(rnd() * 3), a0 = rnd() * TAU;
  for (let i = 0; i < n; i++) {
    const a = a0 + ((i + (rnd() - 0.5) * 0.6) / n) * TAU, steep = 1.9 + rnd() * 1.6, reach = 0.93 + rnd() * 0.09;
    planes.push([-Math.cos(a) * steep, -Math.sin(a) * steep, reach * steep]);
  }
  for (let i = 0; i < 6; i++) {
    const a = rnd() * TAU, steep = 0.25 + rnd() * 0.65;
    planes.push([-Math.cos(a) * steep, -Math.sin(a) * steep, 0.62 + rnd() * 0.24]);
  }
  const height = (x: number, y: number) => {
    let h = 9;
    for (const p of planes) h = Math.min(h, p[0] * x + p[1] * y + p[2]);
    const k = 7 + variant * 11, u = x * 0.8 - y * 0.6, w = x * 0.6 + y * 0.8; // turned off the noise grid, or its cells show as blocks
    return h + (valueNoise(u * 2.9 + k, w * 2.9) - 0.5) * 0.17 + (valueNoise(w * 7 + k, u * 7 - 5) - 0.5) * 0.04 + (valueNoise(x * 19 + y * 9, y * 19 - x * 9 + k) - 0.5) * 0.009;
  };
  return sculpt(height, (x, y, h, nx, ny, nz, out) => {
    const base = hexToRgb(st.base), dark = hexToRgb(st.dark);
    const sun = Math.max(0, nx * -0.52 + ny * -0.6 + nz * 0.61);
    // low flanks sit in their own shade; creases collect dirt
    const ao = clamp(h / 0.55, 0, 1) * 0.6 + 0.4;
    const grain = valueNoise(x * 34 + variant * 9, y * 34) * 0.16 + valueNoise(x * 6 - 3, y * 6 + variant * 5) * 0.24 + 0.8;
    const lit = (0.16 + sun * 1.02) * ao * grain;
    for (let c = 0; c < 3; c++) out[c] = dark[c] * 0.55 + base[c] * lit * [1.08, 1.02, 0.92][c];
    // moss, lichen or coral settles on the shoulders that face the sky
    const g = valueNoise(x * 3.7 + variant * 13, y * 3.7 + 7) * 0.62 + valueNoise(x * 9 + y * 3, y * 9 - x * 3 + variant) * 0.26 + valueNoise(x * 23 - y * 9, y * 23 + x * 9) * 0.12;
    const k = clamp((g - (1 - st.crustK)) * 5, 0, 1) * clamp((nz - 0.35) * 2.4, 0, 1);
    if (k > 0) {
      const col = hexToRgb(st.crust[valueNoise(x * 2.6 + 31, y * 2.6 + variant * 3) > 0.56 ? 1 : 0]);
      const tuft = 0.5 + valueNoise(x * 24 - y * 11, y * 24 + x * 11) * 0.7;
      for (let c = 0; c < 3; c++) out[c] += (col[c] * (0.32 + sun * 0.85) * tuft * ao - out[c]) * k * 0.88;
    }
    if (st.soot) { const s = clamp(valueNoise(x * 2.2, y * 2.2 + variant * 4) * 1.6 - 0.5, 0, 1) * st.soot; for (let c = 0; c < 3; c++) out[c] *= 1 - s * 0.6; }
    // underwater: light comes back from the water all round, cool on the shaded side
    if (!dry) { const back = Math.pow(1 - nz, 1.6) * 26; out[0] = out[0] * 0.62 + back * 0.4; out[1] = out[1] * 0.84 + back * 0.9; out[2] = out[2] * 0.92 + back; }
  }, dry ? 0.52 : 0.4);
}

/** Light a height field over [-REACH, REACH]²; where it is below zero there is only the shadow it throws. */
export function sculpt(height: (x: number, y: number) => number, shade: (x: number, y: number, h: number, nx: number, ny: number, nz: number, out: number[]) => void, shadowA: number, S = SIZE): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const img = g.createImageData(S, S), d = img.data;
  const H = new Float32Array((S + 1) * (S + 1)), px = (REACH * 2) / S;
  for (let y = 0; y <= S; y++) for (let x = 0; x <= S; x++) H[y * (S + 1) + x] = height(x * px - REACH, y * px - REACH);
  const out = [0, 0, 0];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * (S + 1) + x, h = H[i], q = (y * S + x) * 4;
    const dx = (H[i + 1] - h) / px, dy = (H[i + S + 1] - h) / px;
    const a = clamp(h / Math.max(0.02, Math.hypot(dx, dy) * px), 0, 1);
    if (a <= 0) continue;
    const l = 1 / Math.sqrt(dx * dx + dy * dy + 1);
    shade(x * px - REACH, y * px - REACH, h, -dx * l, -dy * l, l, out);
    d[q] = clamp(out[0], 0, 255); d[q + 1] = clamp(out[1], 0, 255); d[q + 2] = clamp(out[2], 0, 255); d[q + 3] = a * 255;
  }
  const stone = document.createElement('canvas');
  stone.width = stone.height = S;
  stone.getContext('2d')!.putImageData(img, 0, 0);
  // the shadow: the stone's own outline slid down-right in soft steps (ctx.filter is missing on iPhone Safari)
  const sil = document.createElement('canvas');
  sil.width = sil.height = S;
  const sg = sil.getContext('2d')!;
  sg.drawImage(stone, 0, 0);
  sg.globalCompositeOperation = 'source-in'; sg.fillStyle = '#04100e'; sg.fillRect(0, 0, S, S);
  const steps = 12, u = S / (REACH * 2);
  g.globalAlpha = 1 - Math.pow(1 - shadowA, 1 / (steps * 0.55));
  for (let i = 0; i < steps; i++) {
    const k = (i + 0.5) / steps, a = i * 2.39996, e = 0.045 * u * Math.sqrt(k);
    g.drawImage(sil, k * 0.24 * u + Math.cos(a) * e, k * 0.28 * u + Math.sin(a) * e);
  }
  g.globalAlpha = 1;
  g.drawImage(stone, 0, 0);
  return c;
}

// ───────────────────────── vents ─────────────────────────

let vent: { crust: HTMLCanvasElement; glow: HTMLCanvasElement } | null = null;

/** A chimney of basalt and sulphide seen from above: a broken rim around a throat of light, hot cracks, and the plume it breathes out. */
export function drawVent(ctx: CanvasRenderingContext2D, v: Vent, t: number, micro: boolean) {
  vent ??= bakeVent();
  const breath = 0.72 + 0.2 * Math.sin(t * 1.4 + v.phase) + 0.08 * Math.sin(t * 5.3 + v.phase * 3);
  const d = v.r * REACH;
  ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, '#ff5a22', v.x, v.y, v.r * 3.4, 0.34 * breath);
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(vent.crust, v.x - d, v.y - d, d * 2, d * 2);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = 0.62 + 0.38 * breath;
  ctx.drawImage(vent.glow, v.x - d, v.y - d, d * 2, d * 2);
  ctx.globalAlpha = 1;
  drawGlow(ctx, '#ffb45a', v.x, v.y, v.r * 1.05, 0.42 * breath);
  ctx.globalCompositeOperation = 'source-over';
  // the plume: puffs of mineral smoke lifting off the throat, lit from beneath while they are low
  for (let q = 0; q < 7; q++) {
    const k = (t * 0.13 + q / 7 + v.phase) % 1, fade = Math.sin(Math.PI * Math.min(1, k * 1.15)) * (1 - k * 0.4);
    const sway = Math.sin(k * 5 + v.phase + q * 1.9) * v.r * (0.15 + k * 0.5);
    const x = v.x + sway + k * v.r * 0.5, y = v.y - k * v.r * 2.5, r = v.r * (0.38 + k * 0.95);
    drawGlow(ctx, micro ? '#7a3a22' : '#2a1d1c', x, y, r, (micro ? 0.3 : 0.5) * fade);
    if (k < 0.45) { ctx.globalCompositeOperation = 'lighter'; drawGlow(ctx, '#ff7a30', x, y + r * 0.25, r * 0.8, 0.26 * fade * (1 - k / 0.45)); ctx.globalCompositeOperation = 'source-over'; }
  }
}

function bakeVent() {
  const rim = (x: number, y: number) => {
    const a = Math.atan2(y, x), rr = Math.hypot(x, y);
    // the outline wanders; the throat is off-round
    const w = Math.cos(a) * 1.3 + 4, q = Math.sin(a) * 1.3 + 4;
    const outer = 0.86 + (valueNoise(w * 2.2, q * 2.2) - 0.5) * 0.3, throat = 0.34 + (valueNoise(w * 1.7 + 9, q * 1.7) - 0.5) * 0.16;
    const wall = clamp((outer - rr) * 1.9, -1, 0.72), pit = clamp((rr - throat) * 3.4, -0.4, 1);
    return Math.min(wall, wall * pit + 0.04) + (valueNoise(x * 5 + 3, y * 5) - 0.5) * 0.26 + (valueNoise(x * 12, y * 12 + 8) - 0.5) * 0.12 + (valueNoise(x * 27 + 2, y * 27) - 0.5) * 0.045 + (rr < throat ? 0.12 : 0);
  };
  const heat = (x: number, y: number) => {
    const rr = Math.hypot(x, y), core = clamp(1 - rr / 0.46, 0, 1);
    // cracks: thin seams of a warped noise, dying toward the outside
    const wx = x * 3.3 + valueNoise(x * 4, y * 4 + 5) * 1.5, wy = y * 3.3 + valueNoise(x * 4 + 9, y * 4) * 1.5;
    const seam = clamp(1 - Math.abs(valueNoise(wx + 3, wy + 6) - 0.5) * 17, 0, 1) * clamp((0.92 - rr) * 2.2, 0, 1) * (0.35 + hash2(Math.floor(wx), Math.floor(wy)) * 0.65);
    return [core, seam] as const;
  };
  const crust = sculpt(rim, (x, y, h, nx, ny, nz, out) => {
    const sun = Math.max(0, nx * -0.52 + ny * -0.6 + nz * 0.61), rr = Math.hypot(x, y);
    const grain = 0.7 + valueNoise(x * 30, y * 30) * 0.5, sulph = clamp((valueNoise(x * 5 + 20, y * 5 + 2) - 0.6) * 5, 0, 1) * clamp(nz * 1.6 - 0.6, 0, 1);
    // walls facing the throat catch its light
    const facing = clamp(-(nx * x + ny * y) / (rr || 1), 0, 1) * clamp(1.15 - rr, 0, 1);
    const lit = (0.14 + sun * 0.72) * grain * (0.45 + clamp(h, 0, 0.6));
    out[0] = 92 * lit + 14 + facing * 190 + sulph * 96 * lit * 2;
    out[1] = 74 * lit + 8 + facing * 74 + sulph * 78 * lit * 2;
    out[2] = 72 * lit + 9 + facing * 26 + sulph * 24 * lit * 2;
  }, 0.55);
  const glow = document.createElement('canvas'), S = SIZE;
  glow.width = glow.height = S;
  const g = glow.getContext('2d')!, img = g.createImageData(S, S), d = img.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = (x / S) * 2 * REACH - REACH, v = (y / S) * 2 * REACH - REACH, q = (y * S + x) * 4;
    const [core, seam] = heat(u, v);
    const churn = 0.6 + valueNoise(u * 7 + 2, v * 7 + 1) * 0.7;
    const k = Math.min(1, core * core * 1.7 * churn + seam * 0.75);
    if (k <= 0.01) continue;
    d[q] = 255; d[q + 1] = clamp(60 + k * 190, 0, 255); d[q + 2] = clamp(k * k * 170, 0, 255); d[q + 3] = k * 255;
  }
  g.putImageData(img, 0, 0);
  return { crust, glow };
}
