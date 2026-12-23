import { rand, rgba, TAU } from '../engine/math';
import { drawGlow } from './sprites';

type Kind = 'spark' | 'ring' | 'bubble' | 'text' | 'shard' | 'beam' | 'debris' | 'gene' | 'puff';

interface P {
  active: boolean;
  kind: Kind;
  x: number; y: number; vx: number; vy: number;
  life: number; max: number;
  size: number; grow: number;
  color: string;
  text: string;
  drag: number;
  ex: number; ey: number;
}

/** Pooled world-space particle effects. */
export class Fx {
  private pool: P[] = [];
  constructor(n = 700) {
    for (let i = 0; i < n; i++) this.pool.push({ active: false, kind: 'spark', x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 1, grow: 0, color: '#fff', text: '', drag: 2, ex: 0, ey: 0 });
  }
  private get(): P | null {
    for (const p of this.pool) if (!p.active) return p;
    return null;
  }
  spawn(kind: Kind, x: number, y: number, o: Partial<P> = {}): P | null {
    const p = this.get();
    if (!p) return null;
    p.active = true; p.kind = kind; p.x = x; p.y = y;
    p.vx = o.vx ?? 0; p.vy = o.vy ?? 0; p.life = 0; p.max = o.max ?? 0.8;
    p.size = o.size ?? 2; p.grow = o.grow ?? 0; p.color = o.color ?? '#ffffff'; p.text = o.text ?? ''; p.drag = o.drag ?? 2.5;
    return p;
  }
  beam(x1: number, y1: number, x2: number, y2: number, color: string, width: number, max = 0.25) {
    const p = this.spawn('beam', x1, y1, { size: width, max, color, drag: 0 });
    if (p) { p.ex = x2; p.ey = y2; }
  }
  burst(x: number, y: number, n: number, color: string, speed: number, size: number) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), s = rand(0.3, 1) * speed;
      this.spawn('spark', x, y, { vx: Math.cos(a) * s, vy: Math.sin(a) * s, max: rand(0.4, 0.9), size: size * rand(0.6, 1.3), color });
    }
  }
  ring(x: number, y: number, r0: number, r1: number, color: string, max = 0.6) {
    this.spawn('ring', x, y, { size: r0, grow: (r1 - r0) / max, max, color });
  }
  text(x: number, y: number, text: string, color: string, size: number) {
    this.spawn('text', x, y, { vy: -size * 2.2, max: 1.1, size, color, text, drag: 1.5 });
  }
  bubbles(x: number, y: number, n: number, size: number) {
    for (let i = 0; i < n; i++) this.spawn('bubble', x + rand(-size, size), y + rand(-size, size), { vx: rand(-6, 6) * size * 0.2, vy: -rand(10, 30) * size * 0.12, max: rand(0.8, 1.6), size: size * rand(0.15, 0.4), color: '#e0fffb', drag: 0.8 });
  }
  shards(x: number, y: number, n: number, color: string, speed: number, size: number) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), s = rand(0.5, 1) * speed;
      this.spawn('shard', x, y, { vx: Math.cos(a) * s, vy: Math.sin(a) * s, max: rand(0.5, 1), size: size * rand(0.6, 1.2), color, drag: 3 });
    }
  }
  /** A soft cloud that swells and thins: dust from a footfall, silt or water stirred by a tail. `alpha` is its peak opacity. */
  puff(x: number, y: number, size: number, color: string, alpha: number) {
    const p = this.spawn('puff', x + rand(-size, size) * 0.5, y + rand(-size, size) * 0.5, { vx: rand(-1, 1) * size * 0.8, vy: rand(-1, 1) * size * 0.8, max: rand(0.6, 1.1), size, grow: size * 1.6, color, drag: 2 });
    if (p) p.ex = alpha;
  }
  /** Decomposition: membrane fragments and organic matter drifting off slowly. */
  debris(x: number, y: number, n: number, color: string, r: number) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), s = rand(0.2, 1) * r * 1.4;
      this.spawn('debris', x + Math.cos(a) * r * 0.4, y + Math.sin(a) * r * 0.4, { vx: Math.cos(a) * s, vy: Math.sin(a) * s, max: rand(1.6, 3), size: r * rand(0.08, 0.2), color, drag: 1.6, grow: 0 });
    }
  }
  /** Genetic material spiralling into the body during an evolutionary transformation. */
  gene(x: number, y: number, n: number, colors: string[], radius: number, dur = 1.1) {
    for (let i = 0; i < n; i++) {
      const p = this.spawn('gene', x, y, { max: dur * rand(0.8, 1.1), size: radius * rand(0.85, 1.15), color: colors[i % colors.length], drag: 0 });
      if (p) { p.ex = rand(0, TAU); p.ey = i % 2 ? 1 : -1; p.grow = radius * 0.05; p.vx = x; p.vy = y; }
    }
  }
  update(dt: number) {
    for (const p of this.pool) {
      if (!p.active) continue;
      p.life += dt;
      if (p.life >= p.max) { p.active = false; continue; }
      if (p.kind === 'gene') continue; // positioned analytically
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.size += p.grow * dt;
    }
  }
  clear() { for (const p of this.pool) p.active = false; }

  draw(ctx: CanvasRenderingContext2D, zoom: number, minX: number, minY: number, maxX: number, maxY: number) {
    for (const p of this.pool) if (p.active && p.kind === 'puff') { const k = p.life / p.max; drawGlow(ctx, p.color, p.x, p.y, p.size, p.ex * Math.min(1, k * 6) * (1 - k)); }
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.pool) {
      if (!p.active || p.kind !== 'gene') continue;
      // double helix arms converging on the centre (vx, vy hold the centre)
      const k = p.life / p.max;
      const rad = p.size * (1 - k) * (1 - k);
      const a = p.ex + p.ey * k * 7;
      const gx = p.vx + Math.cos(a) * rad, gy = p.vy + Math.sin(a) * rad;
      drawGlow(ctx, p.color, gx, gy, p.grow * (1.5 + k), 0.8 * Math.min(1, k * 4));
    }
    for (const p of this.pool) {
      if (!p.active || p.kind !== 'spark') continue;
      if (p.x < minX || p.x > maxX || p.y < minY || p.y > maxY) continue;
      const k = 1 - p.life / p.max;
      drawGlow(ctx, p.color, p.x, p.y, p.size * 2.5, k * 0.9);
      // a hot core, drawn out along its flight while it is still quick
      const v = Math.hypot(p.vx, p.vy);
      if (v > p.size * 4) {
        const l = Math.min(p.size * 5, v * 0.05) / v;
        ctx.strokeStyle = rgba(p.color, k * 0.85); ctx.lineWidth = p.size * 0.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * l, p.y - p.vy * l); ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const p of this.pool) {
      if (!p.active || p.kind === 'spark' || p.kind === 'gene' || p.kind === 'puff') continue;
      if (p.x < minX - 200 || p.x > maxX + 200 || p.y < minY - 200 || p.y > maxY + 200) continue;
      const k = 1 - p.life / p.max;
      if (p.kind === 'ring') {
        // a pressure wave: a broad faint swell behind a crisp leading edge
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU);
        ctx.strokeStyle = rgba(p.color, 0.16 * k); ctx.lineWidth = p.size * 0.22 * k; ctx.stroke();
        ctx.strokeStyle = rgba(p.color, 0.75 * k * k); ctx.lineWidth = Math.max(1 / zoom, p.size * 0.035 * k); ctx.stroke();
      } else if (p.kind === 'bubble') {
        ctx.strokeStyle = rgba(p.color, 0.45 * k);
        ctx.lineWidth = Math.max(0.6 / zoom, p.size * 0.15);
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.stroke();
      } else if (p.kind === 'debris') {
        ctx.fillStyle = rgba(p.color, 0.45 * k);
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.life * 0.8 + p.size * 7);
        ctx.beginPath(); ctx.ellipse(0, 0, p.size, p.size * 0.45, 0, 0, TAU); ctx.fill();
        ctx.restore();
      } else if (p.kind === 'shard') {
        ctx.fillStyle = rgba(p.color, 0.8 * k);
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.life * 8 + p.size);
        ctx.beginPath(); ctx.moveTo(-p.size, 0); ctx.quadraticCurveTo(0, -p.size * 0.75, p.size * 1.2, 0); ctx.quadraticCurveTo(0, p.size * 0.2, -p.size, 0); ctx.fill();
        ctx.restore();
      } else if (p.kind === 'beam') {
        ctx.strokeStyle = rgba(p.color, 0.9 * k);
        ctx.lineCap = 'round';
        ctx.lineWidth = p.size * k;
        const ext = Math.min(1, p.life / (p.max * 0.35));
        ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + (p.ex - p.x) * ext, p.y + (p.ey - p.y) * ext); ctx.stroke();
      } else if (p.kind === 'text') {
        const a = p.life < 0.15 ? p.life / 0.15 : k;
        const pop = 1 + 0.35 * Math.max(0, 1 - p.life / 0.16); // lands a little large, then settles
        ctx.font = `600 ${p.size * pop}px Outfit, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = rgba('#001018', 0.6 * a);
        ctx.fillText(p.text, p.x + p.size * 0.06, p.y + p.size * 0.08);
        ctx.fillStyle = rgba(p.color, a);
        ctx.fillText(p.text, p.x, p.y);
      }
    }
  }
}
