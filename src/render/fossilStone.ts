import { clamp, hexToRgb, makeRng, TAU, valueNoise } from '../engine/math';
import { buildPlayerLook } from '../game/player';
import { FORM_BY_ID } from '../game/eras';
import type { Fossil } from '../game/fossils';
import type { Look } from './look';
import { drawOrganism } from './organismDraw';
import { isTetrapod } from './tetrapod';
import { REACH, sculpt } from './stone';

/**
 * A past life in the rock: a split slab, and in it the very body that life had grown, as a dark film of what was soft
 * and a relief of what was hard. Baked once per fossil into two sprites, as it is found and as it is once uncovered.
 */
const S = 384;
const PX = (REACH * 2) / S;

interface Stone { covered: HTMLCanvasElement; open: HTMLCanvasElement }
const cache = new Map<string, Stone>();
let work: { key: string; steps: Generator<void, Stone> } | null = null;

const keyOf = (f: Fossil, wet: boolean) => `${f.run}|${f.form}|${wet}`;

/** Work a little on a fossil's sprites (a few milliseconds a frame, while it is still out of sight). Returns them once done. */
export function prepareFossil(f: Fossil, wet: boolean): Stone | null {
  const key = keyOf(f, wet), done = cache.get(key);
  if (done) return done;
  // one stone at a time: whoever asks moves the one already begun
  work ??= { key, steps: bake(f, wet) };
  const r = work.steps.next();
  if (!r.done) return null;
  if (cache.size >= 20) cache.delete(cache.keys().next().value!);
  cache.set(work.key, r.value);
  const mine = work.key === key;
  work = null;
  return mine ? r.value : null;
}

/** Draw the slab lying at (x, y); `k` 0..1 is how much is uncovered, brushed clean from the side the finder stands on. */
export function drawFossil(ctx: CanvasRenderingContext2D, f: Fossil, wet: boolean, x: number, y: number, r: number, k: number, from: number) {
  const s = prepareFossil(f, wet), d = r * REACH;
  if (!s) return;
  if (k < 1) ctx.drawImage(s.covered, x - d, y - d, d * 2, d * 2);
  if (k <= 0) return;
  ctx.save();
  if (k < 1) {
    // a ragged front moving across the stone
    const reach = 2.5 * r * k, ox = x + Math.cos(from) * r * 1.15, oy = y + Math.sin(from) * r * 1.15;
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * TAU, q = reach * (1 + 0.1 * Math.sin(a * 7 + f.run) + 0.06 * Math.sin(a * 17 + 2));
      if (i) ctx.lineTo(ox + Math.cos(a) * q, oy + Math.sin(a) * q); else ctx.moveTo(ox + q, oy);
    }
    ctx.clip();
  }
  ctx.drawImage(s.open, x - d, y - d, d * 2, d * 2);
  ctx.restore();
}

/** The body drawn into a square as brightness: `film` is everything it covered, `hard` what stands up from the stone. */
function impress(look: Look, angle: number): { film: Float32Array; hard: Float32Array } {
  const animal = look.body === 'swimmer', walker = isTetrapod(look);
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const paint = (r: number, cx: number, cy: number, bones: boolean) => {
    g.clearRect(0, 0, S, S);
    drawOrganism(g, look, S / 2 + cx, S / 2 + cy, r, { seed: 2.1, t: 1.3, speed: walker ? 0.75 : 0.5, angle, detail: 1, glowScale: 0.01, ground: walker ? 1 : 0, bones });
    return g.getImageData(0, 0, S, S).data;
  };
  const solid = animal ? 150 : 60;
  // draw it small, measure it, then draw it to fill the slab
  const first = S * 0.13, d0 = paint(first, 0, 0, false);
  let x0 = S, x1 = 0, y0 = S, y1 = 0;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (d0[(y * S + x) * 4 + 3] > solid) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const span = Math.max(20, Math.hypot(x1 - x0, y1 - y0) * 0.82, x1 - x0, y1 - y0);
  const k = (S / REACH) * (animal ? 0.82 : 0.7) / span, cx = -((x0 + x1) / 2 - S / 2) * k, cy = -((y0 + y1) / 2 - S / 2) * k;
  const film = new Float32Array(S * S), hard = new Float32Array(S * S);
  const body = paint(first * k, cx, cy, false);
  for (let i = 0; i < S * S; i++) {
    const a = body[i * 4 + 3];
    film[i] = clamp((a - solid) / 60, 0, 1);
    // a cell has no bones: its walls and what was inside them are what stands out
    if (!animal) hard[i] = film[i] * clamp((body[i * 4] * 0.3 + body[i * 4 + 1] * 0.59 + body[i * 4 + 2] * 0.11) / 190 - 0.15, 0, 1);
  }
  if (animal) { const b = paint(first * k, cx, cy, true); for (let i = 0; i < S * S; i++) hard[i] = b[i * 4 + 3] / 255; }
  return { film: soften(film, 2), hard: soften(hard, 1) };
}

