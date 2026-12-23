import { clamp, hash2, hexToRgb, makeRng, TAU } from '../engine/math';
import type { Environment } from '../sim/environment';
import type { Biome } from './terrain';
import { FRAG, VERT } from './worldShader';

/**
 * The lit world beneath the animals, painted by one WebGL2 fragment shader and copied under the 2D scene:
 * a sea floor with relief, caustics and haze; sunlit ground; water that refracts, shoals and breaks into foam;
 * and, in the microscopic eras, slow volumes of fluid.
 *
 * The simulation stays the only authority on where land and water are: its shorelines are sampled into a small
 * distance-field texture, rebuilt only when the view leaves it. Where WebGL2 is missing (or the device cannot keep
 * up) `ready` is false and the renderer falls back to the 2D painters.
 */

/** World units (before `env.scale`) per shader unit: the width of a beach band. */
export const BAND = 120;
const FIELD = 96;
const NOISE = 256, DETAIL = 512;

export interface WorldView {
  w: number; h: number; cx: number; cy: number; z: number; time: number; light: number; era: number;
  deep: string; near: string;
  zones: Record<string, number>;
  biome: Biome | null;
}

type Uniforms = Record<string, WebGLUniformLocation | null>;

export class World {
  readonly canvas = document.createElement('canvas');
  ready = false;
  /** render resolution in device pixels per CSS pixel; lowered by adaptive quality */
  quality = 1.5;
  private gl: WebGL2RenderingContext | null = null;
  private u: Uniforms = {};
  private field = new Float32Array(FIELD * FIELD * 4);
  private fieldTex: WebGLTexture | null = null;
  /** field rectangle in bands: x, y, size; and what it was built for */
  private rect = { x: 0, y: 0, s: 0, key: '' };

  constructor() {
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.ready = false; });
    this.canvas.addEventListener('webglcontextrestored', () => this.init());
    this.gl = this.canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    this.init();
  }

  /** Give up on the shader for good (the device cannot keep up with it). */
  disable() { this.ready = false; this.gl = null; }

  private init() {
    const gl = this.gl;
    if (!gl || gl.isContextLost()) return;
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src); gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    const vs = compile(gl.VERTEX_SHADER, VERT), fs = compile(gl.FRAGMENT_SHADER, FRAG);
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      console.warn('World shader unavailable, using the 2D painter:', gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(prog));
      return;
    }
    gl.useProgram(prog);
    this.u = {};
    const n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < n; i++) { const name = gl.getActiveUniform(prog, i)!.name; this.u[name] = gl.getUniformLocation(prog, name); }
    const tex = (unit: number, repeat: boolean) => {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
      const wrap = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, repeat ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      return t;
    };
    tex(0, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, NOISE, NOISE, 0, gl.RGBA, gl.UNSIGNED_BYTE, noiseTile(NOISE));
    gl.generateMipmap(gl.TEXTURE_2D);
    tex(1, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, DETAIL, DETAIL, 0, gl.RGBA, gl.UNSIGNED_BYTE, detailTile(DETAIL));
    gl.generateMipmap(gl.TEXTURE_2D);
    this.fieldTex = tex(2, false);
    this.rect.key = '';
    gl.uniform1i(this.u.tN, 0); gl.uniform1i(this.u.tD, 1); gl.uniform1i(this.u.tF, 2);
    this.ready = true;
  }

  /** Paint the view. Returns false when the caller must paint the background itself. */
  render(env: Environment, v: WorldView): boolean {
    const gl = this.gl;
    if (!gl || !this.ready) return false;
    const W = Math.max(1, Math.round(v.w * this.quality)), H = Math.max(1, Math.round(v.h * this.quality));
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; }
    gl.viewport(0, 0, W, H);
    const unit = BAND * env.scale;
    const hx = v.w / 2 / v.z / unit, hy = v.h / 2 / v.z / unit, cx = v.cx / unit, cy = v.cy / unit;
    if (env.land) this.updateField(env, cx, cy, Math.max(hx, hy));
    const u = this.u;
    const col = (loc: WebGLUniformLocation | null, hex: string) => { const [r, g, b] = hexToRgb(hex); gl.uniform3f(loc, r / 255, g / 255, b / 255); };
    gl.uniform2f(u.uCam, cx, cy);
    gl.uniform2f(u.uHalf, hx, hy);
    gl.uniform2f(u.uRes, W, H);
    gl.uniform1f(u.uT, v.time % 3600);
    gl.uniform1f(u.uLight, v.light);
    gl.uniform1f(u.uMicro, v.era <= 3 ? 1 : 0);
    gl.uniform1f(u.uWinter, env.winter);
    gl.uniform4f(u.uZ, v.zones.shallows, v.zones.thicket, v.zones.vents, v.zones.abyss);
    col(u.uDeep, v.deep); col(u.uNear, v.near);
    gl.uniform1f(u.uLand, env.land ? 1 : 0);
    if (env.land && v.biome) {
      const B = v.biome;
      gl.uniform3f(u.uField, this.rect.x, this.rect.y, this.rect.s);
      col(u.uG, B.ground); col(u.uA, B.patches[0]); col(u.uB, B.patches[1]); col(u.uC, B.patches[2]); col(u.uS, B.sand);
      gl.uniform3f(u.uTurf, B.turf, B.embers, B.grain ?? 1);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  }

  /** Sample the shorelines around the view: signed distances (positive on dry ground) to the sea, the lake and the river, and where forest gathers. */
  private updateField(env: Environment, cx: number, cy: number, half: number) {
    const r = this.rect, unit = BAND * env.scale;
    const key = `${env.scale}|${env.inland}|${env.lake}|${env.river}`;
    // (a field far larger than the view is too coarse: rebuild when zoomed in as well)
    if (r.key === key && cx - half > r.x && cx + half < r.x + r.s && cy - half > r.y && cy + half < r.y + r.s && r.s < half * 4) return;
    const s = half * 3, step = s / FIELD;
    r.key = key; r.s = s; r.x = cx - s / 2; r.y = cy - s / 2;
    const [ix, iy, irad] = env.island, [lx, ly] = env.lakeBasin;
    const f = this.field;
    for (let j = 0, q = 0; j < FIELD; j++) {
      const y = (r.y + (j + 0.5) * step) * unit;
      for (let i = 0; i < FIELD; i++, q += 4) {
        const x = (r.x + (i + 0.5) * step) * unit;
        const c0 = env.coastY(x), slope = (env.coastY(x + unit * 0.1) - c0) / (unit * 0.1);
        let sea = (c0 - y) / Math.sqrt(1 + slope * slope);
        const id = Math.hypot(x - ix, y - iy);
        if (id < irad * 3) sea = Math.max(sea, env.islandRadius(Math.atan2(y - iy, x - ix)) - id);
        const lake = env.lake ? Math.hypot(x - lx, y - ly) - env.lakeRadius(Math.atan2(y - ly, x - lx)) : 1e6;
        const river = env.riverDist(x, y);
        f[q] = clamp(sea / unit, -30, 30);
        f[q + 1] = clamp(lake / unit, -30, 30);
        f[q + 2] = clamp(river / unit, -30, 30);
        f[q + 3] = env.forest(x, y);
      }
    }
    const gl = this.gl!;
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.fieldTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, FIELD, FIELD, 0, gl.RGBA, gl.FLOAT, f);
  }
}

