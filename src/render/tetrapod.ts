import { clamp, mixHex, rgba, TAU } from '../engine/math';
import type { Look } from './look';
import type { DrawOpts } from './organismDraw';
import { drawGlow } from './sprites';

/**
 * Four-limbed animals seen from above, drawn like plates in a natural-history atlas: an ink contour around
 * countershaded hide, a skull, neck, barrel and tail of their own proportions, and articulated limbs whose
 * feet are planted on the ground while the body moves over them.
 *
 * Proportions come straight from the Look (snout, head, neck, girth, tail, legLen, biped / erect / mammal),
 * so every species, every form and every mutation changes the silhouette rather than a decoration on it.
 */

const K = 30;
const SX = new Float32Array(K + 1), SY = new Float32Array(K + 1), SW = new Float32Array(K + 1);
const NX = new Float32Array(K + 1), NY = new Float32Array(K + 1);

/** Does this look get the four-limbed renderer? */
export function isTetrapod(l: Look) {
  return l.body === 'swimmer' && !!l.vertebrate && (l.legs || 0) >= 1 && !l.paddles;
}

const fract = (v: number) => v - Math.floor(v);
const ease = (u: number) => u * u * (3 - 2 * u);

interface Frame {
  L: number; nose: number; headL: number; neckL: number; torsoL: number; tailL: number;
  sShoulder: number; sHip: number; torsoW: number; headW: number;
}

/** Index of the spine sample at arc length s from the nose. */
function at(f: Frame, s: number) { return clamp(Math.round((s / f.L) * K), 0, K); }