function soften(a: Float32Array, times: number): Float32Array {
  const b = new Float32Array(a.length);
  for (let n = 0; n < times; n++) {
    for (const step of [1, S]) {
      for (let i = step; i < a.length - step; i++) b[i] = (a[i - step] + a[i] * 2 + a[i + step]) / 4;
      a.set(b);
    }
  }
  return a;
}

function* bake(f: Fossil, wet: boolean): Generator<void, Stone> {
  const rnd = makeRng(9100 + f.run * 131);
  const look = buildPlayerLook(f.traits, f.era, FORM_BY_ID[f.form]);
  const { film, hard } = impress(look, -0.5 + (rnd() - 0.5) * 0.9);
  yield;
  // a slab split along its bed: straight breaks, a nearly flat face, and on one side the step down to the layer beneath
  const cuts: [number, number, number][] = [], n = 7 + Math.floor(rnd() * 3), a0 = rnd() * TAU, o = f.run * 7.3;
  for (let i = 0; i < n; i++) { const a = a0 + ((i + (rnd() - 0.5) * 0.8) / n) * TAU; cuts.push([Math.cos(a), Math.sin(a), 0.94 + rnd() * 0.13]); }
  const sa = 0.4 + rnd() * 0.9, sx = Math.cos(sa), sy = Math.sin(sa);
  const W = S + 1, ground = new Float32Array(W * W), tone = new Float32Array(W * W), patch = new Float32Array(W * W);
  for (let j = 0; j < W; j++) {
    for (let i = 0; i < W; i++) {
      const x = i * PX - REACH, y = j * PX - REACH, u = x * 0.8 - y * 0.6, w = x * 0.6 + y * 0.8, q = j * W + i;
      let e = 9;
      for (const c of cuts) e = Math.min(e, c[2] - c[0] * x - c[1] * y);
      if (e < -0.08) { ground[q] = -0.2; continue; }
      const chip = (valueNoise(u * 5 + o, w * 5) - 0.5) * 0.05 + (valueNoise(w * 15, u * 15 + o) - 0.5) * 0.018;
      e += chip;
      const face = 0.19 + (valueNoise(u * 1.8 + o, w * 1.8) - 0.5) * 0.045 + (valueNoise(u * 21, w * 21 + o) - 0.5) * 0.006;
      const step = 0.74 - (x * sx + y * sy) + (valueNoise(w * 3 + o, u * 3) - 0.5) * 0.3 + chip * 1.5;
      ground[q] = Math.min(e * 3.4, step > 0 ? Math.max(face - 0.06, Math.min(face, face - 0.06 + step * 3)) : face - 0.06 - (valueNoise(u * 6, w * 6 + o)) * 0.012);
      tone[q] = 0.8 + valueNoise(u * 44 + o, w * 44) * 0.18 + valueNoise(u * 4, w * 7 + o) * 0.24 - (step > 0 ? 0 : 0.08);
      patch[q] = 0.6 + 0.4 * valueNoise(u * 8 + 3, w * 8 + o);
    }
    if (j % 48 === 47) yield;
  }
  const at = (x: number, y: number) => Math.round((y + REACH) / PX) * W + Math.round((x + REACH) / PX);
  const print = (a: Float32Array, x: number, y: number) => {
    const i = Math.round((x + REACH) / PX), j = Math.round((y + REACH) / PX);
    return i < S && j < S ? a[j * S + i] : 0;
  };
  const base = hexToRgb(wet ? '#a3a893' : '#cdb892'), deep = hexToRgb(wet ? '#1c2420' : '#3f2817'), bone = hexToRgb(wet ? '#f3ecd0' : '#f4e4bc');
  const make = (shown: number) => sculpt(
    (x, y) => { const h = ground[at(x, y)]; return h > 0.05 ? h + print(hard, x, y) * 0.045 * shown - print(film, x, y) * 0.02 * shown : h; },
    (x, y, _h, nx, ny, nz, out) => {
      const q = at(x, y), lit = (0.2 + Math.max(0, nx * -0.52 + ny * -0.6 + nz * 0.61) * 1.15) * tone[q];
      // the film is patchy; bone is pale and takes the light
      const fk = print(film, x, y) * patch[q] * shown * 0.9, bk = clamp(print(hard, x, y) * 1.25, 0, 1) * shown * 0.94;
      for (let c = 0; c < 3; c++) {
        const v = base[c] + (deep[c] * 1.25 - base[c]) * fk;
        out[c] = (v + (bone[c] - v) * bk) * lit;
      }
      if (wet) { out[0] *= 0.74; out[1] *= 0.86; out[2] *= 0.88; }
    }, wet ? 0.4 : 0.5, S);
  const covered = make(0.16);
  yield;
  return { covered, open: make(1) };
}