/** Tileable fractal height (R), its slope (G, B) and rounded cells (A). */
function noiseTile(S: number): Uint8Array {
  const H = new Float32Array(S * S);
  let amp = 1, total = 0;
  for (let f = 4, o = 0; f <= 64; f *= 2, o++, amp *= 0.52) {
    total += amp;
    const g = new Float32Array(f * f);
    for (let i = 0; i < g.length; i++) g[i] = hash2(i % f + o * 17.3, Math.floor(i / f) + o * 9.1);
    for (let y = 0; y < S; y++) {
      const v = (y / S) * f, y0 = Math.floor(v), fy = v - y0, sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const r0 = y0 * f, r1 = ((y0 + 1) % f) * f;
      for (let x = 0; x < S; x++) {
        const u = (x / S) * f, x0 = Math.floor(u), fx = u - x0, sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10), x1 = (x0 + 1) % f;
        const a = g[r0 + x0] + (g[r0 + x1] - g[r0 + x0]) * sx, b = g[r1 + x0] + (g[r1 + x1] - g[r1 + x0]) * sx;
        H[y * S + x] += (a + (b - a) * sy) * amp;
      }
    }
  }
  // scattered points for the cells, bucketed so each texel looks at nine
  const C = 16, px = new Float32Array(C * C), py = new Float32Array(C * C);
  for (let i = 0; i < C * C; i++) { px[i] = hash2(i % C, Math.floor(i / C) + 40); py[i] = hash2(i % C + 90, Math.floor(i / C)); }
  const out = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, q = i * 4;
    const h = H[i] / total;
    const dx = (H[y * S + ((x + 1) % S)] - H[y * S + ((x + S - 1) % S)]) / total, dy = (H[((y + 1) % S) * S + x] - H[((y + S - 1) % S) * S + x]) / total;
    let d1 = 9;
    const u = (x / S) * C, v = (y / S) * C, cu = Math.floor(u), cv = Math.floor(v);
    for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const c = ((cv + j + C) % C) * C + ((cu + k + C) % C);
      d1 = Math.min(d1, Math.hypot(cu + k + px[c] - u, cv + j + py[c] - v));
    }
    out[q] = clamp((h - 0.5) * 1.7 + 0.5, 0, 1) * 255;
    out[q + 1] = clamp(dx * 7 + 0.5, 0, 1) * 255;
    out[q + 2] = clamp(dy * 7 + 0.5, 0, 1) * 255;
    out[q + 3] = clamp(d1, 0, 1) * 255;
  }
  return out;
}