export function drawTetrapod(ctx: CanvasRenderingContext2D, l: Look, r: number, o: DrawOpts, alpha: number) {
  const t = o.t, seed = o.seed;
  const ground = o.ground ?? 0;
  const spd = Math.min(1.5, o.speed);
  const detail = o.detail ?? 1;
  const lod = detail >= 0.5;
  const mammal = !!l.mammal, biped = !!l.biped, shell = !!l.shell;
  const bird = biped && !!l.beak;
  const erect = !!(l.erect || mammal) && !biped;
  const sprawl = !erect && !biped;
  const neck = clamp(l.neck || 0, 0, 1);
  const hw = l.head ?? 0.5;
  const snout = l.snout ?? (l.beak ? 0.4 : (l.jaw || 0) >= 2 ? 0.6 : 0.45);
  const girth = l.girth ?? 1;
  const tailK = l.tail ?? (mammal ? 0.8 : bird ? 0.25 : 1);
  const elong = clamp(l.elong, 0, 1.6);
  const legLen = l.legLen || 0.6;

  // ── proportions (arc lengths, nose → tail tip) ──
  const headL = r * (0.3 + 0.36 * snout + 0.12 * hw);
  const neckL = r * (0.06 + 1.55 * neck);
  const torsoL = r * (shell ? 1.05 : (biped ? 0.82 : 1.05) + elong * 0.3);
  const tailL = r * (0.95 + elong * 0.3) * tailK * (biped && !bird ? 1.3 : 1);
  const L = headL + neckL + torsoL + tailL;
  const f: Frame = { L, nose: torsoL * 0.5 + neckL + headL, headL, neckL, torsoL, tailL, sShoulder: headL + neckL + torsoL * 0.14, sHip: headL + neckL + torsoL * 0.86, torsoW: r * 0.56 * girth * (shell ? 1.15 : mammal ? 0.74 : 1), headW: r * (0.17 + 0.26 * hw) };
  const torsoW = f.torsoW;
  const neckW = r * (0.15 + 0.12 * hw) * (1 - 0.3 * neck) * (mammal ? 1.15 : 1);
  const tipW = f.headW * (l.beak ? 0.18 : 0.3 + 0.35 * (1 - snout));

  // ── gait ──
  // cadence follows speed; standing still the feet stay where they are
  const cadence = 0.5 + spd * (sprawl ? 2.2 : 1.7);
  const gait = (t + seed * 3.1) * cadence;
  const stride = r * legLen * (sprawl ? 0.85 : biped ? 1.35 : 1.05) * Math.min(1, spd * 1.4 + 0.02);
  const swim = 1 - ground;
  // the spine: a sprawler swings its whole body; an upright walker hardly sways; a swimmer undulates
  const sway = r * ((sprawl ? 0.1 : erect ? 0.025 : 0.035) * Math.min(1, spd + 0.15) * ground + 0.16 * swim * (0.3 + spd));
  for (let i = 0; i <= K; i++) {
    const s = (i / K) * L;
    const u = s / L;
    SX[i] = f.nose - s;
    // the head is held steady; the wave grows down the body into the tail
    const headHold = clamp((s - headL * 0.6) / (headL + neckL + torsoL * 0.3), 0, 1);
    const tailU = clamp((s - f.sHip) / tailL, 0, 1);
    SY[i] = Math.sin(u * 5.2 - gait * TAU * 0.5 + seed) * sway * headHold * (0.6 + tailU * 1.6)
      + Math.sin(t * 1.3 + seed * 2 + u * 3) * r * 0.06 * tailU * tailU;
    SW[i] = profile(s, f, torsoW, neckW, tipW, l, biped, shell, mammal) * (1 + (o.pulse || 0) * 0.06) * (1 + Math.sin(gait * TAU) * 0.012);
  }
  for (let i = 0; i <= K; i++) {
    const a = Math.max(0, i - 1), b = Math.min(K, i + 1);
    const tx = SX[b] - SX[a], ty = SY[b] - SY[a], tl = Math.hypot(tx, ty) || 1;
    NX[i] = -ty / tl; NY[i] = tx / tl;
  }

  if (o.bones) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    drawLimbs(ctx, l, r, f, { gait, stride, ground, sprawl, erect, biped, mammal, legLen, alpha, limbCol: '#fff', ink: '#fff', flank: '#fff', t, seed, spd, bones: true });
    drawSkeleton(ctx, r, f, shell);
    return;
  }

  // ── colours: hide countershaded from above ──
  const hide = l.membrane, dark = l.inner;
  const flank = mixHex(hide, '#fff6e6', 0.16);
  const back = mixHex(hide, dark, 0.32);
  const ridge = mixHex(dark, '#000000', 0.15);
  const ink = mixHex(dark, '#0a0806', 0.6);
  const limbCol = mixHex(hide, dark, 0.18);

  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  // ── shadow on the ground (the sun stands to the upper left of the world) ──
  if (ground > 0.02) {
    const ca = Math.cos(-o.angle), sa = Math.sin(-o.angle);
    const lift = r * (biped ? 0.36 : erect ? 0.28 : 0.16);
    const wx = lift * 0.62, wy = lift * 0.8;
    ctx.save();
    ctx.translate(wx * ca - wy * sa, wx * sa + wy * ca);
    bodyPath(ctx, 1.08);
    ctx.fillStyle = rgba('#05100a', 0.3 * ground * alpha);
    ctx.fill();
    // the soft edge of the shadow
    ctx.strokeStyle = rgba('#05100a', 0.09 * ground * alpha);
    for (const w of lod ? [0.12, 0.26] : [0.18]) { ctx.lineWidth = r * w; ctx.stroke(); }
    ctx.restore();
  }

  // ── wings spread in flight (bats, gliders, the first birds) ──
  const flier = !!l.wings && ((l.legs || 0) <= 1 || (mammal && !!l.wings) || (!l.feathers && !mammal));
  if (flier) drawSpreadWings(ctx, l, r, f, t, seed, alpha, mammal, ink);

  // ── tail ornaments drawn beneath the body ──
  if (l.feathers || bird) drawTailFan(ctx, l, r, t, seed, alpha, ink, bird);
  if (l.flukes) drawFlukes(ctx, l, r, t, seed, alpha, ink);

  // ── limbs ──
  drawLimbs(ctx, l, r, f, { gait, stride, ground, sprawl, erect, biped, mammal, legLen, alpha, limbCol, ink, flank, t, seed, spd });

  // ── frill fans out behind the skull ──
  if (l.frill) {
    const fi = at(f, headL * 0.95), fr = Math.max(SW[fi] * 2.1, r * 0.42);
    ctx.save();
    ctx.translate(SX[fi], SY[fi]);
    ctx.fillStyle = rgba(mixHex(l.glow, hide, 0.45), (0.75 + 0.25 * ground) * alpha);
    ctx.strokeStyle = rgba(ink, 0.8 * alpha);
    ctx.lineWidth = Math.max(0.6, r * 0.022);
    ctx.beginPath();
    for (let k = 0; k <= 16; k++) {
      const a = Math.PI * 0.5 + (k / 16) * Math.PI;
      const rr = fr * (k % 2 ? 0.88 : 1);
      if (k === 0) ctx.moveTo(Math.cos(a) * rr * 0.6, Math.sin(a) * rr); else ctx.lineTo(Math.cos(a) * rr * 0.6, Math.sin(a) * rr);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  // ── the body ──
  bodyPath(ctx, 1);
  ctx.fillStyle = rgba(flank, alpha);
  ctx.fill();
  ctx.save();
  bodyPath(ctx, 1);
  ctx.clip();
  // dorsal band and spine ridge: the back is darker than the flanks, as in nearly every animal seen from above
  bodyPath(ctx, 0.66);
  ctx.fillStyle = rgba(hide, alpha);
  ctx.fill();
  bodyPath(ctx, 0.36);
  ctx.fillStyle = rgba(back, 0.85 * alpha);
  ctx.fill();
  if (lod) {
    drawPattern(ctx, l, r, f, alpha);
    // fine texture (hair, feathers, scales) only where it can be seen
    if (detail >= 0.9) drawSkin(ctx, l, r, f, t, alpha, ink, mammal, biped);
  }
  // the spine
  ctx.strokeStyle = rgba(ridge, 0.35 * alpha);
  ctx.lineWidth = Math.max(0.6, r * 0.05);
  ctx.beginPath();
  for (let i = at(f, headL * 0.7); i <= at(f, L * 0.97); i++) { if (i === at(f, headL * 0.7)) ctx.moveTo(SX[i], SY[i]); else ctx.lineTo(SX[i], SY[i]); }
  ctx.stroke();
  // light from the upper left of the world: a soft highlight on that side, shade on the other
  const ca = Math.cos(-o.angle), sa = Math.sin(-o.angle);
  const lx = -0.5 * r * ca + 0.6 * r * sa, ly = -0.5 * r * sa - 0.6 * r * ca;
  const g = ctx.createRadialGradient(lx * 0.8, ly * 0.8, r * 0.05, 0, 0, r * 1.6);
  g.addColorStop(0, rgba('#fffaf0', 0.2 * alpha));
  g.addColorStop(0.5, rgba('#fffaf0', 0));
  g.addColorStop(1, rgba('#000000', 0.22 * alpha));
  ctx.fillStyle = g;
  ctx.fillRect(-L, -L, L * 2, L * 2);
  shadeVolume(ctx, SX, SY, NX, NY, SW, K, o.angle, alpha, detail >= 0.9);
  // wet skin in the water
  if (swim > 0.3) {
    ctx.fillStyle = rgba('#d8f6ff', 0.1 * swim * alpha);
    bodyPath(ctx, 0.5);
    ctx.fill();
  }
  ctx.restore();
  // ink contour
  bodyPath(ctx, 1);
  ctx.strokeStyle = rgba(ink, 0.78 * alpha);
  ctx.lineWidth = Math.max(0.7, r * 0.026);
  ctx.stroke();
  if (o.harden && o.harden > 0) {
    ctx.lineWidth = Math.max(1, r * 0.1);
    ctx.strokeStyle = rgba('#fff2c0', 0.7 * o.harden * alpha);
    ctx.stroke();
  }

  // ── on the back ──
  if (shell) drawShell(ctx, l, r, f, alpha, ink);
  if (bird || (l.wings && l.feathers && !flier)) drawFoldedWings(ctx, l, r, f, alpha, ink);
  drawBackStructures(ctx, l, r, f, t, seed, alpha, ink, ground);

  // ── head ──
  drawHead(ctx, l, r, f, t, seed, alpha, ink, { mammal, bird, snout, hw, tipW, eng: o.engulf || 0 });

  // kin travelling with a social animal are drawn by the renderer as satellites; the lure of the deep still shines
  if (l.lure) {
    ctx.globalCompositeOperation = 'lighter';
    const pulse = 0.5 + 0.5 * Math.sin(t * 3);
    drawGlow(ctx, l.glow, f.nose + r * 0.12, 0, r * (0.3 + pulse * 0.2), (0.35 + pulse * 0.3) * alpha);
    ctx.globalCompositeOperation = 'source-over';
  }
}

/**
 * Give a body its roundness: the flank turned from the sun rolls into shade and the one toward it catches light.
 * Works on any spine (points, normals, half-widths), so each part of a curving body is lit by where it faces.
 * Call inside the body's clip.
 */
export function shadeVolume(ctx: CanvasRenderingContext2D, X: ArrayLike<number>, Y: ArrayLike<number>, nx: ArrayLike<number>, ny: ArrayLike<number>, W: ArrayLike<number>, n: number, angle: number, alpha: number, fine: boolean) {
  const c = Math.cos(-angle), s = Math.sin(-angle);
  const ux = -0.655 * c + 0.756 * s, uy = -0.655 * s - 0.756 * c; // toward the sun, in the body's frame
  const side = (sign: number, reach: number) => {
    ctx.beginPath();
    for (let i = 0; i <= n; i++) { const f = nx[i] * ux + ny[i] * uy, e = (f < 0 ? -1 : 1) * sign * W[i] * 1.12; if (i === 0) ctx.moveTo(X[i] + nx[i] * e, Y[i] + ny[i] * e); else ctx.lineTo(X[i] + nx[i] * e, Y[i] + ny[i] * e); }
    for (let i = n; i >= 0; i--) { const f = nx[i] * ux + ny[i] * uy, e = (f < 0 ? -1 : 1) * sign * W[i] * (1.12 - Math.min(1, Math.abs(f) * 1.25) * reach); ctx.lineTo(X[i] + nx[i] * e, Y[i] + ny[i] * e); }
    ctx.closePath(); ctx.fill();
  };
  const steps = fine ? 10 : 3;
  ctx.fillStyle = rgba('#0a1020', (fine ? 0.055 : 0.15) * alpha);
  for (let q = 1; q <= steps; q++) side(-1, 0.24 + (q / steps) * 0.86);
  ctx.fillStyle = rgba('#fff3d6', (fine ? 0.045 : 0.11) * alpha);
  for (let q = 1; q <= steps - 1; q++) side(1, 0.2 + (q / steps) * 0.55);
}

/** Half-width of the body at arc length s. */
function profile(s: number, f: Frame, torsoW: number, neckW: number, tipW: number, l: Look, biped: boolean, shell: boolean, mammal: boolean) {
  const { headL, neckL, torsoL, tailL } = f;
  const hW = f.headW;
  if (s < headL) {
    // snout tip → widest across the cheeks → back of the skull
    const u = s / headL;
    const peak = 0.68;
    if (u < peak) return tipW + (hW - tipW) * Math.sin((u / peak) * Math.PI * 0.5) ** (l.beak ? 1.6 : 0.9);
    return hW - (hW - Math.max(neckW, hW * 0.72)) * ease((u - peak) / (1 - peak));
  }
  if (s < headL + neckL) {
    const u = (s - headL) / neckL;
    const base = Math.max(neckW, hW * 0.72);
    return base + (neckW - base) * ease(Math.min(1, u * 2.5)) + (torsoW * 0.62 - neckW) * ease(clamp((u - 0.62) / 0.38, 0, 1));
  }
  if (s < headL + neckL + torsoL) {
    const u = (s - headL - neckL) / torsoL;
    if (shell) return torsoW * (0.55 + 0.45 * Math.sin(Math.min(1, u * 1.08) * Math.PI) ** 0.55);
    // chest, belly and hips: a mammal is barrel-chested; a biped carries its mass over the hips
    const chest = biped ? 0.72 : mammal ? 0.92 : 0.84;
    const hips = biped ? 0.9 : 0.8;
    const belly = 1;
    let v = u < 0.5 ? chest + (belly - chest) * ease(u / 0.5) : belly + (hips - belly) * ease((u - 0.5) / 0.5);
    // a mammal from above: shoulder blades, a waist, then the haunches
    if (mammal && !biped) v = 0.86 + 0.14 * Math.exp(-(((u - 0.22) / 0.16) ** 2)) + 0.16 * Math.exp(-(((u - 0.74) / 0.14) ** 2)) - 0.04;
    const shoulderIn = u < 0.1 ? 0.62 + 0.38 * ease(u / 0.1) : 1;
    // a mammal or a bird has a rounded rump; the tail grows out of it rather than tapering on from the hips
    const roundRump = (mammal && !l.flukes && (l.fur ?? 0) > 0) || (biped && !!l.beak);
    const rump = roundRump && u > 0.78 ? 1 - 0.62 * ease((u - 0.78) / 0.22) : 1;
    return torsoW * v * shoulderIn * rump;
  }
  // tail: from the hips to a fine point
  const u = clamp((s - headL - neckL - torsoL) / tailL, 0, 1);
  const thinTail = (mammal && !l.flukes && (l.fur ?? 0) > 0) || (biped && !!l.beak);
  const base = torsoW * (thinTail ? 0.2 : biped ? 0.62 : 0.55) * (l.tailClub ? 0.95 : 1) * (l.primate ? 0.8 : 1);
  const tip = (l.tail ?? 1) > 1.2 && mammal ? 0.05 : 0.025;
  return Math.max(torsoW * tip, base * Math.pow(1 - u, thinTail ? 0.6 : 1.15));
}

/** Trace the body outline; k scales the half-width (for the dorsal band and shadow). */
function bodyPath(ctx: CanvasRenderingContext2D, k: number) {
  ctx.beginPath();
  ctx.moveTo(SX[0] + SW[0] * 0.3 * k, SY[0]);
  for (const side of [1, -1]) {
    const from = side > 0 ? 0 : K, to = side > 0 ? K : 0, step = side > 0 ? 1 : -1;
    for (let i = from; i !== to; i += step) {
      const j = i + step;
      const ax = SX[i] + NX[i] * SW[i] * side * k, ay = SY[i] + NY[i] * SW[i] * side * k;
      const qx = SX[j] + NX[j] * SW[j] * side * k, qy = SY[j] + NY[j] * SW[j] * side * k;
      ctx.quadraticCurveTo(ax, ay, (ax + qx) / 2, (ay + qy) / 2);
    }
    const ex = SX[to] + NX[to] * SW[to] * side * k, ey = SY[to] + NY[to] * SW[to] * side * k;
    ctx.lineTo(ex, ey);
  }
  ctx.closePath();
}

interface LimbOpts {
  gait: number; stride: number; ground: number; sprawl: boolean; erect: boolean; biped: boolean; mammal: boolean;
  legLen: number; alpha: number; limbCol: string; ink: string; flank: string; t: number; seed: number; spd: number;
  bones?: boolean;
}

/**
 * Limbs with two bones and a foot. Each foot is planted (moving backward under the body at walking speed)
 * for most of its cycle, then lifted and swung forward; the knee or elbow is solved from the bone lengths.
 */
function drawLimbs(ctx: CanvasRenderingContext2D, l: Look, r: number, f: Frame, p: LimbOpts) {
  const { sprawl, erect, biped, mammal, legLen, alpha, ink } = p;
  const limbs: { s: number; fore: boolean; phase: number; arm?: boolean; scale: number }[] = biped
    ? [{ s: f.sShoulder + r * 0.04, fore: true, phase: 0, arm: true, scale: 0.42 }, { s: f.sHip - r * 0.06, fore: false, phase: 0, scale: 1.15 }]
    : [{ s: f.sShoulder, fore: true, phase: 0.25, scale: 1 }, { s: f.sHip, fore: false, phase: 0, scale: 1 }];
  const hooves = !!l.hooves, primate = !!l.primate, diggers = !!l.diggers;
  const pad = erect && !mammal; // graviportal reptile feet: sauropods, stegosaurs, ankylosaurs
  for (const lb of limbs) {
    const i = at(f, lb.s);
    for (const side of [-1, 1]) {
      const ox = NX[i] * side, oy = NY[i] * side;
      const edge = SW[i];
      const ax = SX[i] + ox * edge * (sprawl ? 0.62 : 0.46), ay = SY[i] + oy * edge * (sprawl ? 0.62 : 0.46);
      const len = r * legLen * lb.scale * (lb.fore && !biped && mammal ? 0.95 : 1);
      // seen from above, a leg under the body is foreshortened: it mostly goes down, into the ground
      const up = len * (sprawl || lb.arm ? 0.55 : 0.44), lo = len * (sprawl || lb.arm ? 0.5 : 0.42);
      // foot cycle: planted for 62% of the stride, then swung forward and set down
      const ph = fract(p.gait + lb.phase + (side > 0 ? 0.5 : 0));
      const duty = 0.62;
      let fx: number, lift: number;
      if (lb.arm) { fx = 0; lift = 0; }
      else if (ph < duty) { fx = p.stride * (0.5 - ph / duty); lift = 0; }
      else { const u = (ph - duty) / (1 - duty); fx = p.stride * (-0.5 + ease(u)); lift = Math.sin(u * Math.PI); }
      // where the foot rests: far out to the side for a sprawler, beside the body for an upright walker
      const reachOut = lb.arm ? len * 0.55 : sprawl ? edge * 0.45 + len * 0.72 : biped ? edge * 0.62 + len * 0.16 : edge * 0.78 + len * 0.16;
      const fwd = lb.arm ? len * 0.75 : sprawl ? (lb.fore ? len * 0.35 : -len * 0.05) : lb.fore ? len * 0.12 : len * 0.04;
      let footX = ax + fwd + fx + ox * reachOut, footY = ay + oy * reachOut;
      // swimming: legs fold back along the flanks and paddle gently
      if (p.ground < 1) {
        const paddle = Math.sin(p.t * 3 + lb.phase * 6 + side) * len * 0.15;
        const tx = ax - len * 0.75 + paddle, ty = ay + oy * (len * 0.35);
        const g = p.ground;
        footX = tx + (footX - tx) * g; footY = ty + (footY - ty) * g;
      }
      // two-bone solve: knees point forward on hind legs, elbows back on forelegs (outward too, for a sprawler)
      let dx = footX - ax, dy = footY - ay;
      let d = Math.hypot(dx, dy) || 1;
      const maxD = (up + lo) * 0.995;
      if (d > maxD) { footX = ax + dx / d * maxD; footY = ay + dy / d * maxD; dx = footX - ax; dy = footY - ay; d = maxD; }
      const along = (up * up - lo * lo + d * d) / (2 * d);
      const h = Math.sqrt(Math.max(0, up * up - along * along));
      const ux = dx / d, uy = dy / d;
      let px = -uy, py = ux;
      const wantFwd = lb.fore ? -1 : 1;
      if (px * wantFwd < 0) { px = -px; py = -py; }
      const kx = ax + ux * along + px * h * (sprawl ? 0.8 : 0.55), ky = ay + uy * along + py * h * (sprawl ? 0.8 : 0.55);
      if (p.bones) {
        const w = r * (lb.arm ? 0.022 : 0.042), toe = r * (lb.arm ? 0.08 : biped ? 0.17 : 0.13), side1 = side * (NY[i] >= 0 ? 1 : -1);
        ctx.strokeStyle = ctx.fillStyle = '#fff';
        // from the girdle to the knee, two bones below it, the joints, and the toes
        ctx.lineWidth = w * 1.5; ctx.beginPath(); ctx.moveTo(SX[i] + ox * edge * 0.22, SY[i] + oy * edge * 0.22); ctx.lineTo(kx, ky); ctx.stroke();
        ctx.lineWidth = w * 0.7; ctx.beginPath();
        for (const q of [-1, 1]) { const nx = -(footY - ky) / (lo || 1) * w * 0.8 * q, ny = (footX - kx) / (lo || 1) * w * 0.8 * q; ctx.moveTo(kx + nx, ky + ny); ctx.lineTo(footX + nx, footY + ny); }
        for (let k = -2; k <= 2; k++) { const a = k * 0.32 + side1 * 0.15; ctx.moveTo(footX, footY); ctx.lineTo(footX + Math.cos(a) * toe, footY + Math.sin(a) * toe); }
        ctx.stroke();
        for (const [x, y] of [[kx, ky], [footX, footY]]) { ctx.beginPath(); ctx.arc(x, y, w * 1.15, 0, TAU); ctx.fill(); }
        continue;
      }
      // widths: a thigh has muscle in it; the shin is slender; a raised foot is closer to the eye
      const w0 = r * (lb.arm ? 0.055 : biped ? 0.13 : sprawl ? 0.11 : 0.125) * Math.sqrt(lb.scale) * (l.girth ?? 1) ** 0.5;
      const w1 = w0 * (hooves ? 0.42 : 0.6);
      const near = 1 + lift * 0.14;
      ctx.lineCap = 'round';
      // muscle mass at the hip or shoulder
      if (!lb.arm) {
        ctx.fillStyle = rgba(ink, 0.85 * alpha);
        ctx.beginPath(); ctx.ellipse((ax + kx) / 2, (ay + ky) / 2, Math.hypot(kx - ax, ky - ay) * 0.5 + w0 * 0.4 + r * 0.02, w0 * 0.9 + r * 0.02, Math.atan2(ky - ay, kx - ax), 0, TAU); ctx.fill();
      }
      for (const pass of [0, 1]) {
        const ext = pass ? 0 : r * 0.028;
        ctx.strokeStyle = rgba(pass ? p.limbCol : ink, (pass ? 1 : 0.85) * alpha);
        ctx.lineWidth = Math.max(0.7, w0 * 2 * near + ext * 2);
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(kx, ky); ctx.stroke();
        ctx.lineWidth = Math.max(0.6, w1 * 2 * near + ext * 2);
        ctx.beginPath(); ctx.moveTo(kx, ky); ctx.lineTo(footX, footY); ctx.stroke();
        if (!lb.arm && pass) {
          ctx.fillStyle = rgba(p.limbCol, alpha);
          ctx.beginPath(); ctx.ellipse((ax + kx) / 2, (ay + ky) / 2, Math.hypot(kx - ax, ky - ay) * 0.5 + w0 * 0.4, w0 * 0.9, Math.atan2(ky - ay, kx - ax), 0, TAU); ctx.fill();
        }
      }
      // a highlight down the front of the limb
      ctx.strokeStyle = rgba(p.flank, 0.4 * alpha);
      ctx.lineWidth = Math.max(0.4, w1 * 0.5);
      ctx.beginPath(); ctx.moveTo(kx + px * w1 * 0.3, ky + py * w1 * 0.3); ctx.lineTo(footX + px * w1 * 0.3, footY + py * w1 * 0.3); ctx.stroke();
      drawFoot(ctx, l, r, footX, footY, side * (NY[i] >= 0 ? 1 : -1), lb, { biped, sprawl, pad, hooves, primate, diggers: diggers && lb.fore, mammal, alpha, ink, col: p.limbCol, near, w: w1 });
    }
  }
}

/** Skull, backbone, ribs and girdles along the spine that was just laid out (flat white; the stone gives it light). */
function drawSkeleton(ctx: CanvasRenderingContext2D, r: number, f: Frame, shell: boolean) {
  const pt = (s: number, side: number) => {
    const q = clamp((s / f.L) * K, 0, K - 1e-4), i = Math.floor(q), k = q - i, m = (a: Float32Array) => a[i] + (a[i + 1] - a[i]) * k;
    const w = m(SW) * side;
    return [m(SX) + m(NX) * w, m(SY) + m(NY) * w, m(SW)] as const;
  };
  const line = (pts: (readonly [number, number, number])[], w: number) => { ctx.lineWidth = w; ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke(); };
  ctx.strokeStyle = ctx.fillStyle = '#fff';
  // the skull: its outline, with the orbits, the openings behind them and the nostrils let through to the stone
  ctx.beginPath();
  for (let i = 0; i <= 10; i++) { const q = pt((f.headL * 0.94 * i) / 10, 0.9); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }
  for (let i = 10; i >= 0; i--) { const q = pt((f.headL * 0.94 * i) / 10, -0.9); ctx.lineTo(q[0], q[1]); }
  ctx.closePath(); ctx.fill();
  ctx.globalCompositeOperation = 'destination-out';
  for (const side of [-1, 1]) for (const [u, k, size] of [[0.56, 0.52, 0.27], [0.84, 0.4, 0.17], [0.16, 0.34, 0.1]]) {
    const q = pt(f.headL * u, k * side);
    ctx.beginPath(); ctx.ellipse(q[0], q[1], f.headW * size * 1.15, f.headW * size, 0, 0, TAU); ctx.fill();
  }
  ctx.globalCompositeOperation = 'source-over';
  // vertebrae: neck, back, and a tail that thins to nothing
  const step = r * 0.105;
  for (let s = f.headL * 1.02; s < f.L * 0.985; s += step * (s > f.sHip ? 0.92 : 1)) {
    const tail = clamp((s - f.sHip) / Math.max(1, f.L - f.sHip), 0, 1), q = pt(s, 0), w = Math.max(r * 0.014, r * 0.05 * (1 - tail * 0.85));
    ctx.beginPath(); ctx.arc(q[0], q[1], w, 0, TAU); ctx.fill();
    const reach = Math.min(0.5, (w * 1.9) / Math.max(1e-3, q[2]));
    line([pt(s + step * 0.2, -reach), q, pt(s + step * 0.2, reach)], w * 0.6);
  }
  // ribs (a turtle's are fused into its shell, and reach the rim)
  const n = shell ? 9 : 12, from = f.sShoulder - f.torsoL * 0.02, to = shell ? f.sHip : f.sHip - f.torsoL * 0.16;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1), s = from + (to - from) * u, out = shell ? 0.94 : 0.62 + 0.26 * Math.sin(u * Math.PI);
    for (const side of [-1, 1]) line([pt(s, 0), pt(s + r * 0.01, out * 0.45 * side), pt(s + r * 0.06, out * 0.85 * side), pt(s + r * 0.13, out * side)], r * (shell ? 0.05 : 0.03));
  }
  if (shell) for (const side of [-1, 1]) line(Array.from({ length: 13 }, (_, i) => pt(from + ((to - from + r * 0.1) * i) / 12, 0.95 * side)), r * 0.06);
  // shoulder blades and hips
  for (const side of [-1, 1]) {
    line([pt(f.sShoulder - r * 0.05, 0.3 * side), pt(f.sShoulder + r * 0.16, 0.5 * side)], r * 0.07);
    line([pt(f.sHip - r * 0.16, 0.36 * side), pt(f.sHip, 0.26 * side), pt(f.sHip + r * 0.14, 0.4 * side)], r * 0.075);
  }
}

