import { Game, type InputState } from '../src/game/game';
import { isEligible, TRAIT_BY_ID, type AbilityId } from '../src/game/traits';
import { formFor } from '../src/game/eras';
import type { Organism } from '../src/sim/entities';

export type Strategy = 'predator' | 'defender' | 'opportunist' | 'phototroph' | 'random';

export const PREF: Record<Strategy, string[]> = {
  predator: ['flagellum', 'pseudopods', 'sensory', 'toxin', 'mitochondria', 'tentacles', 'lure', 'colony', 'claws', 'eyes', 'fins', 'jaws', 'muscle', 'electro', 'tailpower', 'tongue', 'ears', 'serrated', 'stride', 'warmblood', 'sickle', 'roar', 'hollow', 'feathers', 'scavenger', 'nighteyes', 'coldblood', 'burrowing', 'dwarfism', 'carnassials', 'whiskers', 'endothermy', 'social', 'endurance'],
  defender: ['membrane', 'cilia', 'spines', 'vacuole', 'colony', 'mitochondria', 'toxin', 'carapace', 'ink', 'lateral', 'scales', 'camo', 'shoal', 'skin', 'egg', 'lungs', 'horns', 'frill', 'nesting', 'osteoderms', 'club', 'roar', 'burrowing', 'torpor', 'coldblood', 'scavenger', 'dwarfism', 'quills', 'social', 'molars', 'hooves'],
  opportunist: ['cilia', 'pseudopods', 'gullet', 'mitochondria', 'sensory', 'colony', 'fins', 'filter', 'lateral', 'lobes', 'bladder', 'shoal', 'limbs', 'lungs', 'tongue', 'stride', 'scent', 'warmblood', 'hollow', 'feathers', 'gizzard', 'longneck', 'fur', 'omnivore', 'dwarfism', 'burrowing', 'scavenger', 'torpor', 'cognition', 'climbing', 'social', 'whiskers', 'endothermy'],
  phototroph: ['photosynthesis', 'membrane', 'cilia', 'vacuole', 'symbiosis', 'colony', 'lure', 'fronds', 'filter', 'ink', 'bladder', 'camo', 'scales', 'bask', 'lungs', 'limbs', 'sail', 'nesting', 'frill', 'dplates', 'longneck', 'gizzard', 'roar', 'beak', 'fur', 'dwarfism', 'torpor', 'omnivore', 'burrowing', 'molars', 'hooves', 'endurance', 'social'],
  random: [],
};

export interface BotResult {
  time: number; cause: string; era: number; mutations: string[]; firstMutation: number; era2: number; era3: number; era4: number; era5: number; era6: number;
  eaten: number; dna: number; form: string; nanSeen: boolean; frontier: boolean; era9: number; era10: number; growth: number;
}

