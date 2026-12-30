import { clamp, damp, mixHex, rand, rgba, TAU } from '../engine/math';
import { ZONES, type ZoneId } from '../sim/environment';
import type { Game } from '../game/game';
import type { Organism } from '../sim/entities';
import { drawOrganism, type FoodVacuole } from './organismDraw';
import { bokehSprite, drawGlow, makeNebulaTile } from './sprites';
import { Fx } from './fx';
import { Microcosm } from './microcosm';
import { lerpLook, type Look } from './look';
import { DepthLife } from './depthLife';
import { drawMetamorph, emergeScale } from './metamorph';
import { metaSwapFor } from '../game/game';
import { fireStrength } from '../sim/environment';
import { Terrain } from './terrain';
import { World } from './world';
import { drawFossil, prepareFossil } from './fossilStone';
import { drawBoulder, drawVent } from './stone';

interface Snow { x: number; y: number; s: number; d: number; a: number }

export class Renderer {
  ctx: CanvasRenderingContext2D;
  dpr = 1;
  w = 0; h = 0;
  cam = { x: 0, y: 0, zoom: 1.8, shake: 0 };
  fx = new Fx();
  private nebulaA: HTMLCanvasElement;
  private nebulaB: HTMLCanvasElement;
  private snow: Snow[] = [];
  private bokeh: Snow[] = [];
  private vignette: HTMLCanvasElement | null = null;
  private bloom = [document.createElement('canvas'), document.createElement('canvas')];
  private visible: Organism[] = [];
  private zw: Record<ZoneId, number> = { shallows: 0, drift: 0, thicket: 0, vents: 0, abyss: 0, land: 0 };
  hurtFlash = 0;
  evolveFlash = 0;
  /** the side a fossil is being brushed clean from (held while the work goes on) */
  private fossilFrom = 0;
  time = 0;
  /** environmental layers: molecules, debris, distant life, flow, reactions */
  micro = new Microcosm();
  /** Blender-rendered 3D microorganisms drifting in the parallax depths */
  depth = new DepthLife();
  /** dry land: ground, shoreline, plants and the weather over them */
  terrain = new Terrain();
  /** the lit ground, sea floor and water beneath everything (WebGL2; the 2D painters stand in without it) */
  world = new World();
  /** 0..1: the player's body is on dry ground (casts a shadow, loses its underwater glow) */
  private playerGround = 0;
  /** looping caustic light (12 frames, tinted once on load) */
  private caustics: HTMLCanvasElement | null = null;
  /** old body captured when a metamorphosis begins */
  private metaOld: Look | null = null;
  /** scale of the player's body (emergence after a metamorphosis) */
  private bodyScale = 1;
  /** food vacuoles digesting inside the player */
  food: FoodVacuole[] = [];
  /** evolutionary transformation: the body morphs from the old look into the new one */
  private shownLook: Look | null = null;
  private morphFrom: Look | null = null;
  private morphT = 1;
  /** species being catalogued: a specimen reticle locks on */
  scans: { o: Organism; t: number; name: string; id: number }[] = [];
  /** distance moved since the last puff of dust or water */
  private stir = 0;
  /** ash and dust falling through the impact winter (screen space) */
  private ash: Snow[] = [];
  /** the bolide's bearing across the sky (chosen when the impact begins) */
  private impactDir = 0.6;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.nebulaA = makeNebulaTile(768, ['#1fb6c9', '#2a6fd6', '#38d39f', '#8a5adf'], 7);
    this.nebulaB = makeNebulaTile(512, ['#7af5df', '#4cc9f0', '#b8f2e6', '#ffd6a5'], 13);
    for (let i = 0; i < 90; i++) this.snow.push({ x: Math.random(), y: Math.random(), s: rand(0.5, 1.8), d: [0.25, 0.5, 0.8][i % 3], a: rand(0.15, 0.5) });
    for (let i = 0; i < 110; i++) this.ash.push({ x: Math.random(), y: Math.random(), s: rand(0.6, 2.4), d: [0.4, 0.7, 1.1][i % 3], a: rand(0.2, 0.6) });
    for (let i = 0; i < 9; i++) this.bokeh.push({ x: Math.random(), y: Math.random(), s: rand(30, 90), d: rand(1.2, 1.6), a: rand(0.25, 0.6) });
    this.resize();
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d')!;
      g.drawImage(img, 0, 0);
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = '#a8fff0';
      g.fillRect(0, 0, c.width, c.height);
      this.caustics = c;
    };
    img.src = './assets/fx/caustics.webp';
  }

  /** Render resolution cap; lowered automatically on devices that struggle. */
  maxDpr = 2;

  /** Step render resolution down one notch. Returns false if already at the floor. */
  degrade(): boolean {
    if (this.maxDpr <= 1) {
      // last resort: the flat 2D background
      if (!this.world.ready) return false;
      this.world.disable();
      return true;
    }
    this.maxDpr = this.maxDpr > 1.5 ? 1.5 : 1;
    this.depth.density = this.maxDpr > 1 ? 0.7 : 0.45;
    this.resize();
    return true;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, this.maxDpr);
    const w = window.innerWidth, h = window.innerHeight;
    this.dpr = dpr; this.w = w; this.h = h;
    this.world.quality = this.maxDpr > 1.5 ? Math.min(dpr, 1.25) : this.maxDpr > 1 ? 1 : 0.7;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    // vignette
    const v = document.createElement('canvas');
    v.width = Math.round(w / 2); v.height = Math.round(h / 2);
    const g = v.getContext('2d')!;
    const grad = g.createRadialGradient(v.width / 2, v.height / 2, Math.min(v.width, v.height) * 0.3, v.width / 2, v.height / 2, Math.hypot(v.width, v.height) * 0.55);
    grad.addColorStop(0, 'rgba(0,3,8,0)');
    grad.addColorStop(0.55, 'rgba(0,3,8,0.18)');
    grad.addColorStop(1, 'rgba(0,2,6,0.86)');
    g.fillStyle = grad; g.fillRect(0, 0, v.width, v.height);
    this.vignette = v;
  }

  /** On-screen player radius in CSS px — keeps the organism readable on any device. */
  screenPlayerR() {
    const m = Math.min(this.w, this.h);
    return 24 * Math.sqrt(m / 390);
  }

  viewRadiusWorld() {
    return Math.hypot(this.w, this.h) / 2 / this.cam.zoom;
  }

  updateCamera(game: Game, dt: number) {
    const p = game.player;
    if (game.state === 'descent') { this.followDescent(game); return; }
    let targetZoom = this.bodyZoom(game) * (1 - game.danger * 0.08);
    // metamorphosis: the camera leans in on the cyst, then eases back as the new body unfolds
    if (game.state === 'metamorph') {
      const mt = game.metaT;
      const sw = metaSwapFor(game.metaEra);
      targetZoom = this.bodyZoom(game) * (game.metaEra === 9 ? (mt < sw ? 1 - 0.3 * Math.min(1, mt / 2.4) : 1.1) : mt < sw ? 1 + 0.55 * Math.min(1, mt / sw) : 1.25);
    }
    this.cam.zoom = damp(this.cam.zoom, targetZoom, 2.2, dt);
    const lead = 0.35;
    const tx = p.x + p.vx * lead, ty = p.y + p.vy * lead;
    this.cam.x = damp(this.cam.x, tx, 4.5, dt);
    this.cam.y = damp(this.cam.y, ty, 4.5, dt);
    this.cam.shake = Math.max(0, this.cam.shake - dt * 2.5);
  }

  /** Falling back through the lineage: the camera holds each body dead centre and flies into it. */
  private followDescent(game: Game) {
    const p = game.player, d = game.descent!;
    // without the flight (reduced motion) bodies simply give way to one another
    this.cam.zoom = this.bodyZoom(game) * (this.still.matches ? (d.last ? 1.9 : d.i || d.full ? 2.1 : 1) : d.zoom);
    // home: the cell makes room for the summary beside or below it
    const k = d.aside;
    this.cam.x = p.x + (this.sideSheet ? this.w * 0.24 * k / this.cam.zoom : 0);
    this.cam.y = p.y + (this.sideSheet ? 0 : this.h * 0.27 * k / this.cam.zoom);
    this.cam.shake = 0;
  }
  /** Wide screens put the summary at the side, tall ones underneath. */
  private get sideSheet() { return this.w > this.h; }
  private still = window.matchMedia('(prefers-reduced-motion: reduce)');

  /** The inside of a body closing over the view, then opening onto the one within it. */
  private drawPassage(ctx: CanvasRenderingContext2D, w: number, h: number, inside: number, entering: boolean, color: string) {
    if (inside <= 0) return;
    const R = Math.hypot(w, h) / 2, deep = mixHex(color, '#01090e', 0.45);
    if (entering || inside >= 1) {
      ctx.globalAlpha = inside; ctx.fillStyle = deep; ctx.fillRect(0, 0, w, h); ctx.globalAlpha = 1;
      return;
    }
    // opening: a hole in the middle widens until the wall of the body has passed the edges of the view
    const hole = (1 - inside) * R * 1.25;
    const g = ctx.createRadialGradient(w / 2, h / 2, Math.max(0, hole - R * 0.55), w / 2, h / 2, hole + R * 0.12);
    g.addColorStop(0, rgba(deep, inside * inside * 0.7)); g.addColorStop(0.8, rgba(deep, 0.35 + inside * 0.6)); g.addColorStop(0.9, rgba(mixHex(color, '#ffffff', 0.35), 0.55 * inside + 0.15)); g.addColorStop(1, rgba(deep, 1));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }

  /** Zoom that frames the player's body; slender animal bodies get a closer camera. */
  bodyZoom(game: Game) {
    const p = game.player;
    return this.screenPlayerR() / p.r * (p.look.body === 'swimmer' ? 1.45 : 1);
  }

  snapCamera(game: Game) {
    this.cam.x = game.player.x; this.cam.y = game.player.y;
    this.cam.zoom = this.bodyZoom(game);
  }

  render(game: Game, dt: number) {
    this.time += dt;
    const ctx = this.ctx, w = this.w, h = this.h, dpr = this.dpr;
    const env = game.env;
    const cam = this.cam;
    const z = cam.zoom;
    const sx = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake * 10 : 0;
    const sy = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake * 10 : 0;
    const cx = cam.x, cy = cam.y;

    // ───────────── background (screen space) ─────────────
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    env.zoneWeights(cx, cy, this.zw);
    const era = game.player.eraIndex;
    const micro = era <= 3;
    this.micro.setEra(era);
    const [deep, near] = this.micro.backdrop(env, cx, cy, era, blend(this.zw, (k) => ZONES[k].deep), blend(this.zw, (k) => ZONES[k].near));
    const light = env.light(cx, cy);
    this.terrain.update(env, cx, cy, dt);
    const WORLD_W = env.w, WORLD_H = env.h;
    const depthDark = clamp(cy / WORLD_H, 0, 1);
    const top = mixHex(near, '#000000', depthDark * 0.35);
    const bottom = mixHex(deep, '#000000', depthDark * 0.25);
    const lit = this.world.render(env, { w, h, cx: cx - sx / z, cy: cy - sy / z, z, time: this.time, light, era, near: top, deep: bottom, zones: this.zw, biome: env.land ? this.terrain.biome(era) : null });
    if (lit) ctx.drawImage(this.world.canvas, 0, 0, w, h);
    else {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, top);
      bg.addColorStop(1, bottom);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
    }

    // when the whole view is dry ground, everything underwater is painted over: don't draw it at all
    const dry = this.allLand(env, cx, cy, w / z / 2, h / z / 2);
    // the drifting layers are screen-space: over lit ground they would float across the beach, so they thin out as a shore comes into view
    const open = lit && env.land ? clamp(-this.terrain.shoreDist(env, cx, cy) * z / Math.max(w, h) * 2.4 - 0.9, 0, 1) : 1;

    if (!dry && open > 0.01) {
      if (!lit) {
        // soft cytoplasmic clouds (parallax)
        ctx.globalCompositeOperation = 'lighter';
        this.tile(this.nebulaA, cx * z * 0.05, cy * z * 0.05, (micro ? 0.14 : 0.34) + light * (micro ? 0.1 : 0.16), 1.4);
        this.tile(this.nebulaB, cx * z * 0.12, cy * z * 0.12, (micro ? 0.1 : 0.24) + light * (micro ? 0.1 : 0.2), 1);
        ctx.globalCompositeOperation = 'source-over';

        // caustic light rippling through the water: strongest in the sunlit shallows
        const causticA = (this.caustics ? 1 : 0) * Math.pow(Math.max(0, light - 0.2), 1.3) * (micro ? 0.22 : 0.3) * (env.isLand(cx, cy) ? 0 : 1);
        if (causticA > 0.01) this.drawCaustics(ctx, w, h, cx * z * 0.35, cy * z * 0.35, causticA);

        // sunlight shafts only once life is large enough to see the surface (Era IV+)
        if (!micro && light > 0.15) {
          ctx.globalCompositeOperation = 'lighter';
          const n = 5;
          for (let i = 0; i < n; i++) {
            const baseX = ((i / n) * w * 1.6 - (cx * z * 0.08) % (w * 1.6) + w * 1.6) % (w * 1.6) - w * 0.3;
            const sway = Math.sin(this.time * 0.25 + i * 1.7) * 40;
            const bw = 60 + (i % 3) * 50;
            const a = (light - 0.15) * 0.16 * (0.6 + 0.4 * Math.sin(this.time * 0.4 + i * 2.1));
            const g = ctx.createLinearGradient(0, 0, 0, h);
            g.addColorStop(0, `rgba(190,255,240,${a})`);
            g.addColorStop(1, 'rgba(190,255,240,0)');
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(baseX + sway, 0);
            ctx.lineTo(baseX + sway + bw, 0);
            ctx.lineTo(baseX + sway + bw * 2.2 + 120, h);
            ctx.lineTo(baseX + sway + 120, h);
            ctx.closePath();
            ctx.fill();
          }
          ctx.globalCompositeOperation = 'source-over';
        }
      }

      // the living soup: distant cells, molecules, debris, flow and Brownian motion
      this.micro.drawBack(ctx, w, h, cx, cy, z, env, light, dt, lit, open);
      // 3D microorganisms in the depths (GITCRAFT MeshCraft renders)
      this.depth.setEra(era);
      ctx.globalCompositeOperation = 'lighter';
      this.depth.draw(ctx, w, h, cx, cy, z, this.time, light, lit ? open : env.isLand(cx, cy) ? 0.12 : 1);
      ctx.globalCompositeOperation = 'source-over';

      // drifting marine snow for the larger eras
      if (!micro) {
        ctx.fillStyle = '#d8fff6';
        for (const s of this.snow) {
          const px = mod(s.x * w * 1.2 - cx * z * s.d * 0.4 + this.time * 6 * s.d, w * 1.2) - w * 0.1;
          const py = mod(s.y * h * 1.2 - cy * z * s.d * 0.4 - this.time * 3 * s.d, h * 1.2) - h * 0.1;
          ctx.globalAlpha = s.a * (0.5 + light * 0.5) * open;
          ctx.beginPath(); ctx.arc(px, py, s.s * s.d * 0.9, 0, TAU); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
    }

    // ───────────── world space ─────────────
    const tx = w / 2 - cx * z + sx, ty = h / 2 - cy * z + sy;
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * tx, dpr * ty);
    const vw = w / z / 2 + 20, vh = h / z / 2 + 20;
    const minX = cx - vw, maxX = cx + vw, minY = cy - vh, maxY = cy + vh;
    const t = env.time;

    // biofilm strands: extracellular slime colonised by bacteria
    ctx.lineCap = 'round';
    for (const s of env.strands) {
      if (s.x + s.len < minX || s.x - s.len > maxX || s.y + s.len < minY || s.y - s.len > maxY) continue;
      const sway = Math.sin(t * 0.6 + s.seed) * 0.15;
      const a = s.angle + sway;
      const ex = s.x + Math.cos(a) * s.len, ey = s.y + Math.sin(a) * s.len;
      if (env.land && (env.isLand(s.x, s.y) || env.isLand(ex, ey) || env.isLand((s.x + ex) / 2, (s.y + ey) / 2))) continue; // the growing land has buried it
      const mx = (s.x + ex) / 2 + Math.cos(a + Math.PI / 2) * s.len * 0.3 * s.bend, my = (s.y + ey) / 2 + Math.sin(a + Math.PI / 2) * s.len * 0.3 * s.bend;
      // a rope of slime: a soft sheath thinning toward its ends, and fibres that twist round each other and fray
      const nx = Math.cos(a + Math.PI / 2), ny = Math.sin(a + Math.PI / 2);
      const wide = s.w * (micro ? 4 : 2.6);
      ctx.strokeStyle = micro ? 'rgba(80,200,150,0.05)' : 'rgba(80,190,140,0.075)';
      for (let q = 0; q < 3; q++) {
        const cut = q * 0.06, k = 1 - q * 0.28;
        ctx.lineWidth = wide * k;
        ctx.beginPath(); ctx.moveTo(s.x + (ex - s.x) * cut, s.y + (ey - s.y) * cut); ctx.quadraticCurveTo(mx, my, ex + (s.x - ex) * cut, ey + (s.y - ey) * cut); ctx.stroke();
      }
      for (let q = 0; q < 4; q++) {
        const o1 = Math.sin(q * 2.1 + s.seed) * wide * 0.42, o2 = Math.cos(q * 1.7 + s.seed * 2) * wide * 0.6, fray = (q - 1.5) * wide * 0.55;
        ctx.strokeStyle = q === 0 ? 'rgba(170,255,214,0.24)' : 'rgba(130,235,185,0.13)';
        ctx.lineWidth = s.w * (q === 0 ? 0.5 : 0.26);
        ctx.beginPath(); ctx.moveTo(s.x + nx * fray, s.y + ny * fray);
        ctx.bezierCurveTo(s.x + (mx - s.x) * 0.66 + nx * o1, s.y + (my - s.y) * 0.66 + ny * o1, ex + (mx - ex) * 0.66 + nx * o2, ey + (my - ey) * 0.66 + ny * o2, ex - nx * fray, ey - ny * fray);
        ctx.stroke();
      }
      if (micro && s.w * z > 0.8) {
        // bacteria anchored along the strand, gently twitching
        const nb = Math.min(12, Math.floor(s.len / (s.w * 5)));
        ctx.fillStyle = 'rgba(170,255,210,0.42)';
        ctx.beginPath();
        for (let k = 0; k < nb; k++) {
          const u = (k + 0.5) / nb;
          const qx = (1 - u) * (1 - u) * s.x + 2 * u * (1 - u) * mx + u * u * ex;
          const qy = (1 - u) * (1 - u) * s.y + 2 * u * (1 - u) * my + u * u * ey;
          const side = (k % 2 ? 1 : -1) * s.w * (1.1 + 0.3 * Math.sin(t * 3 + k + s.seed));
          const bx = qx + Math.cos(a + Math.PI / 2) * side, by = qy + Math.sin(a + Math.PI / 2) * side;
          const br = s.w * 0.55;
          ctx.moveTo(bx + br * 1.6, by); ctx.ellipse(bx, by, br * 1.6, br * 0.75, a + k, 0, TAU);
        }
        ctx.fill();
      }
    }

    // hydrothermal vents
    for (const v of env.vents) {
      if (v.x + v.r * 4 < minX || v.x - v.r * 4 > maxX || v.y + v.r * 4 < minY || v.y - v.r * 4 > maxY) continue;
      if (env.land && env.isLand(v.x, v.y)) continue;
      drawVent(ctx, v, t, micro);
      // rising shimmer
      if (Math.random() < dt * 8) this.fx.bubbles(v.x + rand(-v.r, v.r) * 0.3, v.y + rand(-v.r, v.r) * 0.3, 1, v.r * 0.22);
    }

    // dry land (Era VI+)
    if (env.land) this.terrain.drawGround(ctx, env, era, minX, minY, maxX, maxY, lit);
    if (env.fires.length) this.drawFires(ctx, env, minX, minY, maxX, maxY, false);

    // the edge of the charted world: the view dims and falls away
    if (minX < 0 || minY < 0 || maxX > WORLD_W || maxY > WORLD_H) {
      const fade = Math.min(maxX - minX, maxY - minY) * 0.22;
      const edge = (x0: number, y0: number, x1: number, y1: number, gx0: number, gy0: number, gx1: number, gy1: number) => {
        const g = ctx.createLinearGradient(gx0, gy0, gx1, gy1);
        g.addColorStop(0, 'rgba(0,6,14,0)');
        g.addColorStop(1, 'rgba(0,6,14,0.78)');
        ctx.fillStyle = g;
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        ctx.fillStyle = 'rgba(0,6,14,0.78)';
      };
      if (minX < 0) { edge(-fade * 0.2, minY - 10, fade * 0.8, maxY + 10, fade * 0.8, 0, -fade * 0.2, 0); ctx.fillRect(minX - 10, minY - 10, -fade * 0.2 - minX + 10, maxY - minY + 20); }
      if (maxX > WORLD_W) { edge(WORLD_W - fade * 0.8, minY - 10, WORLD_W + fade * 0.2, maxY + 10, WORLD_W - fade * 0.8, 0, WORLD_W + fade * 0.2, 0); ctx.fillRect(WORLD_W + fade * 0.2, minY - 10, maxX - WORLD_W, maxY - minY + 20); }
      if (minY < 0) { edge(minX - 10, -fade * 0.2, maxX + 10, fade * 0.8, 0, fade * 0.8, 0, -fade * 0.2); ctx.fillRect(minX - 10, minY - 10, maxX - minX + 20, -fade * 0.2 - minY + 10); }
      if (maxY > WORLD_H) { edge(minX - 10, WORLD_H - fade * 0.8, maxX + 10, WORLD_H + fade * 0.2, 0, WORLD_H - fade * 0.8, 0, WORLD_H + fade * 0.2); ctx.fillRect(minX - 10, WORLD_H + fade * 0.2, maxX - minX + 20, maxY - WORLD_H); }
    }


    // rocks: translucent mineral grains under the microscope; boulders once life is large
    for (const r of env.rocks) {
      if (r.x + r.r < minX || r.x - r.r > maxX || r.y + r.r < minY || r.y - r.r > maxY) continue;
      if (micro) { this.drawMineral(r.x, r.y, r.r, r.seed, game.env.zoneAt(r.x, r.y)); continue; }
      drawBoulder(ctx, r, era, !!env.land && env.isLand(r.x, r.y));
    }

    // one of your own past lives, lying in its slab
    const fs = game.fossil;
    if (fs) {
      const wet = !env.land || !env.isLand(fs.x, fs.y);
      const d = fs.r * 1.5;
      if (fs.x + d < minX || fs.x - d > maxX || fs.y + d < minY || fs.y - d > maxY) prepareFossil(fs.of, wet); // carved while it is out of sight
      else {
        const from = Math.atan2(game.player.y - fs.y, game.player.x - fs.x);
        if (fs.k > 0 && fs.k < 1 && game.state === 'playing') {
          // the front is brushed on by whoever stands there; grit comes off it
          if (Math.random() < dt * 14) this.fx.puff(fs.x + Math.cos(from + rand(-0.8, 0.8)) * fs.r * (1 - fs.k), fs.y + Math.sin(from + rand(-0.8, 0.8)) * fs.r * (1 - fs.k), fs.r * 0.22, wet ? '#cfe0d4' : '#d8c49c', 0.22);
        } else this.fossilFrom = from;
        drawFossil(ctx, fs.of, wet, fs.x, fs.y, fs.r, fs.k, this.fossilFrom);
      }
    }

    // chemical reactions blooming in the water
    this.micro.updateReactions(dt, minX, minY, maxX, maxY, game.player.r, game.player.x, game.player.y);
    this.micro.drawReactions(ctx, z);

    // nutrients
    ctx.globalCompositeOperation = 'lighter';
    for (const n of game.world.nutrients) {
      if (!n.active || n.x < minX || n.x > maxX || n.y < minY || n.y > maxY) continue;
      // in air nothing scatters the light: food on land is a seed on the ground, not a glowing mote
      const dry = env.land && env.isLand(n.x, n.y);
      const fade = (n.absorbT >= 0 ? 1 - n.absorbT : Math.min(1, n.life * 2)) * (dry ? 0.4 : 1);
      const tw = 0.75 + 0.25 * Math.sin(n.phase * 3);
      if (n.kind === 'dna') {
        drawGlow(ctx, '#ffd166', n.x, n.y, n.r * 4, 0.6 * fade * tw);
      } else if (n.kind === 'rich') {
        drawGlow(ctx, '#b8ffe0', n.x, n.y, n.r * 3.4, 0.55 * fade * tw);
      } else if (n.kind === 'scrap') {
        drawGlow(ctx, '#ffc2a8', n.x, n.y, n.r * 3, 0.45 * fade * tw);
      } else {
        drawGlow(ctx, dry ? '#f0ffa8' : '#8cffe6', n.x, n.y, n.r * 3, 0.42 * fade * tw);
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    for (const n of game.world.nutrients) {
      if (!n.active || n.x < minX || n.x > maxX || n.y < minY || n.y > maxY) continue;
      const fade = n.absorbT >= 0 ? 1 - n.absorbT : Math.min(1, n.life * 2);
      if (n.kind === 'dna') {
        // tiny double helix
        ctx.strokeStyle = rgba('#ffe7a0', 0.95 * fade);
        ctx.lineWidth = n.r * 0.28;
        const rot = n.phase * 2;
        ctx.beginPath();
        for (let k = 0; k <= 10; k++) {
          const u = k / 10 * 2 - 1;
          const px = n.x + u * n.r * 1.1, py = n.y + Math.sin(u * 3 + rot) * n.r * 0.6;
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.moveTo(n.x - n.r * 1.1, n.y + Math.sin(-3 + rot + Math.PI) * n.r * 0.6);
        for (let k = 0; k <= 10; k++) {
          const u = k / 10 * 2 - 1;
          ctx.lineTo(n.x + u * n.r * 1.1, n.y + Math.sin(u * 3 + rot + Math.PI) * n.r * 0.6);
        }
        ctx.stroke();
      } else if (n.kind === 'rich') {
        // a cluster of sugar molecules
        ctx.fillStyle = rgba('#f0fff8', 0.9 * fade);
        ctx.beginPath();
        for (let q = 0; q < 3; q++) {
          const a = n.phase * 0.7 + q * (TAU / 3);
          const qx = n.x + Math.cos(a) * n.r * 0.45, qy = n.y + Math.sin(a) * n.r * 0.45;
          ctx.moveTo(qx + n.r * 0.32, qy); ctx.arc(qx, qy, n.r * 0.32, 0, TAU);
        }
        ctx.fill();
      } else if (n.kind !== 'scrap' && env.land && env.isLand(n.x, n.y)) {
        // a seed lying on the ground, with its own small shadow
        const sa = n.phase * 0.15 + n.x;
        ctx.fillStyle = rgba('#020c08', 0.3 * fade);
        ctx.beginPath(); ctx.ellipse(n.x + n.r * 0.16, n.y + n.r * 0.2, n.r * 0.78, n.r * 0.5, sa, 0, TAU); ctx.fill();
        ctx.fillStyle = rgba('#f4f0b4', 0.96 * fade);
        ctx.beginPath(); ctx.ellipse(n.x, n.y, n.r * 0.78, n.r * 0.5, sa, 0, TAU); ctx.fill();
        ctx.fillStyle = rgba('#8a9a3a', 0.8 * fade);
        ctx.beginPath(); ctx.ellipse(n.x + n.r * 0.12, n.y + n.r * 0.1, n.r * 0.4, n.r * 0.2, sa, 0, TAU); ctx.fill();
      } else {
        ctx.fillStyle = rgba(n.kind === 'scrap' ? '#ffe2d0' : '#e8fff9', 0.9 * fade);
        ctx.beginPath(); ctx.arc(n.x, n.y, n.r * 0.55, 0, TAU); ctx.fill();
      }
    }

    // organisms
    const vis = this.visible;
    vis.length = 0;
    for (const o of game.world.organisms) {
      if (!o.alive) continue;
      const ext = o.r * 3;
      if (o.x + ext < minX || o.x - ext > maxX || o.y + ext < minY || o.y - ext > maxY) continue;
      vis.push(o);
    }
    vis.sort((a, b) => a.r - b.r);
    const p = game.player;
    // swimmers throw a soft shadow on the sea floor far below, which is what lifts them off it
    if (lit && !micro) {
      const sh = clamp(light * 0.5, 0, 0.42);
      const drop = (x: number, y: number, r: number) => { if (!env.land || !env.isLand(x, y)) drawGlow(ctx, '#00090d', x + r * 1.1, y + r * 1.5, r * 1.75, sh); };
      for (const o of vis) if (o.r * z > 6 && o.dyingT < 0) drop(o.x, o.y, o.r);
      if (p.alive && game.state !== 'title') drop(p.x, p.y, p.r);
    }
    for (const o of vis) {
      const dying = o.dyingT >= 0;
      // eaten cells are drawn into the eater; killed cells burst and decompose in place
      const scale = dying ? 1 - o.dyingT * (o.eater ? 0.85 : 0.3) : 1;
      const alpha = dying ? 1 - o.dyingT * (o.eater ? 0.6 : 0.85) : 1;
      const spd = Math.hypot(o.vx, o.vy) / (o.sp.speed || 1);
      const screenR = o.r * z;
      let dentA = 0, dentK = 0;
      if (!dying && p.alive && game.state !== 'title') {
        const dd = Math.hypot(o.x - p.x, o.y - p.y);
        // membranes respond to the player: hunters reach toward you, prey shrink away
        const reach = (o.r + p.r) * 1.9;
        if (dd < reach && dd > 0.01) {
          const k = 1 - dd / reach;
          dentA = Math.atan2(p.y - o.y, p.x - o.x) - o.angle;
          dentK = (game.isThreat(o) ? -0.16 : 0.12) * k;
        }
      }
      drawOrganism(ctx, o.sp.look, o.x, o.y, o.r * scale, {
        seed: o.seed, t: t + o.phase, speed: clamp(spd, 0, 1.5), alpha,
        angle: o.angle, hurt: o.hurtT > 0 ? o.hurtT * 3 : 0, flash: o.stunT > 0 ? 0.25 : 0,
        detail: screenR > 26 ? 1 : screenR > 12 ? 0.6 : screenR > 5 ? 0.5 : 0.1, windup: o.windupT > 0 ? 1 : 0,
        dentA, dentK, divide: o.divideT > 0 ? o.divideT : 0, lysis: dying ? Math.min(1, o.dyingT * 1.2) : 0,
        alarm: o.mode === 'flee' ? 1 : 0, ground: env.land && env.isLand(o.x, o.y) ? 1 : 0,
        decay: o.sp.carrion ? 1 - o.hp / o.maxHp : 0,
      });
    }

    // toxin clouds
    for (const c of game.world.clouds) {
      const k = Math.min(1, c.t * 3) * (1 - Math.max(0, c.t - c.life + 0.8) / 0.8);
      if (c.kind === 'ink') {
        // billowing pigment that swallows light
        for (let i = 0; i < 9; i++) {
          const a = i * 0.7 + c.t * 0.35;
          const d = c.r * (0.2 + 0.5 * ((i * 0.37) % 1)) * Math.min(1, c.t * 2);
          drawGlow(ctx, '#06031a', c.x + Math.cos(a) * d, c.y + Math.sin(a) * d, c.r * 0.85, 0.75 * k);
        }
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, '#5a3aff', c.x, c.y, c.r * 1.1, 0.08 * k);
        ctx.globalCompositeOperation = 'source-over';
        continue;
      }
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9 + c.t * 0.7;
        drawGlow(ctx, '#b14dff', c.x + Math.cos(a) * c.r * 0.45, c.y + Math.sin(a) * c.r * 0.45, c.r * 0.9, 0.22 * k);
      }
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = rgba('#e0a8ff', 0.35 * k);
      ctx.lineWidth = c.r * 0.02;
      ctx.beginPath(); ctx.arc(c.x, c.y, c.r * Math.min(1, c.t * 3), 0, TAU); ctx.stroke();
    }

    // player
    if (game.state === 'metamorph') {
      if (!this.metaOld) this.metaOld = this.shownLook ?? p.look;
      if (game.metaT < metaSwapFor(game.metaEra)) drawMetamorph(ctx, p, game.metaEra, game.metaT, this.metaOld, t, z);
      else { this.bodyScale = emergeScale(game.metaT, game.metaEra); this.drawPlayer(game, t, dt); this.bodyScale = 1; drawMetamorph(ctx, p, game.metaEra, game.metaT, this.metaOld, t, z); }
    } else {
      this.metaOld = null;
      if (game.scent) this.drawScent(game, t);
      if (game.state !== 'title' && (p.alive || game.state === 'dead' || game.state === 'descent')) this.drawPlayer(game, t, dt);
    }

    // crowns of the tall plants pass over everything that walks
    if (env.land) {
      this.terrain.drawCanopy(ctx, env, era, minX, minY, maxX, maxY, p.x, p.y, p.r);
      if (era === 8 || era === 10) this.terrain.drawFlyover(ctx, cx, cy, this.viewRadiusWorld(), this.time, era);
    }
    // smoke rises from the fires above everything
    if (env.fires.length) this.drawFires(ctx, env, minX, minY, maxX, maxY, true);

    // indicators: hunting threat halo / edible hint (above the canopy, so a hunter is never hidden)
    if (p.alive && game.state !== 'title' && game.state !== 'descent') {
      for (const o of vis) {
        if (o.dyingT >= 0) continue;
        const dd = Math.hypot(o.x - p.x, o.y - p.y);
        if (dd < p.r * 9 + o.r) {
          if (game.isThreat(o)) {
            const hunting = o.targetIsPlayer && o.mode === 'hunt';
            const pulse = 0.5 + 0.5 * Math.sin(this.time * (hunting ? 9 : 4));
            const al = Math.min(1, (hunting ? 0.55 : 0.2) + pulse * 0.25 + o.windupT * 1.2), R = o.r * (1.45 + pulse * 0.06);
            // a halo of three closing brackets, the red deepening as it commits to the chase
            const hg = ctx.createRadialGradient(o.x, o.y, R * 0.72, o.x, o.y, R * 1.22);
            hg.addColorStop(0, 'rgba(255,50,76,0)'); hg.addColorStop(0.55, `rgba(255,50,76,${al * 0.26})`); hg.addColorStop(1, 'rgba(255,50,76,0)');
            ctx.fillStyle = hg;
            ctx.beginPath(); ctx.arc(o.x, o.y, R * 1.22, 0, TAU); ctx.fill();
            ctx.strokeStyle = `rgba(255,92,108,${al})`;
            ctx.lineWidth = clamp(o.r * 0.035, 1.6 / z, 3 / z);
            ctx.lineCap = 'round';
            ctx.beginPath();
            for (let q = 0; q < 3; q++) {
              const a0 = this.time * (hunting ? 1.1 : 0.5) + q * (TAU / 3), half = hunting ? 0.72 : 0.5;
              ctx.moveTo(o.x + Math.cos(a0 - half) * R, o.y + Math.sin(a0 - half) * R); ctx.arc(o.x, o.y, R, a0 - half, a0 + half);
            }
            ctx.stroke();
          } else if (game.canEat(o) === 'ok' && dd < p.r * 6 + o.r) {
            ctx.strokeStyle = 'rgba(170,255,230,0.28)';
            ctx.lineWidth = Math.max(1 / z, o.r * 0.05);
            ctx.beginPath(); ctx.arc(o.x, o.y, o.r * 1.35, 0, TAU); ctx.stroke();
          }
        }
      }
    }

    // digestion
    for (let i = this.food.length - 1; i >= 0; i--) { this.food[i].k += dt / 4.5; if (this.food[i].k >= 1) this.food.splice(i, 1); }

    // specimen reticles for newly catalogued species
    this.drawScans(dt);

    // fx
    this.fx.update(dt);
    this.fx.draw(ctx, z, minX, minY, maxX, maxY);

    // ───────────── overlays (screen space) ─────────────
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // foreground bokeh
    const bs = bokehSprite();
    for (const b of this.bokeh) {
      const px = mod(b.x * w * 1.4 - cx * z * b.d * 0.3, w * 1.4) - w * 0.2;
      const py = mod(b.y * h * 1.4 - cy * z * b.d * 0.3 - this.time * 4, h * 1.4) - h * 0.2;
      ctx.globalAlpha = b.a * (0.4 + light * 0.6) * (env.isLand(cx, cy) ? 0.25 : 1) * (game.player.eraIndex <= 3 ? 0.35 : 1);
      ctx.drawImage(bs, px - b.s, py - b.s, b.s * 2, b.s * 2);
    }
    ctx.globalAlpha = 1;

    // weather over dry land: cloud shadows, warm light, drifting seed
    this.terrain.drawAtmosphere(ctx, w, h, cx, cy, z, this.time, env.winter);
    // the impact winter: the light goes brown and grey, and ash falls
    if (env.winter > 0.01) this.drawWinter(ctx, w, h, cx, cy, z, env.winter);
    // Era VIII, late: something new and bright in the sky, a little larger every night
    if (era === 8 && game.state !== 'metamorph' && game.state !== 'descent' && game.player.growthFrac > 0.55) this.drawBolide(ctx, w, h, (game.player.growthFrac - 0.55) / 0.45, false);
    if (game.state === 'metamorph' && game.metaEra === 9) this.drawImpactSky(ctx, w, h, game.metaT);

    if (lit && this.maxDpr > 1) this.drawBloom(ctx, w, h, micro ? 0.32 : 0.26 * (1 - this.terrain.landK) + 0.08);

    // darkness of the abyss: visibility shrinks around the player
    const dark = game.state === 'title' || game.state === 'descent' ? 0 : clamp(env.darkness(p.x, p.y) - p.stats.vision * 0.6, 0, 0.95);
    if (dark > 0.03) {
      const psx = w / 2 + (p.x - cx) * z, psy = h / 2 + (p.y - cy) * z;
      const vis0 = p.r * z * (2.5 + p.stats.vision * 6 + (p.stats.lure ? 3 : 0));
      const g = ctx.createRadialGradient(psx, psy, vis0, psx, psy, vis0 + Math.max(w, h) * (0.55 - dark * 0.3));
      g.addColorStop(0, 'rgba(0,2,8,0)');
      g.addColorStop(1, `rgba(0,2,8,${dark})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // bioluminescent & revealed organisms shine through the dark
      ctx.globalCompositeOperation = 'lighter';
      for (const o of vis) {
        if (o.dyingT >= 0) continue;
        const glow = (o.sp.look.glowStrength ?? 1) > 1.3 || o.revealT > 0;
        if (!glow && !game.isThreat(o)) continue;
        const ox = w / 2 + (o.x - cx) * z, oy = h / 2 + (o.y - cy) * z;
        const col = game.isThreat(o) ? '#ff4060' : o.sp.look.glow;
        const strength = o.revealT > 0 ? 0.55 : game.isThreat(o) ? 0.18 * dark : 0.45;
        drawGlow(ctx, col, ox, oy, o.r * z * 2.2, strength * dark);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    if (this.vignette) {
      // open sky: the dark of the deep lifts on land
      ctx.globalAlpha = 1 - 0.62 * this.terrain.landK;
      ctx.drawImage(this.vignette, 0, 0, w, h);
      ctx.globalAlpha = 1;
    }

    // danger vignette
    const hurt = clamp(p.hurtT * 2.5, 0, 1);
    this.hurtFlash = damp(this.hurtFlash, hurt, 10, dt);
    const dangerA = Math.max(this.hurtFlash * 0.55, game.danger * 0.28 * (0.75 + 0.25 * Math.sin(this.time * 7)), p.energy <= 0 ? 0.3 + 0.15 * Math.sin(this.time * 6) : 0, p.hp < p.maxHp * 0.25 ? 0.2 + 0.1 * Math.sin(this.time * 5) : 0);
    if (dangerA > 0.01) {
      const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.32, w / 2, h / 2, Math.hypot(w, h) * 0.6);
      g.addColorStop(0, 'rgba(255,30,60,0)');
      g.addColorStop(1, `rgba(255,30,60,${dangerA})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
    if (game.descent) this.drawPassage(ctx, w, h, game.descent.inside, game.descent.k > 0.5 && !game.descent.last, game.descent.i && game.descent.k < 0.5 || game.descent.last ? game.descent.tint : p.look.inner);
    // evolution flash
    if (this.evolveFlash > 0) {
      this.evolveFlash = Math.max(0, this.evolveFlash - dt * 1.2);
      ctx.fillStyle = `rgba(220,255,245,${this.evolveFlash * 0.6})`;
      ctx.fillRect(0, 0, w, h);
    }

    // sensory indicators at the screen edge
    if (p.stats.sense > 0 && p.alive && game.state !== 'title' && game.state !== 'descent') {
      const psx = w / 2 + (p.x - cx) * z, psy = h / 2 + (p.y - cy) * z;
      const pad = 34;
      const drawArrow = (wx: number, wy: number, color: string, strength: number) => {
        const ox = w / 2 + (wx - cx) * z, oy = h / 2 + (wy - cy) * z;
        if (ox > pad && ox < w - pad && oy > pad && oy < h - pad) return;
        const a = Math.atan2(oy - psy, ox - psx);
        // clamp to screen rect
        const dx = Math.cos(a), dy = Math.sin(a);
        const kx = dx > 0 ? (w - pad - psx) / dx : (pad - psx) / dx;
        const ky = dy > 0 ? (h - pad - psy) / dy : (pad - psy) / dy;
        const k = Math.min(Math.abs(kx), Math.abs(ky));
        const ax = psx + dx * k, ay = psy + dy * k;
        ctx.save();
        ctx.translate(ax, ay); ctx.rotate(a);
        ctx.globalCompositeOperation = 'lighter';
        drawGlow(ctx, color, 0, 0, 22, 0.5 * strength);
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = rgba(color, 0.9 * strength);
        ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-6, -7); ctx.lineTo(-2, 0); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill();
        ctx.restore();
      };
      for (const th of game.threats) drawArrow(th.x, th.y, '#ff4f6a', clamp(1 - th.d / (p.r * p.stats.sense), 0.35, 1));
      for (const rv of game.revealed) drawArrow(rv.x, rv.y, '#ffd166', 0.8);
    }
  }

  /**
   * The smell of a fallen giant (Era IX), reaching the player on the wind: pale wisps that drift in from the side it
   * lies on. Drawn around the body, not at the screen's edge, so no button or thumb can cover the way to go.
   */
  private drawScent(game: Game, t: number) {
    const g = game.scent, p = game.player;
    if (!g || !p.alive || game.state !== 'playing' || p.scavengeT > 0) return;
    const d = Math.hypot(g.x - p.x, g.y - p.y) - g.r;
    const k = clamp((d / p.r - 5) / 4, 0, 1); // close by, the eyes take over
    if (k <= 0) return;
    const ctx = this.ctx, a = Math.atan2(g.y - p.y, g.x - p.x), run = this.still.matches ? 0 : t;
    ctx.save();
    ctx.translate(p.x, p.y); ctx.rotate(a);
    ctx.lineCap = 'round';
    const SEG = 26, near = p.r * 1.5, far = p.r * 6.6;
    // three threads of air, gathering toward the nose, with a brighter breath running down each
    for (let i = 0; i < 3; i++) {
      const thread = (q: number) => { const u = q / SEG; return [far + (near - far) * u, ((i - 1) * 0.62 * (1 - u * 0.72) + Math.sin(u * 5.5 - run * 1.1 + i * 2.1) * 0.2 * (1 - u * 0.5)) * p.r] as const; };
      const breath = (run * 0.36 + i * 0.37) % 1.4 - 0.2;
      for (let q = 0; q < SEG; q++) {
        const u = (q + 0.5) / SEG, b = this.still.matches ? 0.6 : Math.exp(-(((u - breath) / 0.17) ** 2));
        const alpha = k * Math.sin(u * Math.PI) ** 0.8 * (0.2 + 0.75 * b);
        const [x0, y0] = thread(q), [x1, y1] = thread(q + 1);
        ctx.strokeStyle = rgba('#f8e6c0', alpha); ctx.lineWidth = p.r * (0.03 + 0.05 * b);
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawPlayer(game: Game, t: number, dt: number) {
    const ctx = this.ctx, p = game.player, z = this.cam.zoom;
    const look = this.displayLook(game, dt);
    this.playerGround = damp(this.playerGround, p.onLand ? 1 : 0, 6, dt);
    const spd = clamp(Math.hypot(p.vx, p.vy) / (p.maxSpeed || 1), 0, 1.6);
    const deadK = p.alive ? 1 : 0;
    // what the body stirs up: dust under the feet, a wake where it swims
    this.stir += dt * spd * (p.onLand ? 5 : 3.2);
    if (this.stir > 1 && p.alive && game.state === 'playing') {
      this.stir = 0;
      const bx = p.x - Math.cos(p.angle) * p.r * 0.9, by = p.y - Math.sin(p.angle) * p.r * 0.9;
      if (p.onLand) this.fx.puff(bx, by, p.r * 0.34, p.eraIndex === 9 ? '#9c948a' : '#cbb68c', 0.2);
      else if (p.eraIndex > 3) this.fx.puff(bx, by, p.r * 0.42, '#d8fffa', 0.12);
    }
    // trailing stinging tentacles
    if (p.stats.tentacles && p.trail.length > 4) {
      ctx.lineCap = 'round';
      for (let i = 0; i < p.stats.tentacles; i++) {
        const off = ((i + 0.5) / p.stats.tentacles - 0.5) * p.r * 1.4;
        ctx.strokeStyle = rgba(look.membrane, 0.5);
        ctx.lineWidth = Math.max(1 / z, p.r * 0.06);
        ctx.beginPath();
        for (let k = 0; k < p.trail.length; k += 2) {
          const tp = p.trail[k];
          const u = k / p.trail.length;
          const a = p.angle + Math.PI / 2;
          const wav = Math.sin(t * 5 + i * 1.3 + k * 0.4) * p.r * 0.25 * u;
          const px = tp.x + Math.cos(a) * (off + wav) - Math.cos(p.angle) * p.r * (0.6 + u * 1.6);
          const py = tp.y + Math.sin(a) * (off + wav) - Math.sin(p.angle) * p.r * (0.6 + u * 1.6);
          if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
    }
    // colony satellites (for a social mammal: its kin, walking with it)
    const kin = !!look.mammal || isLandBody(look);
    if (kin) {
      for (const s of p.satellites) {
        if (!s.alive) continue;
        drawOrganism(ctx, { ...look, social: 0 }, s.x, s.y, p.r * 0.5, { seed: s.a * 10, t: t + s.a, speed: spd, angle: p.angle, detail: 0.6, ground: this.playerGround });
      }
    }
    for (const s of kin ? [] : p.satellites) {
      if (!s.alive) {
        ctx.strokeStyle = rgba(look.membrane, 0.2);
        ctx.lineWidth = 1 / z;
        ctx.beginPath(); ctx.arc(s.x, s.y, p.r * 0.2, 0, TAU); ctx.stroke();
        continue;
      }
      ctx.strokeStyle = rgba(look.membrane, 0.25);
      ctx.lineWidth = Math.max(1 / z, p.r * 0.04);
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(s.x, s.y); ctx.stroke();
      drawOrganism(ctx, { ...look, flagella: 0, spikes: 0, receptors: 0, tentacles: 0, cells: 0, pores: 0, chloro: Math.min(2, look.chloro || 0), mito: 0, vesicles: 0, lure: 0, groove: false, eyespot: false, elong: 0, taper: 0, slipper: 0, lobes: 0 }, s.x, s.y, p.r * 0.36, { seed: s.a * 10, t, speed: 0, angle: s.a, detail: 0.5, ground: this.playerGround });
    }
    // pulse wave
    if (p.pulseT >= 0) {
      const k = p.pulseT / 1.2;
      ctx.strokeStyle = rgba('#fff4c0', 0.6 * (1 - k));
      ctx.lineWidth = p.r * 0.15 * (1 - k) + 1 / z;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 + k * 15), 0, TAU); ctx.stroke();
    }
    // engulf reach
    if (p.strikeT > 0) {
      ctx.strokeStyle = rgba('#ffe0c0', 0.5 * (p.strikeT / 0.55));
      ctx.lineWidth = p.r * 0.08;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 1.5, p.angle - 0.8, p.angle + 0.8); ctx.stroke();
    }
    if (p.engulfT > 0) {
      ctx.strokeStyle = rgba(look.membrane, 0.35 * (p.engulfT / 0.9));
      ctx.lineWidth = p.r * 0.05;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 1.45, 0, TAU); ctx.stroke();
    }
    const transform = p.transformT >= 0 ? Math.sin(Math.min(1, p.transformT / 1.6) * Math.PI) : 0;
    // membrane responds to the nearest neighbour: dents from obstacles, reaches toward food
    let dentA = 0, dentK = 0, best = Infinity;
    for (const o of this.visible) {
      if (o.dyingT >= 0) continue;
      const d = Math.hypot(o.x - p.x, o.y - p.y) - o.r;
      const reach = p.r * 1.25;
      if (d < reach && d < best) {
        best = d;
        dentA = Math.atan2(o.y - p.y, o.x - p.x) - p.angle;
        dentK = (game.canEat(o) === 'ok' ? -0.12 : 0.14) * (1 - Math.max(0, d) / reach);
      }
    }
    for (const r of game.env.rocks) {
      const d = Math.hypot(r.x - p.x, r.y - p.y) - r.r;
      if (d < p.r * 0.8 && d < best) { best = d; dentA = Math.atan2(r.y - p.y, r.x - p.x) - p.angle; dentK = 0.16 * (1 - Math.max(0, d) / (p.r * 0.8)); }
    }
    // dug in: an earthen mound with only the back showing
    const dug = p.burrowT > 0 ? Math.min(1, p.burrowT * 3, (4.5 * p.stats.burrowMult - p.burrowT + 0.01) * 4) : 0;
    if (dug > 0) this.drawMound(ctx, p.x, p.y, p.r, dug, t);
    drawOrganism(ctx, look, p.x, p.y, p.r * (1 + transform * 0.12) * this.bodyScale * (1 - dug * 0.25), {
      dentA, dentK, food: this.food,
      seed: 3.7, t, speed: spd, angle: p.angle, alpha: deadK ? (dug > 0 ? 1 - dug * 0.65 : p.climbK > 0.6 ? 0.8 : p.hiddenT > 0 || (p.stats.stealth > 0 && p.stillT > 0.6) ? 0.55 : 1) : 0.35,
      hurt: p.hurtT > 0 ? p.hurtT * 2.5 : 0, flash: transform * 0.8, engulf: p.engulfT > 0 ? 1 : 0,
      harden: p.hardenT > 0 ? 0.6 + 0.4 * Math.sin(t * 12) : 0, pulse: Math.max(p.eatPulse, p.growPulse), detail: 1, ground: this.playerGround,
    });
    // subtle self-highlight ring so the player is always findable
    ctx.strokeStyle = 'rgba(230,255,250,0.07)';
    ctx.lineWidth = 1.2 / z;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 1.9, 0, TAU); ctx.stroke();
  }

  /**
   * The look actually shown for the player: when evolution changes the body, the old
   * form morphs into the new one (structures grow in, colours shift).
   */
  private displayLook(game: Game, dt: number): Look {
    const p = game.player;
    // a metamorphosis shows the new body directly: the cyst already told the story of the change
    if (game.state === 'metamorph' || (game.state === 'descent' && game.descent!.i > 0)) { this.shownLook = p.look; this.morphT = 1; return p.look; }
    if (this.shownLook !== p.look) {
      const prev = this.shownLook;
      // only morph while living (not on a fresh run or the title screen)
      if (prev && game.state !== 'title' && p.alive && p.transformT >= 0) {
        this.morphFrom = this.morphT < 1 && this.morphFrom ? lerpLook(this.morphFrom, prev, easeInOut(this.morphT)) : prev;
        this.morphT = 0;
      } else {
        this.morphT = 1;
      }
      this.shownLook = p.look;
    }
    if (this.morphT < 1 && this.morphFrom) {
      this.morphT = Math.min(1, this.morphT + dt / 1.8);
      return lerpLook(this.morphFrom, p.look, easeInOut(this.morphT));
    }
    return p.look;
  }
  /** 0..1 progress of the current evolutionary transformation (1 = done) */
  get morphProgress() { return this.morphT; }

  /** Lock a cataloguing reticle onto a newly discovered organism. */
  scan(o: Organism, name: string) {
    if (this.scans.length >= 3) this.scans.shift();
    this.scans.push({ o, t: 0, name, id: o.id });
  }

  private drawScans(dt: number) {
    const ctx = this.ctx, z = this.cam.zoom;
    for (let i = this.scans.length - 1; i >= 0; i--) {
      const s = this.scans[i];
      s.t += dt;
      const o = s.o;
      if (s.t > 2.6 || !o.alive || o.id !== s.id) { this.scans.splice(i, 1); continue; }
      const k = Math.min(1, s.t / 0.45);
      const fade = s.t > 2 ? 1 - (s.t - 2) / 0.6 : 1;
      const R = o.r * (1.4 + (1 - easeInOut(k)) * 1.6);
      const a = 0.85 * fade;
      ctx.strokeStyle = `rgba(255,214,120,${a})`;
      ctx.lineWidth = Math.max(1.2 / z, o.r * 0.04);
      ctx.lineCap = 'round';
      const rot = s.t * 0.6;
      ctx.beginPath();
      for (let q = 0; q < 4; q++) {
        const c = rot + q * (Math.PI / 2) + Math.PI / 4;
        ctx.moveTo(o.x + Math.cos(c - 0.32) * R, o.y + Math.sin(c - 0.32) * R);
        ctx.arc(o.x, o.y, R, c - 0.32, c + 0.32);
      }
      ctx.stroke();
      // fine crosshair ticks
      ctx.lineWidth = Math.max(0.8 / z, o.r * 0.02);
      ctx.beginPath();
      for (let q = 0; q < 4; q++) {
        const c = q * (Math.PI / 2);
        ctx.moveTo(o.x + Math.cos(c) * R * 1.08, o.y + Math.sin(c) * R * 1.08);
        ctx.lineTo(o.x + Math.cos(c) * R * 1.28, o.y + Math.sin(c) * R * 1.28);
      }
      ctx.stroke();
      if (k >= 1) {
        // a scanning sweep across the specimen
        const sw = ((s.t - 0.45) * 1.4) % 1;
        ctx.strokeStyle = `rgba(255,230,160,${0.35 * fade * (1 - sw)})`;
        ctx.beginPath(); ctx.arc(o.x, o.y, R * sw, 0, TAU); ctx.stroke();
        ctx.font = `600 ${11 / z}px Outfit, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = `rgba(255,224,150,${0.9 * fade * Math.min(1, (s.t - 0.45) * 3)})`;
        ctx.fillText(s.name.toUpperCase(), o.x, o.y + R * 1.28 + 14 / z);
      }
    }
  }

  /** The impact has begun: choose the bolide's bearing. */
  impact() { this.impactDir = 0.35 + Math.random() * 0.5; }

  /** Screen-space impact: the bolide crosses the sky, the flash, the shockwave, then the dust closes in. */
  private drawImpactSky(ctx: CanvasRenderingContext2D, w: number, h: number, mt: number) {
    const seg = (a: number, b: number) => clamp((mt - a) / (b - a), 0, 1);
    // the sky reddens as the thing comes down
    ctx.fillStyle = `rgba(255,120,60,${0.18 * seg(0.3, 2.3) * (1 - seg(3, 4.5))})`;
    ctx.fillRect(0, 0, w, h);
    if (mt < 2.45) this.drawBolide(ctx, w, h, mt / 2.45, true);
    const flash = seg(2.3, 2.42) * (1 - seg(2.5, 3.6));
    if (flash > 0) { ctx.fillStyle = `rgba(255,250,235,${flash})`; ctx.fillRect(0, 0, w, h); }
    if (mt > 2.4) {
      // the shockwave rolls across from the horizon, with fire in it
      const k = seg(2.4, 4.4);
      const ox = w * (0.5 + Math.cos(this.impactDir) * 0.9), oy = h * (0.5 - Math.sin(this.impactDir) * 0.9);
      const R = Math.hypot(w, h) * (0.15 + k * 1.4);
      ctx.strokeStyle = `rgba(255,214,160,${0.7 * (1 - k)})`;
      ctx.lineWidth = 30 * (1 - k) + 4;
      ctx.beginPath(); ctx.arc(ox, oy, R, 0, TAU); ctx.stroke();
      const g = ctx.createRadialGradient(ox, oy, R * 0.6, ox, oy, R);
      g.addColorStop(0, 'rgba(90,50,30,0)');
      g.addColorStop(1, `rgba(120,70,40,${0.35 * (1 - k)})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      // ejecta coming back down: streaks of fire across the whole sky
      const n = 26, rk = seg(2.6, 5.6);
      ctx.lineCap = 'round';
      for (let i = 0; i < n; i++) {
        const ph = (i * 0.618 + rk * 1.7) % 1;
        const a = 2.1 + Math.sin(i * 3.1) * 0.15;
        const x = ((i * 0.379) % 1) * w * 1.3 - w * 0.15 + Math.cos(a) * ph * h * 0.8, y = -h * 0.1 + ph * h * 1.2;
        const len = 30 + (i % 4) * 18;
        ctx.strokeStyle = `rgba(255,${150 + (i % 3) * 30},90,${0.75 * Math.sin(ph * Math.PI) * rk * (1 - seg(5.4, 6.4))})`;
        ctx.lineWidth = 1.5 + (i % 3);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(a) * len, y - Math.sin(a) * len); ctx.stroke();
      }
      // the dust wall closing over the sun
      const dust = seg(2.8, 4.2);
      ctx.fillStyle = `rgba(60,48,40,${0.55 * dust * (1 - seg(4.6, 6.4) * 0.5)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  /** The bolide: a point of light with a tail. `k` 0..1 is how close it is; `falling` sends it across the sky. */
  private drawBolide(ctx: CanvasRenderingContext2D, w: number, h: number, k: number, falling: boolean) {
    const a = this.impactDir;
    let x: number, y: number, size: number, tail: number;
    if (falling) {
      const e = k * k;
      x = w * (0.15 + 0.95 * e); y = h * (0.05 + 0.32 * e) - Math.sin(a) * 30;
      size = 4 + 30 * e; tail = 60 + 520 * e;
    } else {
      // a new star, low in the upper sky, slowly growing a tail
      x = w * 0.78; y = h * 0.1; size = 1.5 + 3.5 * k; tail = 6 + 40 * k;
    }
    ctx.globalCompositeOperation = 'lighter';
    const ang = Math.atan2(h * 0.32, w * 0.95) + Math.PI;
    const g = ctx.createLinearGradient(x, y, x + Math.cos(ang) * tail, y + Math.sin(ang) * tail);
    g.addColorStop(0, `rgba(255,236,200,${falling ? 0.95 : 0.6})`);
    g.addColorStop(1, 'rgba(255,140,80,0)');
    ctx.strokeStyle = g;
    ctx.lineWidth = size * 0.9;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(ang) * tail, y + Math.sin(ang) * tail); ctx.stroke();
    drawGlow(ctx, '#fff2d8', x, y, size * 4, falling ? 0.9 : 0.5 + 0.2 * Math.sin(this.time * 3));
    ctx.globalCompositeOperation = 'source-over';
  }

  /** The impact winter over the whole view: a brown-grey grade and ash falling through it. */
  private drawWinter(ctx: CanvasRenderingContext2D, w: number, h: number, cx: number, cy: number, z: number, winter: number) {
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = mixHex('#ffffff', '#d2c2b4', Math.min(1, winter));
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    // a low, hazy sky: thicker toward the top of the view
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, `rgba(150,92,62,${0.3 * winter})`);
    g.addColorStop(1, `rgba(96,84,80,${0.1 * winter})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // ash
    ctx.fillStyle = '#d8d0c8';
    for (const s of this.ash) {
      const px = mod(s.x * w * 1.3 - cx * z * s.d * 0.4 + this.time * 14 * s.d + Math.sin(this.time * 0.6 + s.y * 9) * 10, w * 1.3) - w * 0.15;
      const py = mod(s.y * h * 1.3 - cy * z * s.d * 0.4 + this.time * 20 * s.d, h * 1.3) - h * 0.15;
      ctx.globalAlpha = s.a * winter;
      ctx.beginPath(); ctx.arc(px, py, s.s * s.d * 0.8, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  /** Wildfires: scorched ground and a ragged front of flame; with `smoke`, the plume and embers above. */
  private drawFires(ctx: CanvasRenderingContext2D, env: Game['env'], minX: number, minY: number, maxX: number, maxY: number, smoke: boolean) {
    const t = env.time;
    for (const f of env.fires) {
      const R = f.r * 1.8;
      if (f.x + R < minX || f.x - R > maxX || f.y + R < minY || f.y - R > maxY) continue;
      const k = fireStrength(f);
      if (smoke) {
        // smoke leans away downwind; embers spark up off the front
        const wx = f.vx, wy = f.vy, wl = Math.hypot(wx, wy) || 1;
        for (let i = 0; i < 7; i++) {
          const u = ((t * 0.12 + i / 7) % 1);
          const sx = f.x + (wx / wl) * f.r * (0.3 + u * 1.6) + Math.sin(i * 2 + t * 0.3) * f.r * 0.2, sy = f.y + (wy / wl) * f.r * (0.3 + u * 1.6) - u * f.r * 0.3;
          drawGlow(ctx, '#3a3430', sx, sy, f.r * (0.45 + u * 0.7), 0.35 * k * Math.sin(u * Math.PI));
        }
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = '#ffb060';
        for (let i = 0; i < 14; i++) {
          const u = (t * 0.5 + i * 0.137) % 1, a = f.seed + i * 2.4;
          const ex = f.x + Math.cos(a) * f.r * 0.7 + (f.vx / (Math.hypot(f.vx, f.vy) || 1)) * u * f.r * 0.8, ey = f.y + Math.sin(a) * f.r * 0.7 - u * f.r * 0.4;
          ctx.globalAlpha = k * (1 - u) * 0.8;
          ctx.beginPath(); ctx.arc(ex, ey, f.r * 0.015, 0, TAU); ctx.fill();
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        continue;
      }
      // the burned ground it leaves behind (soft-edged), and the glow under the flames
      const sg = ctx.createRadialGradient(f.x - f.vx * 2, f.y - f.vy * 2, f.r * 0.2, f.x - f.vx * 2, f.y - f.vy * 2, f.r * 1.15);
      const sa = 0.5 * Math.min(1, f.age / 4);
      sg.addColorStop(0, `rgba(18,12,9,${sa})`); sg.addColorStop(0.7, `rgba(24,16,11,${sa * 0.8})`); sg.addColorStop(1, 'rgba(24,16,11,0)');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(f.x - f.vx * 2, f.y - f.vy * 2, f.r * 1.15, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';
      drawGlow(ctx, '#ff5a1a', f.x, f.y, f.r * 1.5, 0.42 * k);
      // the front: a ragged ring of overlapping fire, brightest on the downwind side, every patch flickering on its own
      const wa = Math.atan2(f.vy, f.vx);
      const n = 40;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU + f.seed;
        const rr = f.r * (0.74 + 0.16 * Math.sin(a * 3 + f.seed) + 0.05 * Math.sin(t * 6 + i * 1.7));
        const fx = f.x + Math.cos(a) * rr, fy = f.y + Math.sin(a) * rr;
        const lead = 0.55 + 0.45 * Math.max(0, Math.cos(a - wa));
        const fl = f.r * (0.2 + 0.09 * Math.sin(t * 8 + i * 2.3) + 0.05 * Math.sin(t * 13 + i)) * k * lead;
        drawGlow(ctx, i % 3 ? '#ff7a28' : '#ff4a14', fx, fy, fl * 1.7, 0.55 * k);
        drawGlow(ctx, '#ffc060', fx + Math.cos(wa) * fl * 0.3, fy + Math.sin(wa) * fl * 0.3, fl * 0.8, 0.65 * k);
        if (i % 2 === 0) drawGlow(ctx, '#fff4c8', fx, fy, fl * 0.35, 0.7 * k);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
  }

  /** A burrow: fresh earth heaped around the hole. */
  private drawMound(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, k: number, t: number) {
    const g = ctx.createRadialGradient(x - r * 0.2, y - r * 0.25, r * 0.2, x, y, r * 1.35);
    g.addColorStop(0, `rgba(150,118,80,${0.95 * k})`);
    g.addColorStop(0.7, `rgba(96,72,46,${0.95 * k})`);
    g.addColorStop(1, 'rgba(60,44,28,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r * 1.35, 0, TAU); ctx.fill();
    ctx.fillStyle = `rgba(70,52,34,${0.9 * k})`;
    for (let i = 0; i < 12; i++) { const a = i * 2.39996 + 0.3, d = r * (0.9 + (i % 3) * 0.15); ctx.beginPath(); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.08 + (i % 4) * 0.025) * (1 + 0.05 * Math.sin(t * 3 + i)), 0, TAU); ctx.fill(); }
  }

  /** Food vacuoles: digest over a few seconds. */
  addFood(color: string, sizeRatio: number) {
    this.food.push({ a: rand(0, TAU), d: rand(0.25, 0.45), s: clamp(sizeRatio * 0.45, 0.1, 0.28), color, k: 0 });
    if (this.food.length > 5) this.food.shift();
  }

  /** A mineral grain seen under the microscope: faceted, translucent, refracting light. */
  private drawMineral(x: number, y: number, r: number, seed: number, zone: ZoneId) {
    const ctx = this.ctx;
    const hot = zone === 'vents', dark = zone === 'abyss';
    const n = 7 + Math.floor((seed * 7) % 4);
    const px: number[] = [], py: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + seed;
      const rr = r * (0.9 + 0.1 * Math.sin(i * 2.3 + seed * 3));
      px.push(x + Math.cos(a) * rr); py.push(y + Math.sin(a) * rr);
    }
    const poly = (k: number) => {
      ctx.beginPath();
      for (let i = 0; i < n; i++) { const qx = x + (px[i] - x) * k, qy = y + (py[i] - y) * k; if (i === 0) ctx.moveTo(qx, qy); else ctx.lineTo(qx, qy); }
      ctx.closePath();
    };
    const base = hot ? [255, 190, 120] : dark ? [120, 150, 220] : [170, 235, 230];
    const c = (a: number, m = 1) => `rgba(${Math.round(base[0] * m)},${Math.round(base[1] * m)},${Math.round(base[2] * m)},${a})`;
    // phase halo
    poly(1.06); ctx.strokeStyle = c(0.07); ctx.lineWidth = r * 0.12; ctx.stroke();
    const g = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
    g.addColorStop(0, c(0.34));
    g.addColorStop(0.5, c(0.12, 0.6));
    g.addColorStop(1, c(0.26, 0.35));
    poly(1); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = c(0.55); ctx.lineWidth = r * 0.025; ctx.stroke();
    // facets: refracted planes radiating from an off-centre apex
    const ax = x - r * 0.18 + Math.cos(seed) * r * 0.1, ay = y - r * 0.2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const lit = 0.5 + 0.5 * Math.cos(Math.atan2((py[i] + py[j]) / 2 - y, (px[i] + px[j]) / 2 - x) + 2.3);
      ctx.fillStyle = c(0.04 + lit * 0.12, 1.1);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(px[i], py[i]); ctx.lineTo(px[j], py[j]); ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = c(0.22, 1.1); ctx.lineWidth = r * 0.012;
    ctx.beginPath(); for (let i = 0; i < n; i++) { ctx.moveTo(ax, ay); ctx.lineTo(px[i], py[i]); } ctx.stroke();
    // inclusions and a glint
    ctx.fillStyle = c(0.35, 0.5);
    ctx.beginPath();
    for (let i = 0; i < 4; i++) { const a = seed * 2 + i * 1.7, d = r * (0.25 + (i * 0.17) % 0.45), qr = r * 0.03; ctx.moveTo(x + Math.cos(a) * d + qr, y + Math.sin(a) * d); ctx.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, qr, 0, TAU); }
    ctx.fill();
    ctx.globalCompositeOperation = 'lighter';
    drawGlow(ctx, hot ? '#ffd0a0' : '#e0fffb', ax, ay, r * 0.35, 0.25);
    ctx.globalCompositeOperation = 'source-over';
    // a fringe of microbial film colonising the grain
    if (!hot) {
      ctx.fillStyle = 'rgba(140,255,200,0.22)';
      ctx.beginPath();
      for (let i = 0; i < n; i += 2) { const qx = px[i] + (x - px[i]) * 0.04, qy = py[i] + (y - py[i]) * 0.04, qr = r * 0.035; ctx.moveTo(qx + qr, qy); ctx.arc(qx, qy, qr, 0, TAU); }
      ctx.fill();
    }
  }

  /** Is every part of the view over dry land (no sea, no lake)? */
  private allLand(env: Game['env'], cx: number, cy: number, hw: number, hh: number): boolean {
    if (!env.land || this.terrain.landK < 0.98) return false;
    for (const [dx, dy] of [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]]) if (!env.isLand(cx + dx * hw, cy + dy * hh)) return false;
    if (env.lake) {
      const [lx, ly, lr] = env.lakeBasin;
      if (Math.abs(lx - cx) < hw + lr * 1.3 && Math.abs(ly - cy) < hh + lr * 1.3) return false;
    }
    return true;
  }

  /**
   * Bloom: the frame shrunk to a sixth and a twenty-fourth, squared so only the bright parts survive, and added back.
   * Three small copies a frame, no filters (iPhone Safari has none on canvas).
   */
  private drawBloom(ctx: CanvasRenderingContext2D, w: number, h: number, k: number) {
    const [a, b] = this.bloom;
    const aw = Math.max(1, Math.round(w / 6)), ah = Math.max(1, Math.round(h / 6)), bw = Math.max(1, Math.round(w / 24)), bh = Math.max(1, Math.round(h / 24));
    if (a.width !== aw || a.height !== ah) { a.width = aw; a.height = ah; b.width = bw; b.height = bh; }
    const ga = a.getContext('2d')!, gb = b.getContext('2d')!;
    ga.globalCompositeOperation = 'copy'; ga.drawImage(this.canvas, 0, 0, aw, ah);
    ga.globalCompositeOperation = 'multiply'; ga.drawImage(a, 0, 0);
    gb.globalCompositeOperation = 'copy'; gb.drawImage(a, 0, 0, bw, bh);
    ctx.globalCompositeOperation = 'lighter';
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = k * 0.55; ctx.drawImage(a, 0, 0, w, h);
    ctx.globalAlpha = k; ctx.drawImage(b, 0, 0, w, h);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingQuality = 'low';
    ctx.globalCompositeOperation = 'source-over';
  }

  private drawCaustics(ctx: CanvasRenderingContext2D, w: number, h: number, ox: number, oy: number, alpha: number) {
    const img = this.caustics!;
    const N = 256, S = Math.max(260, Math.min(w, h) * 0.8);
    const fpos = (this.time * 4) % 12;
    const f0 = Math.floor(fpos), f1 = (f0 + 1) % 12, k = fpos - f0;
    const x0 = -mod(ox, S), y0 = -mod(oy, S);
    ctx.globalCompositeOperation = 'lighter';
    for (const [f, a] of [[f0, 1 - k], [f1, k]] as const) {
      ctx.globalAlpha = alpha * a;
      const sx = (f % 4) * N, sy = Math.floor(f / 4) * N;
      for (let y = y0; y < h; y += S) for (let x = x0; x < w; x += S) ctx.drawImage(img, sx, sy, N, N, x, y, S + 0.5, S + 0.5);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  private tile(img: HTMLCanvasElement, ox: number, oy: number, alpha: number, scale: number) {
    const ctx = this.ctx, w = this.w, h = this.h;
    const s = img.width * scale;
    const x0 = -mod(ox, s), y0 = -mod(oy, s);
    ctx.globalAlpha = alpha;
    for (let x = x0; x < w; x += s) for (let y = y0; y < h; y += s) ctx.drawImage(img, x, y, s, s);
    ctx.globalAlpha = 1;
  }
}

function isLandBody(l: Look) { return l.body === 'swimmer' && !!l.vertebrate && (l.legs || 0) >= 1; }

function easeInOut(k: number) { return k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; }

function mod(a: number, b: number) { return ((a % b) + b) % b; }

function blend(w: Record<ZoneId, number>, f: (k: ZoneId) => string): string {
  let r = 0, g = 0, b = 0;
  for (const k of Object.keys(w) as ZoneId[]) {
    const n = parseInt(f(k).slice(1), 16);
    r += ((n >> 16) & 255) * w[k]; g += ((n >> 8) & 255) * w[k]; b += (n & 255) * w[k];
  }
  return '#' + ((1 << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)).toString(16).slice(1);
}