function drawFoot(ctx: CanvasRenderingContext2D, l: Look, r: number, x: number, y: number, out: number, lb: { arm?: boolean; fore: boolean }, o: { biped: boolean; sprawl: boolean; pad: boolean; hooves: boolean; primate: boolean; diggers: boolean; mammal: boolean; alpha: number; ink: string; col: string; near: number; w: number }) {
  const { alpha, ink } = o;
  const claw = mixHex(l.membrane, '#fff4dc', 0.55);
  const s = r * o.near;
  ctx.lineCap = 'round';
  if (o.hooves && !lb.arm) {
    ctx.fillStyle = rgba('#2a2420', alpha);
    ctx.beginPath(); ctx.ellipse(x + s * 0.03, y, s * 0.075, s * 0.06, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = rgba('#5a5048', alpha); ctx.lineWidth = Math.max(0.4, s * 0.012);
    ctx.beginPath(); ctx.moveTo(x + s * 0.09, y); ctx.lineTo(x - s * 0.02, y); ctx.stroke();
    return;
  }
  if (o.pad && !lb.arm) {
    // a round, elephantine pad with stubby nails
    ctx.fillStyle = rgba(ink, 0.9 * alpha);
    ctx.beginPath(); ctx.arc(x, y, o.w * 1.25 + s * 0.02, 0, TAU); ctx.fill();
    ctx.fillStyle = rgba(o.col, alpha);
    ctx.beginPath(); ctx.arc(x, y, o.w * 1.25, 0, TAU); ctx.fill();
    ctx.fillStyle = rgba(claw, alpha);
    for (let d = -1; d <= 1; d++) { const a = d * 0.6; ctx.beginPath(); ctx.arc(x + Math.cos(a) * o.w * 1.2, y + Math.sin(a) * o.w * 1.2, s * 0.025, 0, TAU); ctx.fill(); }
    return;
  }
  let toes: number[], tl: number;
  if (lb.arm) { toes = [-0.4, 0, 0.4]; tl = s * 0.08; }
  else if (o.biped) { toes = [-0.42, 0, 0.42]; tl = s * (l.beak ? 0.2 : 0.17); }
  else if (o.primate) { toes = [-0.9, -0.3, 0, 0.3, 0.6]; tl = s * 0.12; }
  else if (o.diggers) { toes = [-0.45, 0, 0.45]; tl = s * 0.13; }
  else if (o.mammal) { toes = [-0.45, -0.15, 0.15, 0.45]; tl = s * 0.06; }
  else { toes = [-0.75, -0.35, 0, 0.35, 0.7]; tl = s * 0.11; }
  ctx.strokeStyle = rgba(o.col, alpha);
  ctx.lineWidth = Math.max(0.5, s * (o.biped ? 0.05 : o.mammal ? 0.06 : 0.04));
  ctx.beginPath();
  for (const a0 of toes) { const a = a0 + out * 0.15; ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * tl, y + Math.sin(a) * tl); }
  if (o.biped && !lb.arm) { ctx.moveTo(x, y); ctx.lineTo(x - tl * 0.4, y + out * tl * 0.12); }
  ctx.stroke();
  // claws (a mammal's paw shows little toe pads instead)
  if (o.mammal && !o.diggers && !o.primate && !lb.arm) {
    ctx.fillStyle = rgba(mixHex(o.col, '#000000', 0.35), alpha);
    for (const a0 of toes) { const a = a0 + out * 0.15; ctx.beginPath(); ctx.arc(x + Math.cos(a) * tl, y + Math.sin(a) * tl, s * 0.03, 0, TAU); ctx.fill(); }
  } else {
    ctx.strokeStyle = rgba(claw, alpha);
    ctx.lineWidth = Math.max(0.4, s * (o.diggers ? 0.035 : 0.018));
    ctx.beginPath();
    for (const a0 of toes) {
      const a = a0 + out * 0.15, cx = x + Math.cos(a) * tl, cy = y + Math.sin(a) * tl, cl = tl * (o.diggers ? 0.6 : 0.3);
      ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * cl, cy + Math.sin(a) * cl);
    }
    ctx.stroke();
  }
  if (l.sickle && o.biped && !lb.arm) {
    // the killing claw, held clear of the ground on the second toe
    ctx.strokeStyle = rgba('#fff8e8', 0.98 * alpha);
    ctx.lineWidth = Math.max(0.6, s * 0.04);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + tl * 0.5, y + out * tl * 0.9, x + tl * 0.95, y + out * tl * 0.55); ctx.stroke();
  }
  void ink;
}