/** Hand-scattered surface detail, tileable, one material per channel: turf (R), grit and pebbles (G), rippled sand (B). */
function detailTile(S: number): Uint8Array {
  const rnd = makeRng(977);
  const layer = (paint: (g: CanvasRenderingContext2D, wrap: (x: number, y: number, r: number, f: (x: number, y: number) => void) => void) => void) => {
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
    paint(g, (x, y, r, f) => { for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) if (x + ox > -r && x + ox < S + r && y + oy > -r && y + oy < S + r) f(x + ox, y + oy); });
    return g.getImageData(0, 0, S, S).data;
  };
  const grey = (v: number, a: number) => `rgba(${v},${v},${v},${a})`;
  // turf: tussocks of short blades fanning out of a common root, each darker at the base than at the tip
  const turf = layer((g, wrap) => {
    g.lineCap = 'round';
    for (let i = 0; i < 2600; i++) {
      const x = rnd() * S, y = rnd() * S, lean = rnd() * TAU, tone = 96 + rnd() * 100, n = 4 + Math.floor(rnd() * 4);
      const blades = Array.from({ length: n }, () => [lean + (rnd() - 0.5) * 4.4, 3 + rnd() * 7]);
      wrap(x, y, 18, (qx, qy) => {
        g.fillStyle = grey(36, 0.22); g.beginPath(); g.arc(qx + 1.2, qy + 1.6, 4, 0, TAU); g.fill();
        for (const [a, l] of blades) {
          const ex = qx + Math.cos(a) * l, ey = qy + Math.sin(a) * l;
          g.strokeStyle = grey(34, 0.22); g.lineWidth = 1.8; g.beginPath(); g.moveTo(qx + 1, qy + 1.4); g.lineTo(ex + 1.2, ey + 1.6); g.stroke();
          g.strokeStyle = grey(tone, 0.75); g.lineWidth = 1.5; g.beginPath(); g.moveTo(qx, qy); g.lineTo(ex, ey); g.stroke();
        }
      });
    }
  });
  // grit: sand grains, then stones with a lit side and a shadow
  const grit = layer((g, wrap) => {
    for (let i = 0; i < 9000; i++) { g.fillStyle = grey(rnd() < 0.5 ? 40 : 220, 0.1 + rnd() * 0.2); const s = 0.6 + rnd() * 1.4; g.fillRect(rnd() * S, rnd() * S, s, s); }
    for (let i = 0; i < 190; i++) {
      const x = rnd() * S, y = rnd() * S, r = 1.2 + rnd() * rnd() * 6, a = rnd() * TAU, e = 0.6 + rnd() * 0.35, tone = 110 + rnd() * 60;
      wrap(x, y, r * 2, (qx, qy) => {
        g.fillStyle = grey(20, 0.35); g.beginPath(); g.ellipse(qx + r * 0.3, qy + r * 0.4, r, r * e, a, 0, TAU); g.fill();
        g.fillStyle = grey(tone, 0.9); g.beginPath(); g.ellipse(qx, qy, r, r * e, a, 0, TAU); g.fill();
        g.fillStyle = grey(230, 0.35); g.beginPath(); g.ellipse(qx - r * 0.25, qy - r * 0.28, r * 0.5, r * e * 0.42, a, 0, TAU); g.fill();
      });
    }
  });
  // sand: long wind or wave ripples that wander and break, plus grain
  const sand = layer((g) => {
    const img = g.getImageData(0, 0, S, S), d = img.data, k = TAU / S;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const bend = Math.sin(x * k * 2 + 1) * 1.6 + Math.sin(x * k * 3 + y * k * 2) * 1.1 + Math.sin(x * k * 5 - y * k * 3 + 2) * 0.5;
      const ph = y * k * 19 + bend * 1.5 + x * k * 2;
      const crest = Math.pow(0.5 + 0.5 * Math.sin(ph), 1.8), strength = 0.55 + 0.45 * Math.sin(x * k * 2 + Math.sin(y * k * 3) * 1.4);
      const v = clamp(104 + (crest - 0.35) * 120 * strength + (rnd() - 0.5) * 34, 0, 255), q = (y * S + x) * 4;
      d[q] = d[q + 1] = d[q + 2] = v;
    }
    g.putImageData(img, 0, 0);
  });
  const out = new Uint8Array(S * S * 4);
  for (let q = 0; q < out.length; q += 4) { out[q] = turf[q]; out[q + 1] = grit[q]; out[q + 2] = sand[q]; out[q + 3] = 255; }
  return out;
}
