import { Game } from '../src/game/game';
import { runBot, type Strategy } from './bot';

/**
 * Instrumented autopilot playthroughs: what one life does, era by era. Used to judge pacing, the energy and DNA
 * economy, survivability and dead ends; the autopilot is a probe, not the player the game is tuned for.
 */
export interface EraMetrics {
  era: number; form: string;
  enter: number; leave: number;
  dna: Record<string, number>;
  hpLost: Record<string, number>;
  lowEnergy: number; starving: number; onLand: number; burrowed: number;
  growthStart: number; grownWaiting: number; noOffers: number;
  mutations: string[]; eaten: number; revives: number; minHpFrac: number;
}
export interface Playthrough { strategy: Strategy; seed: number; startEra: number; time: number; cause: string; finalEra: number; eras: EraMetrics[] }

type Patched = { __pt?: boolean };
let src = 'other';
export function patchDnaSources() {
  const P = Game.prototype as unknown as Record<string, (...a: unknown[]) => unknown> & Patched;
  if (P.__pt) return;
  P.__pt = true;
  for (const m of ['absorb', 'consume', 'milestone', 'observe', 'scavenge']) {
    const orig = P[m];
    P[m] = function (this: Game, ...a: unknown[]) { const prev = src; src = m === 'absorb' ? 'nutrient' : m; try { return orig.apply(this, a); } finally { src = prev; } };
  }
  const gain = P.gainDna;
  P.gainDna = function (this: Game, n: unknown) {
    const before = this.player.dna;
    gain.call(this, n);
    (this as unknown as { __onDna?: (s: string, d: number) => void }).__onDna?.(src, this.player.dna - before);
    return undefined;
  };
}

export function playthrough(strategy: Strategy, seconds: number, seed: number, startEra = 1): Playthrough {
  patchDnaSources();
  const eras: EraMetrics[] = [];
  let cur: EraMetrics | null = null;
  let lastHp = -1, lastEaten = 0, lastEggs = 0;
  const open = (g: Game) => {
    const p = g.player;
    if (cur) cur.leave = g.run.time;
    cur = { era: p.eraIndex, form: p.form.name, enter: g.run.time, leave: -1, dna: {}, hpLost: {}, lowEnergy: 0, starving: 0, onLand: 0, burrowed: 0, growthStart: p.growthFrac, grownWaiting: 0, noOffers: 0, mutations: [], eaten: 0, revives: 0, minHpFrac: 1 };
    eras.push(cur);
  };
  const res = runBot(strategy, seconds, seed, startEra, (g, dt) => {
    const p = g.player;
    const gg = g as unknown as { __onDna?: (s: string, d: number) => void; __traits?: number };
    if (!gg.__onDna) gg.__onDna = (s, d) => { if (cur) cur.dna[s] = (cur.dna[s] || 0) + d; };
    if (!cur || cur.era !== p.eraIndex) { open(g); lastHp = p.hp; }
    const c = cur!;
    if (p.energy < p.maxEnergy * 0.2) c.lowEnergy += dt;
    if (p.energy <= 0) c.starving += dt;
    if (p.onLand) c.onLand += dt;
    if (p.burrowT > 0) c.burrowed += dt;
    if (p.growthFrac >= 1 && p.mutationCount < p.era.mutationsToLeap) c.grownWaiting += dt;
    if (g.offers.length === 0) c.noOffers += dt;
    if (p.hp < lastHp) { const cause = g.run.lastDamage.cause || 'other'; c.hpLost[cause] = (c.hpLost[cause] || 0) + (lastHp - p.hp); }
    lastHp = p.hp;
    c.minHpFrac = Math.min(c.minHpFrac, p.hp / p.maxHp);
    c.eaten += g.run.eaten - lastEaten; lastEaten = g.run.eaten;
    if (p.eggsUsed > lastEggs) { c.revives += p.eggsUsed - lastEggs; lastEggs = p.eggsUsed; }
    const n = p.mutationCount;
    if (gg.__traits !== undefined && n > gg.__traits) {
      const hist = p.history[p.history.length - 1];
      c.mutations.push(...hist.traits.slice(-(n - gg.__traits)));
    }
    gg.__traits = n;
  });
  if (cur) (cur as EraMetrics).leave = res.time;
  return { strategy, seed, startEra, time: res.time, cause: res.cause, finalEra: res.era, eras };
}