/** Skin, scales, feathers or fur over the body (clipped to it). */
function drawSkin(ctx: CanvasRenderingContext2D, l: Look, r: number, f: Frame, t: number, alpha: number, ink: string, mammal: boolean, biped: boolean) {
  const i0 = at(f, f.headL * 0.85), i1 = at(f, f.L * 0.94);
  if (l.mottled) {
    ctx.fillStyle = rgba(mixHex(l.inner, '#000000', 0.2), 0.22 * alpha);
    ctx.beginPath();
    for (let k = 0; k < 22; k++) {
      const i = i0 + ((k * 7) % Math.max(1, i1 - i0));
      const off = (((k * 0.618) % 1) - 0.5) * 1.5;
      const x = SX[i] + NX[i] * SW[i] * off, y = SY[i] + NY[i] * SW[i] * off, rr = r * (0.035 + (k % 3) * 0.018);
      ctx.moveTo(x + rr, y); ctx.ellipse(x, y, rr * 1.4, rr, k, 0, TAU);
    }
    ctx.fill();
  }
  const fur = l.fur || 0;
  if (fur > 0) {
    // hair lies back along the body; a little longer and shaggier for a dense coat
    const len = r * (0.07 + 0.04 * fur);
    ctx.lineWidth = Math.max(0.4, r * 0.014);
    for (const [col, a, ph] of [[mixHex(l.inner, '#000000', 0.15), 0.32, 0], [mixHex(l.membrane, '#fffaf0', 0.3), 0.26, 0.5]] as const) {
      ctx.strokeStyle = rgba(col, a * alpha);
      ctx.beginPath();
      for (let i = i0; i < i1; i++) {
        const ti = Math.min(K, i + 1);
        const dx = SX[ti] - SX[i], dy = SY[ti] - SY[i], dl = Math.hypot(dx, dy) || 1;
        for (let q = -2; q <= 2; q++) {
          const off = (q + ph + ((i * 0.37) % 0.5)) / 2.5;
          const bx = SX[i] + NX[i] * SW[i] * off, by = SY[i] + NY[i] * SW[i] * off;
          const flare = off * 0.6;
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + (dx / dl) * len + NX[i] * len * flare, by + (dy / dl) * len + NY[i] * len * flare);
        }
      }
      ctx.stroke();
    }
  } else if (l.feathers) {
    // contour feathers: overlapping chevrons, each pointing back
    const fl = r * 0.09;
    ctx.lineWidth = Math.max(0.4, r * 0.012);
    ctx.strokeStyle = rgba(mixHex(l.inner, '#000000', 0.1), 0.4 * alpha);
    ctx.beginPath();
    for (let i = i0; i < i1; i += 1) {
      for (let q = -2; q <= 2; q++) {
        const off = (q + (i % 2) * 0.5) / 2.6;
        const bx = SX[i] + NX[i] * SW[i] * off, by = SY[i] + NY[i] * SW[i] * off;
        ctx.moveTo(bx - fl + NX[i] * fl * 0.5, by + NY[i] * fl * 0.5);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx - fl - NX[i] * fl * 0.5, by - NY[i] * fl * 0.5);
      }
    }
    ctx.stroke();
  } else if (l.scales) {
    // a pavement of small scales: a light rim and a dark centre, in staggered rows
    ctx.fillStyle = rgba(mixHex(l.inner, '#000000', 0.25), 0.13 * alpha);
    ctx.beginPath();
    for (let i = i0; i < i1; i++) {
      const n = Math.max(2, Math.round(SW[i] / (r * 0.09)));
      for (let q = -n; q <= n; q++) {
        const j = Math.sin(i * 12.9898 + q * 78.233) * 0.5;
        const off = (q + (i % 2) * 0.5 + j * 0.4) / (n + 0.5);
        if (Math.abs(off) > 0.92) continue;
        const x = SX[i] + NX[i] * SW[i] * off, y = SY[i] + NY[i] * SW[i] * off, rr = r * (0.018 + Math.abs(j) * 0.014);
        ctx.moveTo(x + rr, y); ctx.arc(x, y, rr, 0, TAU);
      }
    }
    ctx.fill();
  }
  void t; void ink; void mammal; void biped;
}

