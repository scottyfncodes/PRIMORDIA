import { clamp, rgba, TAU } from '../engine/math';
import { drawGlow } from '../render/sprites';

/**
 * The title's protocell, painted for close inspection. In play the first cell is thirty pixels wide and drawn to read
 * at that size; here it fills the eyepiece, so it gets a real membrane, streaming cytoplasm and a knot of DNA.
 */
const N = 84;
const X = new Float32Array(N), Y = new Float32Array(N), NX = new Float32Array(N), NY = new Float32Array(N);
const frac = (v: number) => v - Math.floor(v);

export class HeroCell {
  canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!;
  private dpr = Math.min(window.devicePixelRatio || 1, 2);
  constructor(cls: string) { this.canvas.className = cls; this.canvas.setAttribute('aria-hidden', 'true'); }

  private trace(k: number) {
    const c = this.ctx;
    c.beginPath();
    for (let i = 0; i <= N; i++) {
      const a = i % N, b = (i + 1) % N, mx = (X[a] + X[b]) / 2 * k, my = (Y[a] + Y[b]) / 2 * k;
      if (i === 0) c.moveTo(mx, my); else c.quadraticCurveTo(X[a] * k, Y[a] * k, mx, my);
    }
    c.closePath();
  }

  draw(t: number) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, W = Math.round(w * this.dpr), H = Math.round(h * this.dpr);
    if (!W || !H) return;
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    const c = this.ctx, R = Math.min(w, h) * 0.275;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, w, h);
    c.translate(w / 2 + Math.sin(t * 0.31) * R * 0.05, h / 2 + Math.cos(t * 0.23) * R * 0.05);
    c.rotate(Math.sin(t * 0.11) * 0.16);
    c.lineJoin = c.lineCap = 'round';

    // a soft bag of water: slow swells travel round it
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      const k = R * (1 + 0.055 * Math.sin(a * 2 + t * 0.35) + 0.035 * Math.sin(a * 3 - t * 0.5 + 1.3) + 0.014 * Math.sin(a * 5 + t * 0.8 + 4));
      X[i] = Math.cos(a) * k * 1.05; Y[i] = Math.sin(a) * k * 0.97;
    }
    for (let i = 0; i < N; i++) {
      const p = (i + N - 1) % N, q = (i + 1) % N, dx = X[q] - X[p], dy = Y[q] - Y[p], l = Math.hypot(dx, dy) || 1;
      NX[i] = dy / l; NY[i] = -dx / l;
    }

    c.globalCompositeOperation = 'lighter';
    drawGlow(c, '#1fb8b0', 0, 0, R * 2.1, 0.34);
    c.globalCompositeOperation = 'source-over';
    // the coat: fine sugars waving on the outside of the membrane
    c.strokeStyle = 'rgba(150, 255, 236, 0.2)'; c.lineWidth = Math.max(0.5, R * 0.006);
    c.beginPath();
    for (let i = 0; i < N * 3; i++) {
      const j = Math.floor(i / 3), u = (i % 3) / 3, q = (j + 1) % N, x = X[j] + (X[q] - X[j]) * u, y = Y[j] + (Y[q] - Y[j]) * u;
      const l = R * (0.045 + 0.05 * frac(i * 0.618)), s = Math.sin(t * 1.6 + i * 0.21) * 0.5;
      c.moveTo(x, y); c.lineTo(x + (NX[j] - NY[j] * s) * l, y + (NY[j] + NX[j] * s) * l);
    }
    c.stroke();

    // cytoplasm: clear and deep in the middle, glowing where the light grazes the edge
    this.trace(1);
    const body = c.createRadialGradient(-R * 0.16, -R * 0.2, R * 0.1, 0, 0, R * 1.08);
    body.addColorStop(0, 'rgba(6, 62, 78, 0.66)'); body.addColorStop(0.55, 'rgba(8, 78, 92, 0.7)'); body.addColorStop(0.84, 'rgba(22, 136, 138, 0.74)'); body.addColorStop(1, 'rgba(92, 236, 214, 0.82)');
    c.fillStyle = body; c.fill();
    c.save();
    c.clip();
    // currents: slow clouds of denser and thinner fluid
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + t * 0.07 * (i % 2 ? 1 : -1), d = R * (0.3 + 0.5 * frac(i * 0.618));
      c.globalCompositeOperation = i % 3 ? 'lighter' : 'source-over';
      drawGlow(c, i % 3 ? '#1c9c9c' : '#04222e', Math.cos(a) * d, Math.sin(a) * d, R * (0.42 + 0.2 * frac(i * 0.37)), i % 3 ? 0.26 : 0.5);
    }
    // ribosomes and granules, streaming round the nucleoid at their own depths
    c.globalCompositeOperation = 'lighter';
    for (let layer = 0; layer < 3; layer++) {
      c.fillStyle = ['rgba(110, 230, 215, 0.24)', 'rgba(170, 255, 240, 0.42)', 'rgba(232, 255, 250, 0.7)'][layer];
      c.beginPath();
      for (let i = 0; i < [90, 60, 22][layer]; i++) {
        const f = frac(Math.sin(i * 12.9898 + layer * 78.233) * 43758.5453), d = 0.2 + 0.74 * Math.sqrt(f), a = i * 2.39996 + layer + t * (0.05 + 0.05 * (1 - f)) * (layer === 1 ? 1.4 : 1);
        const x = Math.cos(a) * d * R * 1.02 + Math.sin(t * 2.1 + i * 4) * R * 0.006, y = Math.sin(a) * d * R * 0.95 + Math.cos(t * 1.9 + i * 3) * R * 0.006, s = R * [0.014, 0.011, 0.009][layer] * (0.7 + frac(i * 0.27) * 0.8);
        c.moveTo(x + s, y); c.arc(x, y, s, 0, TAU);
      }
      c.fill();
    }
    // the nucleoid: one long loop of DNA folded on itself, the only warm thing in the picture
    drawGlow(c, '#ffb648', R * 0.06, R * 0.05, R * 0.62, 0.34);
    c.globalCompositeOperation = 'source-over';
    for (const [col, lw, o] of [['rgba(48, 26, 4, 0.5)', 0.026, 0.012], ['rgba(240, 170, 70, 0.88)', 0.014, 0], ['rgba(255, 240, 200, 0.85)', 0.005, -0.002]] as const) {
      c.strokeStyle = col; c.lineWidth = R * lw;
      c.beginPath();
      for (let i = 0; i <= 420; i++) {
        // loops thrown out from a core, each leaning over the next
        const u = (i / 420) * TAU, m = u * 11 + t * 0.12, k = 0.21 + (0.115 + 0.055 * Math.sin(u * 4 + 1) + 0.03 * Math.sin(u * 7)) * Math.sin(m) + 0.05 * Math.sin(u * 3 + t * 0.2), v = u + (0.42 + 0.2 * Math.sin(u * 5)) * Math.cos(m) + Math.sin(u * 2) * 0.16;
        const x = R * (0.06 + o + Math.cos(v) * k * 1.12), y = R * (0.05 + o + Math.sin(v) * k * 0.95);
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
    // vacuoles: drops of clear water, each a small lens
    for (const [a0, d0, s0] of [[0.7, 0.62, 0.155], [2.5, 0.6, 0.11], [3.9, 0.66, 0.075], [5.3, 0.6, 0.13], [1.6, 0.7, 0.06]] as const) {
      const a = a0 + t * 0.035, x = Math.cos(a) * d0 * R, y = Math.sin(a) * d0 * R * 0.94, s = s0 * R * (1 + 0.04 * Math.sin(t * 0.9 + a0 * 5));
      const lens = c.createRadialGradient(x + s * 0.3, y + s * 0.34, s * 0.05, x, y, s);
      lens.addColorStop(0, 'rgba(170, 255, 240, 0.5)'); lens.addColorStop(0.55, 'rgba(60, 180, 180, 0.22)'); lens.addColorStop(0.86, 'rgba(4, 44, 56, 0.42)'); lens.addColorStop(1, 'rgba(190, 255, 244, 0.75)');
      c.fillStyle = lens; c.beginPath(); c.arc(x, y, s, 0, TAU); c.fill();
      drawGlow(c, '#ffffff', x - s * 0.36, y - s * 0.4, s * 0.34, 0.9);
    }
    // the inner wall falls into shade away from the light and glows toward it
    for (let q = 0; q < 6; q++) {
      this.trace(1); c.lineWidth = R * (0.05 + q * 0.055);
      const g = c.createLinearGradient(-R * 0.8, -R * 0.9, R * 0.8, R * 0.9);
      g.addColorStop(0, 'rgba(150, 255, 238, 0.13)'); g.addColorStop(0.5, 'rgba(70, 200, 195, 0.045)'); g.addColorStop(1, 'rgba(2, 30, 44, 0.13)');
      c.strokeStyle = g; c.stroke();
    }
    c.restore();

    // the membrane: two leaflets with a dark line of oil between them
    const lit = c.createLinearGradient(-R * 0.8, -R * 0.9, R * 0.8, R * 0.9);
    lit.addColorStop(0, 'rgba(240, 255, 252, 0.98)'); lit.addColorStop(0.45, 'rgba(122, 246, 224, 0.9)'); lit.addColorStop(1, 'rgba(56, 176, 172, 0.82)');
    this.trace(1); c.strokeStyle = 'rgba(3, 38, 48, 0.7)'; c.lineWidth = R * 0.036; c.stroke();
    c.strokeStyle = lit; c.lineWidth = Math.max(0.8, R * 0.011);
    this.trace(1.013); c.stroke();
    this.trace(0.982); c.stroke();
    // the condenser's reflection, bent along the shoulder
    for (let q = 0; q < 4; q++) {
      c.beginPath();
      for (let i = 0; i <= 14; i++) {
        const a = 3.62 + i * 0.075, j = ((a / TAU) * N) % N, p = Math.floor(j), n = (p + 1) % N, u = j - p, k = 0.86;
        const x = (X[p] + (X[n] - X[p]) * u) * k, y = (Y[p] + (Y[n] - Y[p]) * u) * k;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.strokeStyle = rgba('#f2fffc', 0.13); c.lineWidth = R * clamp(0.085 - q * 0.02, 0.02, 1); c.stroke();
    }
  }
}