/** Simple autopilot used for balance & regression testing. */
/** `hook` is called after every simulation step (used by the playthrough metrics in tests/playthrough.ts); returning true ends the life there. */
export function runBot(strategy: Strategy, maxSeconds: number, seed = 1, startEra = 1, hook?: (g: Game, dt: number) => boolean | void): BotResult {
  let s = seed;
  Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  const g = new Game();
  g.viewR = 260;
  g.newRun();
  // late-era balance runs: leap straight to an era with the mutations a lineage would have by then
  if (startEra > 1 && strategy !== 'random') {
    for (let e = 2; e <= startEra; e++) {
      const p = g.player;
      for (const id of PREF[strategy]) { if (p.mutationCount >= p.era.mutationsToLeap) break; const t = TRAIT_BY_ID[id]; if (t && isEligible(t, p.traits, p.eraIndex)) p.addTrait(id); }
      g.state = 'leap'; g.pendingLeapForm = formFor(e, strategy); g.leapOptions = [g.pendingLeapForm]; g.confirmLeap();
    }
  }
  const input: InputState = { mx: 0, my: 0, burst: false, abilities: {} };
  const dt = 1 / 30;
  let firstMutation = -1, era2 = -1, era3 = -1, era4 = -1, era5 = -1, era6 = -1, era9 = -1, era10 = -1, nanSeen = false;
  const tmp: Organism[] = [];
  for (let step = 0; step < maxSeconds / dt; step++) {
    const p = g.player;
    g.viewR = p.r * 26;
    if (g.state === 'evolve') {
      const order = PREF[strategy];
      let idx = -1;
      for (const id of order) { const i = g.offers.findIndex((o) => o.trait.id === id && o.cost <= p.dna); if (i >= 0) { idx = i; break; } }
      if (idx < 0) idx = g.offers.findIndex((o) => o.cost <= p.dna);
      if (idx >= 0) g.chooseMutation(idx); else g.closeEvolve(true);
      if (firstMutation < 0) firstMutation = g.run.time;
      continue;
    }
    if (g.state === 'leap') { g.confirmLeap(); if (p.eraIndex === 2) era2 = g.run.time; if (p.eraIndex === 3) era3 = g.run.time; if (p.eraIndex === 4) era4 = g.run.time; if (p.eraIndex === 5) era5 = g.run.time; if (p.eraIndex === 6) era6 = g.run.time; if (p.eraIndex === 9) era9 = g.run.time; if (p.eraIndex === 10) era10 = g.run.time; continue; }
    if (g.state === 'summit') { g.stay(); continue; }
    if (g.state === 'dead') break;
    // steering
    const near = g.world.queryOrganisms(p.x, p.y, p.r * 12, tmp);
    let fx = 0, fy = 0, threatClose = false;
    let best: { x: number; y: number } | null = null, bd = Infinity;
    for (const o of near) {
      if (o.dyingT >= 0) continue;
      const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (g.isThreat(o)) {
        const w = 1 / Math.max(1, d - o.r - p.r);
        fx -= dx / d * w * 60; fy -= dy / d * w * 60;
        if (d - o.r - p.r < p.r * 2) threatClose = true;
      } else if (o.sp.carrion) {
        // a carcass is the best meal in the winter
        const score = d / 4000;
        if (score < bd) { bd = score; best = o; }
      } else if (g.canEat(o) === 'ok' || (p.stats.engulfRatio > 0 && g.canEat(o, true) === 'ok')) {
        const score = d / (o.sp.energy + o.sp.dna * 3);
        if (score < bd) { bd = score; best = o; }
      }
    }
    // …and one out of sight can be smelled
    if (g.scent) { const score = Math.hypot(g.scent.x - p.x, g.scent.y - p.y) / 4000; if (score < bd) { bd = score; best = g.scent; } }
    if (!best) {
      let nd = Infinity;
      for (const n of g.world.nutrients) {
        if (!n.active || n.absorbT >= 0) continue;
        const d = Math.hypot(n.x - p.x, n.y - p.y);
        if (d < nd) { nd = d; best = n; }
      }
    }
    // wildfires: keep well clear of the front
    for (const f of g.env.fires) {
      const dx = f.x - p.x, dy = f.y - p.y, d = Math.hypot(dx, dy) || 1;
      if (d < f.r * 2.2) { fx -= dx / d * 3; fy -= dy / d * 3; if (d < f.r * 1.2) threatClose = true; }
    }
    let mx = fx, my = fy;
    if (best) { const dx = best.x - p.x, dy = best.y - p.y, d = Math.hypot(dx, dy) || 1; mx += dx / d; my += dy / d; }
    // phototrophs drift toward light
    if (p.stats.photo > 0 && p.y > 1600) my -= 0.4;
    if (p.onLand && p.breath < 0.5) my += 3;
    const l = Math.hypot(mx, my) || 1;
    input.mx = mx / l; input.my = my / l;
    input.burst = threatClose && p.energy > 30;
    const ab: Partial<Record<AbilityId, boolean>> = {};
    if (threatClose) { ab.harden = true; ab.toxin = true; ab.ink = true; ab.roar = true; ab.burrow = true; }
    ab.tongue = Math.random() < 0.05;
    if (best && 'sp' in best && Math.hypot(best.x - p.x, best.y - p.y) < p.r * 4) ab.strike = Math.random() < 0.1;
    if (best && 'sp' in best) ab.engulf = Math.random() < 0.05;
    if (Math.random() < 0.01) ab.pulse = true;
    input.abilities = ab;
    g.update(dt, input);
    if (hook?.(g, dt)) break;
    g.events.length = 0; // the game's own loop consumes these every frame (main.ts)
    if (!Number.isFinite(p.x) || !Number.isFinite(p.energy) || !Number.isFinite(p.r)) { nanSeen = true; break; }
  }
  const p = g.player;
  return {
    time: Math.round(g.run.time), cause: g.state === 'dead' ? g.run.cause : 'alive', era: p.eraIndex,
    mutations: Object.entries(p.traits).map(([k, v]) => `${k}${v > 1 ? v : ''}`), firstMutation: Math.round(firstMutation), era2: Math.round(era2), era3: Math.round(era3), era4: Math.round(era4), era5: Math.round(era5), era6: Math.round(era6),
    eaten: g.run.eaten, dna: g.run.dna, form: p.form.name, nanSeen, frontier: g.run.milestones.includes('frontier'), era9: Math.round(era9), era10: Math.round(era10), growth: Math.round(p.growthFrac * 100),
  };
}