/** Coat and skin patterns, laid across the back. */
function drawPattern(ctx: CanvasRenderingContext2D, l: Look, r: number, f: Frame, alpha: number) {
  if (!l.pattern) return;
  const col = l.patternColor || mixHex(l.inner, '#0a0806', 0.35);
  const i0 = at(f, f.headL + f.neckL * 0.5), i1 = at(f, f.L * 0.97);
  ctx.fillStyle = rgba(col, 0.42 * alpha);
  ctx.beginPath();
  if (l.pattern === 'bands') {
    // transverse bars across the back and on down the tail
    for (let i = i0; i < i1 - 1; i += 2) {
      const j = i + 1, w = 1.1;
      ctx.moveTo(SX[i] + NX[i] * SW[i] * w, SY[i] + NY[i] * SW[i] * w);
      ctx.lineTo(SX[j] + NX[j] * SW[j] * w, SY[j] + NY[j] * SW[j] * w);
      ctx.lineTo(SX[j] - NX[j] * SW[j] * w, SY[j] - NY[j] * SW[j] * w);
      ctx.lineTo(SX[i] - NX[i] * SW[i] * w, SY[i] - NY[i] * SW[i] * w);
      ctx.closePath();
    }
  } else if (l.pattern === 'spots') {
    for (let i = i0; i < i1; i++) {
      for (let q = -2; q <= 2; q++) {
        if ((i + q) % 2) continue;
        const off = q / 2.6, x = SX[i] + NX[i] * SW[i] * off, y = SY[i] + NY[i] * SW[i] * off, rr = r * 0.045 * (1 - Math.abs(off) * 0.4);
        ctx.moveTo(x + rr, y); ctx.ellipse(x, y, rr * 1.3, rr, 0, 0, TAU);
      }
    }
  } else if (l.pattern === 'saddle') {
    const i = at(f, f.headL + f.neckL + f.torsoL * 0.55), w = SW[i];
    ctx.fillStyle = rgba(col, 0.26 * alpha);
    ctx.ellipse(SX[i], SY[i], f.torsoL * 0.42, w * 0.62, Math.atan2(-NX[i], NY[i]), 0, TAU);
  }
  ctx.fill();
  if (l.pattern === 'stripes') {
    ctx.lineWidth = Math.max(0.6, r * 0.05);
    for (const [off, c, a] of [[0.42, col, 0.5], [-0.42, col, 0.5], [0.62, '#fff4dc', 0.35], [-0.62, '#fff4dc', 0.35]] as const) {
      ctx.strokeStyle = rgba(c, a * alpha);
      ctx.beginPath();
      for (let i = i0; i <= at(f, f.headL + f.neckL + f.torsoL); i++) { const x = SX[i] + NX[i] * SW[i] * off, y = SY[i] + NY[i] * SW[i] * off; if (i === i0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
      ctx.stroke();
    }
  }
}

/** Sails, plates, spines, armour, quills and moss along the back. */
function drawBackStructures(ctx: CanvasRenderingContext2D, l: Look, r: number, f: Frame, t: number, seed: number, alpha: number, ink: string, ground: number) {
  const bone = mixHex(l.membrane, '#f4ead0', 0.5);
  const tStart = at(f, f.headL + f.neckL), tEnd = at(f, f.headL + f.neckL + f.torsoL);
  const skinA = (a: number) => a + (1 - a) * 0.6 * ground;
  if (l.osteoderms && !l.shell) {
    // rows of keeled scutes, and a spike at every flank
    ctx.lineWidth = Math.max(0.4, r * 0.014);
    for (let i = at(f, f.headL * 1.05); i < at(f, f.L * 0.9); i++) {
      if (SW[i] < r * 0.06) continue;
      ctx.fillStyle = rgba(bone, 0.6 * alpha);
      ctx.strokeStyle = rgba(ink, 0.6 * alpha);
      const sw = (f.L / K) * 0.34;
      for (const q of i % 2 ? [-0.5, 0, 0.5] : [-0.72, -0.24, 0.24, 0.72]) {
        const x = SX[i] + NX[i] * SW[i] * q, y = SY[i] + NY[i] * SW[i] * q;
        ctx.beginPath(); ctx.ellipse(x, y, sw, SW[i] * 0.16, Math.atan2(-NX[i], NY[i]) + Math.PI / 2, 0, TAU); ctx.fill(); ctx.stroke();
      }
      if (i >= tStart && i <= tEnd + 4 && i % 2 === 0) {
        ctx.fillStyle = rgba(bone, 0.95 * alpha);
        for (const side of [-1, 1]) {
          const bx = SX[i] + NX[i] * SW[i] * 0.95 * side, by = SY[i] + NY[i] * SW[i] * 0.95 * side, sl = r * 0.16;
          ctx.beginPath(); ctx.moveTo(bx + sl * 0.35, by); ctx.lineTo(bx + NX[i] * sl * side - sl * 0.25, by + NY[i] * sl * side); ctx.lineTo(bx - sl * 0.35, by); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
      }
    }
  }
  if (l.sail) {
    // neural spines webbed with skin, seen from above as a tall fan leaning with the light
    const a0 = at(f, f.headL + f.neckL + f.torsoL * 0.05), a1 = at(f, f.headL + f.neckL + f.torsoL * 1.05);
    const h = r * (0.42 + 0.22 * l.sail);
    const lean = 0.55 + Math.sin(t * 1.3 + seed) * 0.06;
    ctx.fillStyle = rgba(mixHex(l.glow, l.membrane, 0.4), skinA(0.55) * alpha);
    ctx.strokeStyle = rgba(ink, 0.8 * alpha);
    ctx.lineWidth = Math.max(0.6, r * 0.022);
    ctx.beginPath(); ctx.moveTo(SX[a0], SY[a0]);
    for (let i = a0; i <= a1; i++) { const u = (i - a0) / Math.max(1, a1 - a0), hh = h * Math.sin(u * Math.PI) ** 0.8; ctx.lineTo(SX[i] + NX[i] * hh * lean, SY[i] + NY[i] * hh * lean); }
    ctx.lineTo(SX[a1], SY[a1]); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = rgba(bone, 0.7 * alpha);
    ctx.lineWidth = Math.max(0.4, r * 0.014);
    ctx.beginPath();
    for (let i = a0 + 1; i < a1; i++) { const u = (i - a0) / Math.max(1, a1 - a0), hh = h * Math.sin(u * Math.PI) ** 0.8; ctx.moveTo(SX[i], SY[i]); ctx.lineTo(SX[i] + NX[i] * hh * lean, SY[i] + NY[i] * hh * lean); }
    ctx.stroke();
  }
  if (l.backPlates) {
    // two staggered rows of bony blades, flushed with blood
    const a0 = at(f, f.headL + f.neckL * 0.6), a1 = at(f, f.L * 0.8);
    const h = r * (0.24 + 0.1 * l.backPlates);
    const flush = 0.5 + 0.5 * Math.sin(t * 1.1 + seed);
    ctx.strokeStyle = rgba(ink, 0.8 * alpha);
    ctx.lineWidth = Math.max(0.5, r * 0.018);
    for (let i = a0; i <= a1; i++) {
      const u = (i - a0) / Math.max(1, a1 - a0), side = i % 2 ? 1 : -1;
      const hh = h * Math.pow(Math.sin(u * Math.PI * 0.92 + 0.12), 0.8), wd = (f.L / K) * 0.65;
      const bx = SX[i] + NX[i] * SW[i] * 0.06 * side, by = SY[i] + NY[i] * SW[i] * 0.06 * side;
      const tx = bx + NX[i] * hh * side - hh * 0.3, ty = by + NY[i] * hh * side;
      ctx.fillStyle = rgba(mixHex(l.glow, l.membrane, 0.3 + flush * 0.25), alpha);
      ctx.beginPath(); ctx.moveTo(bx + wd, by); ctx.quadraticCurveTo(bx + wd * 0.8 + (tx - bx) * 0.6, by + (ty - by) * 0.6, tx, ty); ctx.quadraticCurveTo(bx - wd * 0.8 + (tx - bx) * 0.6, by + (ty - by) * 0.6, bx - wd, by); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
  }
  if (l.spikes || l.quills) {
    // spines (or quills) bristling back off the flanks
    const n = l.quills ? 3 + l.quills : 2;
    const len = r * (l.quills ? 0.16 + 0.05 * l.quills : (l.spikeLen || 0.5) * 0.35);
    ctx.strokeStyle = rgba(l.quills ? '#f0e6d0' : bone, 0.9 * alpha);
    ctx.lineWidth = Math.max(0.4, r * 0.014);
    ctx.beginPath();
    for (let i = tStart; i < at(f, f.L * 0.78); i++) {
      for (let q = 0; q < n; q++) {
        const off = ((q + 0.5) / n) * 2 - 1, bx = SX[i] + NX[i] * SW[i] * off * 0.9, by = SY[i] + NY[i] * SW[i] * off * 0.9;
        ctx.moveTo(bx, by); ctx.lineTo(bx - len + NX[i] * len * off * 0.6, by + NY[i] * len * off * 0.6);
      }
    }
    ctx.stroke();
    if (l.quills) {
      ctx.strokeStyle = rgba('#1a1410', 0.5 * alpha);
      ctx.beginPath();
      for (let i = tStart; i < at(f, f.L * 0.78); i += 2) for (let q = 0; q < n; q++) {
        const off = ((q + 0.5) / n) * 2 - 1, bx = SX[i] + NX[i] * SW[i] * off * 0.9 - len * 0.7, by = SY[i] + NY[i] * SW[i] * off * 0.9 + NY[i] * len * off * 0.42;
        ctx.moveTo(bx, by); ctx.lineTo(bx - len * 0.3, by);
      }
      ctx.stroke();
    }
  }
  if (l.fronds) {
    // a living carpet of moss and algae on the back
    const n = Math.min(10, l.fronds + 2);
    for (let k = 0; k < n; k++) {
      const i = tStart + Math.round((k / n) * (tEnd - tStart)), off = (((k * 0.618) % 1) - 0.5) * 0.9;
      const x = SX[i] + NX[i] * SW[i] * off, y = SY[i] + NY[i] * SW[i] * off, rr = r * (0.09 + (k % 3) * 0.03);
      ctx.fillStyle = rgba(k % 2 ? '#6e9a44' : '#4f7a34', 0.9 * alpha);
      ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
      ctx.fillStyle = rgba('#b4d878', 0.6 * alpha);
      ctx.beginPath(); ctx.arc(x - rr * 0.3, y - rr * 0.3, rr * 0.45, 0, TAU); ctx.fill();
    }
  }
  // tail weapons
  const N = K, tailAng = Math.atan2(SY[N] - SY[N - 2], SX[N] - SX[N - 2]);
  if (l.tailSpikes || l.tailClub) {
    ctx.save();
    ctx.translate(SX[N - 1], SY[N - 1]);
    ctx.rotate(tailAng);
    ctx.fillStyle = rgba(bone, 0.97 * alpha);
    ctx.strokeStyle = rgba(ink, 0.8 * alpha);
    ctx.lineWidth = Math.max(0.5, r * 0.02);
    if (l.tailSpikes) for (const side of [-1, 1]) for (const [bx, len] of [[-r * 0.32, r * 0.46], [-r * 0.08, r * 0.38]] as const) {
      ctx.beginPath(); ctx.moveTo(bx - r * 0.05, side * r * 0.03); ctx.lineTo(bx + len * 0.3, side * len); ctx.lineTo(bx + r * 0.06, side * r * 0.03); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    if (l.tailClub) {
      ctx.beginPath();
      ctx.moveTo(-r * 0.14, -r * 0.05);
      ctx.bezierCurveTo(-r * 0.06, -r * 0.26, r * 0.22, -r * 0.26, r * 0.26, -r * 0.04);
      ctx.quadraticCurveTo(r * 0.18, 0, r * 0.26, r * 0.04);
      ctx.bezierCurveTo(r * 0.22, r * 0.26, -r * 0.06, r * 0.26, -r * 0.14, r * 0.05);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
  // a tuft of hair at the end of a hoofed animal's tail
  if (l.mammal && l.hooves && !l.flukes) {
    ctx.strokeStyle = rgba(mixHex(l.inner, '#000000', 0.3), 0.85 * alpha);
    ctx.lineWidth = Math.max(0.4, r * 0.02);
    ctx.beginPath();
    for (let k = -3; k <= 3; k++) { const a = tailAng + k * 0.12 + Math.sin(t * 2 + k) * 0.05; ctx.moveTo(SX[N - 2], SY[N - 2]); ctx.lineTo(SX[N] + Math.cos(a) * r * 0.3, SY[N] + Math.sin(a) * r * 0.3); }
    ctx.stroke();
  }
  // a primate's tail curls at the tip
  if (l.primate) {
    const tx = SX[N], ty = SY[N];
    ctx.strokeStyle = rgba(l.membrane, alpha);
    ctx.lineWidth = Math.max(0.5, r * 0.05);
    ctx.beginPath(); ctx.arc(tx - Math.cos(tailAng) * r * 0.06, ty + r * 0.1, r * 0.12, -Math.PI * 0.5, Math.PI * (0.6 + 0.2 * Math.sin(t * 1.2 + seed))); ctx.stroke();
  }
}

/** The domed shell of a turtle, with its scutes. */
function drawShell(ctx: CanvasRenderingContext2D, l: Look, r: number, f: Frame, alpha: number, ink: string) {
  const i0 = at(f, f.headL + f.neckL), i1 = at(f, f.headL + f.neckL + f.torsoL);
  const im = Math.round((i0 + i1) / 2);
  const cx = SX[im], cy = SY[im], ang = Math.atan2(SY[i1] - SY[i0], SX[i1] - SX[i0]) + Math.PI;
  const a = f.torsoL * 0.56, b = f.torsoW * 1.02;
  ctx.save();
  ctx.translate(cx, cy); ctx.rotate(ang);
  const g = ctx.createRadialGradient(-a * 0.25, -b * 0.3, b * 0.1, 0, 0, Math.max(a, b) * 1.1);
  g.addColorStop(0, rgba(mixHex(l.membrane, '#fff0d0', 0.3), alpha));
  g.addColorStop(0.65, rgba(l.membrane, alpha));
  g.addColorStop(1, rgba(mixHex(l.inner, l.membrane, 0.3), alpha));
  ctx.fillStyle = g;
  ctx.strokeStyle = rgba(ink, 0.85 * alpha);
  ctx.lineWidth = Math.max(0.7, r * 0.03);
  ctx.beginPath(); ctx.ellipse(0, 0, a, b, 0, 0, TAU); ctx.fill(); ctx.stroke();
  // marginal ring, then the costal and vertebral scutes
  ctx.lineWidth = Math.max(0.5, r * 0.018);
  ctx.strokeStyle = rgba(mixHex(l.inner, '#000000', 0.2), 0.7 * alpha);
  ctx.beginPath(); ctx.ellipse(0, 0, a * 0.84, b * 0.8, 0, 0, TAU); ctx.stroke();
  ctx.beginPath();
  for (let k = 0; k < 14; k++) { const t = (k / 14) * TAU; ctx.moveTo(Math.cos(t) * a * 0.84, Math.sin(t) * b * 0.8); ctx.lineTo(Math.cos(t) * a, Math.sin(t) * b); }
  for (let k = -2; k <= 2; k++) {
    const x = (k / 2.5) * a * 0.62, hw = b * 0.24;
    ctx.moveTo(x - a * 0.12, -hw); ctx.lineTo(x + a * 0.12, -hw); ctx.lineTo(x + a * 0.16, 0); ctx.lineTo(x + a * 0.12, hw); ctx.lineTo(x - a * 0.12, hw); ctx.lineTo(x - a * 0.16, 0); ctx.closePath();
  }
  for (const side of [-1, 1]) for (let k = -1; k <= 2; k++) { const x = (k / 2.5 - 0.1) * a * 0.62; ctx.moveTo(x, side * b * 0.24); ctx.lineTo(x - a * 0.04, side * b * 0.78); }
  ctx.stroke();
  if (l.pattern === 'spots') {
    ctx.fillStyle = rgba(mixHex(l.inner, '#000000', 0.3), 0.3 * alpha);
    for (let k = 0; k < 9; k++) { const t = k * 2.4; ctx.beginPath(); ctx.arc(Math.cos(t) * a * 0.5 * ((k % 3) / 3 + 0.3), Math.sin(t) * b * 0.5 * ((k % 3) / 3 + 0.3), r * 0.05, 0, TAU); ctx.fill(); }
  }
  ctx.restore();
}

/** A bird's wings folded along its flanks, primaries crossing over the tail. */
function drawFoldedWings(ctx: CanvasRenderingContext2D, l: Look, r: number, f: Frame, alpha: number, ink: string) {
  const i0 = at(f, f.sShoulder - r * 0.05), i1 = at(f, Math.min(f.L * 0.95, f.sHip + r * 0.3));
  const col = mixHex(l.membrane, l.inner, 0.25), edge = mixHex(l.inner, '#000000', 0.2);
  for (const side of [-1, 1]) {
    ctx.fillStyle = rgba(col, alpha);
    ctx.strokeStyle = rgba(ink, 0.75 * alpha);
    ctx.lineWidth = Math.max(0.5, r * 0.018);
    ctx.beginPath();
    ctx.moveTo(SX[i0] + NX[i0] * SW[i0] * 0.3 * side, SY[i0] + NY[i0] * SW[i0] * 0.3 * side);
    for (let i = i0; i <= i1; i++) { const u = (i - i0) / Math.max(1, i1 - i0), w = 1.08 - u * 0.5; ctx.lineTo(SX[i] + NX[i] * SW[i] * w * side, SY[i] + NY[i] * SW[i] * w * side); }
    ctx.lineTo(SX[i1] - r * 0.1, SY[i1] + NY[i1] * SW[i1] * 0.1 * side);
    for (let i = i1; i >= i0; i--) { const u = (i - i0) / Math.max(1, i1 - i0); ctx.lineTo(SX[i] + NX[i] * SW[i] * (0.25 + u * 0.1) * side, SY[i] + NY[i] * SW[i] * (0.25 + u * 0.1) * side); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // primary feathers
    ctx.strokeStyle = rgba(edge, 0.6 * alpha);
    ctx.beginPath();
    for (let i = i0 + 2; i <= i1; i += 1) { const x = SX[i] + NX[i] * SW[i] * 0.7 * side, y = SY[i] + NY[i] * SW[i] * 0.7 * side; ctx.moveTo(x, y); ctx.lineTo(x - r * 0.14, y - NY[i] * SW[i] * 0.25 * side); }
    ctx.stroke();
  }
}

/** Wings held open: a bat's hand-wing, a glider's rib-wing or a bird's feathered wing in flight. */
function drawSpreadWings(ctx: CanvasRenderingContext2D, l: Look, r: number, f: Frame, t: number, seed: number, alpha: number, mammal: boolean, ink: string) {
  const i = at(f, f.sShoulder + r * 0.05), j = at(f, f.sHip);
  const flap = Math.sin(t * (mammal ? 9 : 6) + seed);
  const span = r * (mammal ? 1.9 : l.feathers ? 1.7 : 1.15) * (0.85 + 0.15 * flap);
  for (const side of [-1, 1]) {
    const bx = SX[i], by = SY[i] + NY[i] * SW[i] * 0.5 * side;
    const tipX = bx - r * 0.25, tipY = by + side * span;
    const backX = SX[j], backY = SY[j] + NY[j] * SW[j] * 0.6 * side;
    ctx.fillStyle = rgba(mammal ? mixHex(l.inner, l.membrane, 0.35) : l.feathers ? mixHex(l.membrane, l.inner, 0.15) : mixHex(l.glow, l.membrane, 0.4), (mammal ? 0.92 : 0.85) * alpha);
    ctx.strokeStyle = rgba(ink, 0.75 * alpha);
    ctx.lineWidth = Math.max(0.5, r * 0.018);
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx + r * 0.25, by + side * span * 0.55, tipX, tipY);
    if (mammal) {
      // the membrane scallops between the long finger bones
      const pts = 4;
      for (let k = 1; k <= pts; k++) {
        const u = k / pts;
        const ex = tipX + (backX - tipX) * u, ey = tipY + (backY - tipY) * u;
        ctx.quadraticCurveTo((tipX + (backX - tipX) * (u - 0.5 / pts)) - r * 0.05, (tipY + (backY - tipY) * (u - 0.5 / pts)) - side * r * 0.12, ex, ey);
      }
    } else {
      ctx.quadraticCurveTo(tipX - r * 0.4, by + side * span * 0.6, backX, backY);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = rgba(mammal ? mixHex(l.inner, '#000000', 0.2) : mixHex(l.inner, l.membrane, 0.3), 0.7 * alpha);
    ctx.beginPath();
    for (let k = 1; k <= 4; k++) {
      const u = k / 5;
      const ex = tipX + (backX - tipX) * u, ey = tipY + (backY - tipY) * u;
      ctx.moveTo(bx + (tipX - bx) * 0.4, by + (tipY - by) * 0.4); ctx.lineTo(ex, ey);
    }
    ctx.stroke();
  }
}

/** A fan of tail feathers. */
function drawTailFan(ctx: CanvasRenderingContext2D, l: Look, r: number, t: number, seed: number, alpha: number, ink: string, bird: boolean) {
  const N = K;
  const ang = Math.atan2(SY[N] - SY[N - 3], SX[N] - SX[N - 3]);
  const plume = (l.feathers || 0) >= 2;
  const fl = r * (bird ? 0.55 : plume ? 0.7 : 0.45);
  ctx.save();
  ctx.translate(SX[N - 1], SY[N - 1]);
  ctx.rotate(ang + Math.sin(t * 1.4 + seed) * 0.06);
  const nf = bird ? 9 : plume ? 7 : 5;
  for (let k = 0; k < nf; k++) {
    const a = ((k / (nf - 1)) - 0.5) * (bird ? 0.9 : plume ? 1 : 0.6);
    ctx.save(); ctx.rotate(a);
    ctx.fillStyle = rgba(k % 2 ? mixHex(l.membrane, l.inner, 0.3) : l.membrane, alpha);
    ctx.strokeStyle = rgba(ink, 0.6 * alpha);
    ctx.lineWidth = Math.max(0.4, r * 0.012);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(fl * 0.5, -fl * 0.14, fl, 0); ctx.quadraticCurveTo(fl * 0.5, fl * 0.14, 0, 0); ctx.fill(); ctx.stroke();
    if (plume) { ctx.fillStyle = rgba(l.glow, 0.85 * alpha); ctx.beginPath(); ctx.ellipse(fl * 0.85, 0, fl * 0.12, fl * 0.07, 0, 0, TAU); ctx.fill(); }
    ctx.restore();
  }
  ctx.restore();
}

function drawFlukes(ctx: CanvasRenderingContext2D, l: Look, r: number, t: number, seed: number, alpha: number, ink: string) {
  const N = K, ang = Math.atan2(SY[N] - SY[N - 2], SX[N] - SX[N - 2]);
  const s = r * 0.5;
  ctx.save();
  ctx.translate(SX[N], SY[N]); ctx.rotate(ang + Math.sin(t * 2 + seed) * 0.1);
  ctx.fillStyle = rgba(mixHex(l.membrane, l.inner, 0.25), alpha);
  ctx.strokeStyle = rgba(ink, 0.75 * alpha);
  ctx.lineWidth = Math.max(0.5, r * 0.02);
  ctx.beginPath(); ctx.moveTo(-s * 0.2, 0);
  ctx.quadraticCurveTo(s * 0.2, -s * 0.2, s * 0.35, -s); ctx.quadraticCurveTo(s * 0.5, -s * 0.3, s * 0.2, 0);
  ctx.quadraticCurveTo(s * 0.5, s * 0.3, s * 0.35, s); ctx.quadraticCurveTo(s * 0.2, s * 0.2, -s * 0.2, 0);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
}

/** Eyes, nostrils, teeth, beak, horns, crest, ears and whiskers. */
function drawHead(ctx: CanvasRenderingContext2D, l: Look, r: number, f: Frame, t: number, seed: number, alpha: number, ink: string, h: { mammal: boolean; bird: boolean; snout: number; hw: number; tipW: number; eng: number }) {
  const hi = at(f, f.headL * 0.5), ei = at(f, f.headL * (0.58 + 0.12 * (1 - h.snout)) * (l.primate ? 0.82 : 1));
  const nose = { x: SX[0], y: SY[0] };
  const bone = '#f2e8d2';
  // skull shading: brow ridges and a darker muzzle line
  ctx.strokeStyle = rgba(mixHex(l.inner, '#000000', 0.1), 0.35 * alpha);
  ctx.lineWidth = Math.max(0.5, r * 0.02);
  ctx.beginPath(); ctx.moveTo(SX[ei], SY[ei]); ctx.lineTo(nose.x - r * 0.04, nose.y); ctx.stroke();
  if (l.headArmor && !l.mammal) {
    ctx.fillStyle = rgba(mixHex(l.membrane, '#f4ead0', 0.25), 0.55 * alpha);
    ctx.beginPath(); ctx.ellipse(SX[ei] - r * 0.04, SY[ei], f.headL * 0.32, SW[ei] * 0.7, 0, 0, TAU); ctx.fill();
  }
  // beak: keratin from the nostrils forward
  if (l.beak) {
    const bi = at(f, f.headL * 0.5);
    const hook = (l.head ?? 0.5) > 0.6;
    ctx.fillStyle = rgba(mixHex('#e2b860', l.membrane, 0.25), alpha);
    ctx.strokeStyle = rgba(ink, 0.8 * alpha);
    ctx.lineWidth = Math.max(0.5, r * 0.018);
    ctx.beginPath();
    ctx.moveTo(SX[bi], SY[bi] - SW[bi]);
    ctx.quadraticCurveTo(nose.x - f.headL * 0.1, nose.y - SW[bi] * 0.5, nose.x + r * (hook ? 0.12 : 0.05), nose.y);
    ctx.quadraticCurveTo(nose.x - f.headL * 0.1, nose.y + SW[bi] * 0.5, SX[bi], SY[bi] + SW[bi]);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(SX[bi], SY[bi]); ctx.lineTo(nose.x + r * 0.03, nose.y); ctx.stroke();
  } else if ((l.jaw || 0) >= 2 || l.serrated) {
    // teeth showing past the lips, as a crocodile's or a tyrant's do from above
    const big = l.serrated ? 1.5 : 1;
    ctx.fillStyle = rgba('#fffaf0', 0.95 * alpha);
    for (const side of [-1, 1]) {
      const n = Math.round(3 + h.snout * 4);
      for (let k = 0; k < n; k++) {
        const s = f.headL * (0.08 + (k / n) * 0.55), i = at(f, s);
        const x = SX[i], y = SY[i] + NY[i] * SW[i] * side * 0.98, tl = r * 0.035 * big * (k % 2 ? 0.7 : 1);
        ctx.beginPath(); ctx.moveTo(x - tl * 0.6, y); ctx.lineTo(x + tl * 0.6, y); ctx.lineTo(x, y + side * tl); ctx.closePath(); ctx.fill();
      }
    }
  }
  // nostrils
  ctx.fillStyle = rgba(mixHex(l.inner, '#000000', 0.4), 0.85 * alpha);
  for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(nose.x - f.headL * 0.08, nose.y + side * h.tipW * 0.45, r * 0.018, r * 0.012, 0, 0, TAU); ctx.fill(); }
  // eyes: set on the sides of the skull (forward, for a hunter or a primate)
  const eyes = l.eyes || 1;
  const er = r * 0.05 * (l.eyeSize ?? 1) * (0.75 + h.hw * 0.5);
  const lat = l.primate ? 0.55 : eyes >= 2 ? 0.7 : 0.82;
  for (const side of [-1, 1]) {
    const ex = SX[ei] + (l.primate ? r * 0.03 : 0), ey = SY[ei] + NY[ei] * SW[ei] * lat * side;
    ctx.fillStyle = rgba(mixHex(l.inner, '#000000', 0.3), 0.8 * alpha);
    ctx.beginPath(); ctx.ellipse(ex, ey, er * 1.35, er * 1.1, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = rgba(mixHex(l.glow, '#c88a2a', 0.5), alpha);
    ctx.beginPath(); ctx.ellipse(ex, ey, er, er * 0.82, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = rgba('#0a0604', alpha);
    ctx.beginPath(); ctx.ellipse(ex + er * 0.1, ey, er * (h.mammal ? 0.62 : 0.3), er * 0.62, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = rgba('#ffffff', 0.85 * alpha);
    ctx.beginPath(); ctx.arc(ex - er * 0.3, ey - er * 0.3, er * 0.26, 0, TAU); ctx.fill();
  }
  // horns: brow horns on a reptile; a forked ram on a brontothere's nose; tusks on a pantodont
  const horns = l.horns || 0;
  if (horns) {
    ctx.fillStyle = rgba(bone, 0.96 * alpha);
    ctx.strokeStyle = rgba(ink, 0.75 * alpha);
    ctx.lineWidth = Math.max(0.5, r * 0.018);
    if (h.mammal && horns >= 2) {
      // a brontothere's ram: one thick boss on the nose, forking into two blunt horns
      const ni = at(f, f.headL * 0.25), bx = SX[ni], by = SY[ni];
      for (const [w, c] of [[r * 0.11, ink], [r * 0.075, bone]] as const) {
        ctx.strokeStyle = rgba(c, alpha); ctx.lineWidth = Math.max(0.8, w); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(bx - r * 0.04, by); ctx.lineTo(bx + r * 0.14, by);
        for (const side of [-1, 1]) { ctx.moveTo(bx + r * 0.14, by); ctx.quadraticCurveTo(bx + r * 0.24, by + side * r * 0.04, bx + r * 0.3, by + side * r * 0.17); }
        ctx.stroke();
      }
    } else if (h.mammal || l.beak) {
      // tusks: a pantodont's, or the pair a beaked dicynodont carries
      for (const side of [-1, 1]) {
        const i = at(f, f.headL * 0.2), x = SX[i], y = SY[i] + NY[i] * SW[i] * side * 0.9;
        ctx.beginPath(); ctx.moveTo(x - r * 0.04, y); ctx.quadraticCurveTo(x + r * 0.08, y + side * r * 0.02, x + r * 0.13, y + side * r * 0.1); ctx.lineTo(x + r * 0.02, y - side * r * 0.02); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    } else {
      const bi = at(f, f.headL * 0.72);
      for (const side of [-1, 1]) {
        const bx = SX[bi], by = SY[bi] + NY[bi] * SW[bi] * 0.6 * side, len = r * 0.4;
        ctx.beginPath(); ctx.moveTo(bx - r * 0.05, by - side * r * 0.04);
        ctx.quadraticCurveTo(bx + len * 0.4, by + side * len * 0.5, bx + len, by + side * len * 0.2);
        ctx.quadraticCurveTo(bx + len * 0.35, by + side * len * 0.18, bx + r * 0.05, by + side * r * 0.05);
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      if (horns >= 3) { ctx.beginPath(); ctx.moveTo(nose.x - r * 0.1, nose.y - r * 0.05); ctx.lineTo(nose.x + r * 0.22, nose.y); ctx.lineTo(nose.x - r * 0.1, nose.y + r * 0.05); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    }
  }
  if (l.crest) {
    const ci = at(f, f.headL * 0.6), cl = r * 0.9;
    ctx.fillStyle = rgba(mixHex(l.glow, '#ffffff', 0.1), 0.95 * alpha);
    ctx.strokeStyle = rgba(ink, 0.8 * alpha);
    ctx.lineWidth = Math.max(0.5, r * 0.02);
    ctx.beginPath(); ctx.moveTo(SX[ci] + r * 0.08, SY[ci]);
    ctx.quadraticCurveTo(SX[ci] - cl * 0.4, SY[ci] - r * 0.09, SX[ci] - cl, SY[ci] + Math.sin(t + seed) * r * 0.02);
    ctx.quadraticCurveTo(SX[ci] - cl * 0.4, SY[ci] + r * 0.09, SX[ci] + r * 0.08, SY[ci]);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  if ((l.feathers || 0) >= 2 && !h.mammal) {
    const ci = at(f, f.headL * 0.85);
    ctx.lineWidth = Math.max(0.5, r * 0.03);
    for (let k = -2; k <= 2; k++) {
      const a = Math.PI + k * 0.25 + Math.sin(t * 2 + k + seed) * 0.05, fl = r * (0.36 - Math.abs(k) * 0.05);
      ctx.strokeStyle = rgba(k % 2 ? l.glow : '#fffaf0', 0.9 * alpha);
      ctx.beginPath(); ctx.moveTo(SX[ci], SY[ci] + k * r * 0.025); ctx.lineTo(SX[ci] + Math.cos(a) * fl, SY[ci] + k * r * 0.025 + Math.sin(a) * fl); ctx.stroke();
    }
  }
  // ears: rounded and furred, set at the back of the skull
  if (h.mammal && (l.pinna ?? 0) > 0.05) {
    const ai = at(f, f.headL * 0.9), sz = r * 0.3 * (l.pinna ?? 0.5);
    for (const side of [-1, 1]) {
      const bx = SX[ai], by = SY[ai] + NY[ai] * SW[ai] * 0.75 * side;
      const tilt = Math.sin(t * 0.8 + seed + side) * 0.08;
      ctx.save(); ctx.translate(bx, by); ctx.rotate(side * (0.9 + tilt) + Math.PI);
      ctx.fillStyle = rgba(l.membrane, alpha);
      ctx.strokeStyle = rgba(ink, 0.8 * alpha);
      ctx.lineWidth = Math.max(0.5, r * 0.016);
      ctx.beginPath(); ctx.ellipse(sz * 0.6, 0, sz * 0.75, sz * 0.5, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = rgba('#d89a8a', 0.6 * alpha);
      ctx.beginPath(); ctx.ellipse(sz * 0.62, 0, sz * 0.45, sz * 0.26, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
  }
  if (l.whiskers && h.mammal) {
    ctx.strokeStyle = rgba('#fff8ee', 0.55 * alpha);
    ctx.lineWidth = Math.max(0.3, r * 0.006);
    ctx.beginPath();
    const wi = at(f, f.headL * 0.12);
    for (const side of [-1, 1]) for (let k = -1; k <= 1; k++) {
      const x = SX[wi], y = SY[wi] + NY[wi] * SW[wi] * side * 0.8;
      ctx.moveTo(x, y); ctx.quadraticCurveTo(x - r * 0.04, y + side * r * 0.14, x - r * 0.08 + k * r * 0.06, y + side * r * 0.24);
    }
    ctx.stroke();
  }
  // a forked tongue tasting the air
  if (l.tongue && !h.mammal) {
    const flick = Math.max(0, Math.sin(t * 1.6 + seed * 3));
    if (flick > 0.7) {
      const len = r * 0.45 * (flick - 0.7) / 0.3;
      ctx.strokeStyle = rgba('#e0506a', 0.9 * alpha);
      ctx.lineWidth = Math.max(0.5, r * 0.018);
      ctx.beginPath(); ctx.moveTo(nose.x, nose.y); ctx.lineTo(nose.x + len, nose.y);
      ctx.moveTo(nose.x + len, nose.y); ctx.lineTo(nose.x + len * 1.2, nose.y - r * 0.04);
      ctx.moveTo(nose.x + len, nose.y); ctx.lineTo(nose.x + len * 1.2, nose.y + r * 0.04); ctx.stroke();
    }
  }
  // an engulfing lunge opens the jaws a little
  if (h.eng > 0 && !l.beak) {
    ctx.strokeStyle = rgba('#3a0a0a', 0.5 * h.eng * alpha);
    ctx.lineWidth = Math.max(0.6, r * 0.03);
    ctx.beginPath(); ctx.moveTo(nose.x - f.headL * 0.5, SY[hi]); ctx.lineTo(nose.x, nose.y); ctx.stroke();
  }
}

// ───────────────────────── the dead, and new plants ─────────────────────────

/**
 * A fallen giant (Era IX): a long hide torn open along the back, the ribcage and spine showing through,
 * the skull at one end. `decay` (0..1) is how much has been eaten: more bone and less meat as it goes.
 */
export function drawCarcass(ctx: CanvasRenderingContext2D, l: Look, r: number, o: DrawOpts, alpha: number) {
  const decay = clamp(o.decay ?? 0, 0, 1);
  const seed = o.seed;
  const bone = l.glow, flesh = l.inner, hide = l.membrane;
  const L = r * 2.4, W = r * 0.62;
  const ink = '#1a0e0a';
  // shadow and a dark stain where it has lain
  ctx.fillStyle = rgba('#140a06', 0.13 * alpha);
  for (const k of [1, 0.88, 0.76]) { ctx.beginPath(); ctx.ellipse(r * 0.08, r * 0.1, L * 0.56 * k, W * 1.3 * k, 0, 0, TAU); ctx.fill(); }
  // the hide: shrinking back as it is torn away
  const hideK = 1 - decay * 0.75;
  const n = 72;
  // a torn edge: slack folds with small rips between them
  const torn = (kx: number, ky: number, rough: number) => {
    ctx.beginPath();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, ca = Math.cos(a);
      const rag = 1 + rough * (0.07 * Math.sin(a * 5 + seed) + 0.04 * Math.sin(a * 11 + seed * 2) + 0.022 * Math.sin(a * 23 + seed * 5));
      const x = ca * L * kx * rag, y = Math.sin(a) * W * ky * rag * (0.8 + 0.2 * ca);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  if (hideK > 0.05) {
    // rounded over the ribcage: lit along the back, falling into shade at the flanks
    const g = ctx.createLinearGradient(0, -W * hideK, 0, W * hideK);
    g.addColorStop(0, rgba(mixHex(hide, ink, 0.55), alpha)); g.addColorStop(0.3, rgba(mixHex(hide, '#e8d8c0', 0.08), alpha));
    g.addColorStop(0.7, rgba(hide, alpha)); g.addColorStop(1, rgba(mixHex(hide, ink, 0.65), alpha));
    torn(0.42, hideK, 1);
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = rgba(ink, 0.6 * alpha); ctx.lineWidth = Math.max(0.6, r * 0.014); ctx.stroke();
    // slack creases across the hide
    ctx.strokeStyle = rgba(ink, 0.16 * alpha); ctx.lineWidth = Math.max(0.5, r * 0.012);
    ctx.beginPath();
    for (let i = 0; i < 9; i++) for (const sd of [-1, 1]) { const x = L * (-0.3 + i * 0.075), y0 = sd * W * hideK * 0.62; ctx.moveTo(x, y0); ctx.quadraticCurveTo(x - r * 0.05, sd * W * hideK * 0.76, x + r * 0.03 * Math.sin(i * 2 + seed), sd * W * hideK * 0.86); }
    ctx.stroke();
  }
  // the open wound: flesh sunk into the dark of the body, then bone
  const raw = mixHex(flesh, '#3a1410', decay * 0.6), deep = ctx.createRadialGradient(0, 0, 0, 0, 0, L * 0.34);
  deep.addColorStop(0, rgba(mixHex(raw, '#140504', 0.72), alpha)); deep.addColorStop(0.7, rgba(mixHex(raw, '#140504', 0.35), alpha)); deep.addColorStop(1, rgba(raw, alpha));
  torn(0.27 + decay * 0.1, 0.56 + decay * 0.22, 1.5);
  ctx.fillStyle = deep; ctx.fill();
  // spine and ribs
  ctx.strokeStyle = rgba(bone, alpha);
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(0.8, r * 0.06);
  ctx.beginPath(); ctx.moveTo(-L * 0.62, Math.sin(seed) * r * 0.1); ctx.quadraticCurveTo(0, -r * 0.05, L * 0.42, 0); ctx.stroke();
  ctx.lineWidth = Math.max(0.6, r * 0.035);
  ctx.beginPath();
  const ribs = 9;
  for (let k = 0; k < ribs; k++) {
    const x = -L * 0.25 + (k / (ribs - 1)) * L * 0.5;
    const span = W * (0.5 + 0.35 * Math.sin((k / (ribs - 1)) * Math.PI)) * (0.8 + decay * 0.35);
    for (const side of [-1, 1]) { ctx.moveTo(x, 0); ctx.quadraticCurveTo(x + r * 0.06, side * span * 0.7, x - r * 0.04, side * span); }
  }
  ctx.stroke();
  // vertebrae down the tail
  ctx.fillStyle = rgba(bone, alpha);
  for (let k = 0; k < 9; k++) { const x = -L * 0.32 - k * r * 0.12, y = Math.sin(seed + k * 0.4) * r * 0.04 * k; ctx.beginPath(); ctx.ellipse(x, y, r * 0.045, r * 0.03, 0, 0, TAU); ctx.fill(); }
  // the skull
  const sx = L * 0.48;
  ctx.fillStyle = rgba(mixHex(bone, '#c8b8a0', 0.2), alpha);
  ctx.strokeStyle = rgba(ink, 0.7 * alpha);
  ctx.lineWidth = Math.max(0.6, r * 0.018);
  ctx.beginPath(); ctx.moveTo(sx - r * 0.12, -r * 0.16); ctx.quadraticCurveTo(sx + r * 0.25, -r * 0.14, sx + r * 0.42, -r * 0.03); ctx.lineTo(sx + r * 0.42, r * 0.03); ctx.quadraticCurveTo(sx + r * 0.25, r * 0.14, sx - r * 0.12, r * 0.16); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = rgba('#1a0e0a', 0.8 * alpha);
  for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx + r * 0.06, side * r * 0.08, r * 0.05, r * 0.035, 0, 0, TAU); ctx.fill(); }
  // a fresh red sheen while something is feeding on it
  if (o.hurt) {
    ctx.fillStyle = rgba('#a02018', Math.min(0.4, o.hurt) * alpha);
    ctx.beginPath(); ctx.ellipse(-r * 0.05, 0, L * 0.22, W * 0.45, 0, 0, TAU); ctx.fill();
  }
}

/** A broadleaf tree seen from above: a crown of leaf clusters with fruit showing through. */
export function drawBroadleaf(ctx: CanvasRenderingContext2D, l: Look, r: number, o: DrawOpts, alpha: number) {
  const seed = o.seed;
  if (o.ground) {
    ctx.fillStyle = rgba('#05100a', 0.26 * o.ground * alpha);
    ctx.beginPath(); ctx.arc(r * 0.16, r * 0.22, r * 1.02, 0, TAU); ctx.fill();
  }
  const deep = mixHex(l.inner, '#0c1a0c', 0.3), mid = mixHex(l.inner, l.membrane, 0.5), top = mixHex(l.membrane, '#f0ffd0', 0.15);
  for (const [col, k, n] of [[deep, 1, 11], [mid, 0.78, 9], [top, 0.5, 6]] as const) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + seed * (k * 3), d = r * k * 0.62;
      const x = Math.cos(a) * d, y = Math.sin(a) * d, rr = r * (0.3 + 0.12 * Math.sin(i * 2.3 + seed)) * (0.6 + k * 0.5);
      const g = ctx.createRadialGradient(x - rr * 0.3, y - rr * 0.35, rr * 0.1, x, y, rr);
      g.addColorStop(0, rgba(mixHex(col, '#ffffff', 0.12), alpha));
      g.addColorStop(1, rgba(col, alpha));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, rr, 0, TAU); ctx.fill();
    }
  }
  // fruit
  ctx.fillStyle = rgba(l.glow, alpha);
  for (let i = 0; i < 7; i++) { const a = i * 2.4 + seed, d = r * (0.3 + (i % 3) * 0.18); ctx.beginPath(); ctx.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.045, 0, TAU); ctx.fill(); }
}

/** A grass tussock: blades springing from the base. */
export function drawGrass(ctx: CanvasRenderingContext2D, l: Look, r: number, o: DrawOpts, alpha: number) {
  const t = o.t, seed = o.seed;
  if (o.ground) {
    ctx.fillStyle = rgba('#05100a', 0.2 * o.ground * alpha);
    ctx.beginPath(); ctx.arc(r * 0.1, r * 0.14, r * 0.8, 0, TAU); ctx.fill();
  }
  const n = 34;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU * 2.3 + seed + Math.sin(t * 1.1 + i) * 0.04;
    const len = r * (0.55 + ((i * 0.618) % 1) * 0.6), w = r * 0.045, bend = Math.sin(i * 1.7) * 0.35;
    ctx.fillStyle = rgba(i % 3 ? l.membrane : i % 2 ? l.inner : mixHex(l.membrane, '#fff6c8', 0.3), alpha);
    ctx.beginPath();
    ctx.moveTo(Math.cos(a + 1.57) * w, Math.sin(a + 1.57) * w);
    ctx.quadraticCurveTo(Math.cos(a + bend) * len * 0.6, Math.sin(a + bend) * len * 0.6, Math.cos(a + bend * 1.3) * len, Math.sin(a + bend * 1.3) * len);
    ctx.quadraticCurveTo(Math.cos(a + bend) * len * 0.55, Math.sin(a + bend) * len * 0.55, Math.cos(a - 1.57) * w, Math.sin(a - 1.57) * w);
    ctx.closePath(); ctx.fill();
  }
  // seed heads
  ctx.fillStyle = rgba(l.glow, alpha);
  for (let i = 0; i < 6; i++) { const a = i * 1.9 + seed, d = r * 0.8; ctx.beginPath(); ctx.ellipse(Math.cos(a) * d, Math.sin(a) * d, r * 0.06, r * 0.03, a, 0, TAU); ctx.fill(); }
}
