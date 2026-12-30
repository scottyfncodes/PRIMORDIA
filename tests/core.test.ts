import { describe, expect, it } from 'vitest';
import { SpatialGrid } from '../src/engine/spatial';
import { canStillGrow, deriveStats, forkQuestion, generateOffers, isEligible, wayPast, TRAITS, TRAIT_BY_ID, dominantArchetype } from '../src/game/traits';
import { buildPlayerLook } from '../src/game/player';
import { ERAS, formFor, FORMS, MAX_PLAYABLE_ERA } from '../src/game/eras';
import { Progress, type KV } from '../src/game/progress';
import { Game } from '../src/game/game';
import { buried, layDown, livesAgo, type Fossil } from '../src/game/fossils';
import { fmtAgo, stopsOf } from '../src/game/descent';
import { restoreInto } from '../src/game/save';
import { SPECIES, SPECIES_BY_ID } from '../src/sim/species';
import { cladeOf } from '../src/game/codex';
import { shadeVolume } from '../src/render/tetrapod';

describe('spatial grid', () => {
  it('finds items within radius only', () => {
    const g = new SpatialGrid<{ x: number; y: number; r: number }>(1000, 1000, 100);
    const a = { x: 100, y: 100, r: 5 }, b = { x: 160, y: 100, r: 5 }, c = { x: 600, y: 600, r: 5 };
    [a, b, c].forEach((i) => g.insert(i));
    const out: typeof a[] = [];
    expect(g.query(100, 100, 60, out)).toEqual(expect.arrayContaining([a, b]));
    expect(out).not.toContain(c);
  });
});

describe('traits', () => {
  it('every trait changes mechanics AND visuals at every level', () => {
    const base = deriveStats({});
    const baseLook = JSON.stringify(buildPlayerLook({}, 1, formFor(1, 'opportunist')));
    for (const t of TRAITS) {
      for (let lv = 1; lv <= t.levels.length; lv++) {
        const traits: Record<string, number> = { [t.id]: lv };
        for (const r of t.requires || []) traits[r] = 1;
        const s = deriveStats(traits);
        const reqOnly = deriveStats(Object.fromEntries((t.requires || []).map((r) => [r, 1])));
        expect(JSON.stringify(s), `${t.id} L${lv} stats`).not.toEqual(JSON.stringify(lv === 1 ? reqOnly : deriveStats({ ...traits, [t.id]: lv - 1 })));
        if (t.id !== 'colony') {
          const look = JSON.stringify(buildPlayerLook(traits, 1, formFor(1, 'opportunist')));
          expect(look, `${t.id} look`).not.toEqual(baseLook);
        } else {
          expect(s.satellites).toBe(2 * lv); // colony is rendered as satellites
        }
      }
      void base;
    }
  });
  it('every trait has costs, pros and cons for each level', () => {
    for (const t of TRAITS) for (const l of t.levels) { expect(l.cost).toBeGreaterThan(0); expect(l.pros.length).toBeGreaterThan(0); expect(l.cons.length).toBeGreaterThan(0); }
  });
  it('respects era gating and prerequisites', () => {
    expect(isEligible(TRAIT_BY_ID.toxin, {}, 1)).toBe(false);
    expect(isEligible(TRAIT_BY_ID.toxin, {}, 2)).toBe(true);
    expect(isEligible(TRAIT_BY_ID.gullet, {}, 2)).toBe(false);
    expect(isEligible(TRAIT_BY_ID.gullet, { cilia: 1 }, 2)).toBe(true);
    expect(isEligible(TRAIT_BY_ID.flagellum, { flagellum: 2 }, 3)).toBe(false);
    expect(isEligible(TRAIT_BY_ID.claws, {}, 3)).toBe(false);
    expect(isEligible(TRAIT_BY_ID.claws, {}, 4)).toBe(true);
    expect(isEligible(TRAIT_BY_ID.fronds, {}, 4)).toBe(false);
    expect(isEligible(TRAIT_BY_ID.fronds, { photosynthesis: 1 }, 4)).toBe(true);
  });
  it('the first cell is asked three questions, both answers equally affordable, and each answer is final', () => {
    const asked: (string | null)[] = [];
    const traits: Record<string, number> = {};
    for (let i = 0; i < 3; i++) {
      const offers = generateOffers(traits, 1);
      asked.push(forkQuestion(offers));
      const [a, b] = offers;
      expect(a.cost).toBe(b.cost);
      expect(offers.length).toBeLessThanOrEqual(3);
      traits[a.trait.id] = 1;
      expect(isEligible(b.trait, traits, 1)).toBe(false);
      expect(canStillGrow(b.trait.id, traits)).toBe(false);
    }
    expect(asked).toEqual(['How will it move?', 'How will it feed?', 'How will it stay alive?']);
    expect(forkQuestion(generateOffers(traits, 1))).toBeNull();
  });
  it('in every era offers are eligible and distinct, and a door that would close is shown beside the one closing it', () => {
    for (let era = 1; era <= MAX_PLAYABLE_ERA; era++) for (let i = 0; i < 60; i++) {
      const traits: Record<string, number> = { cilia: 1, pseudopods: 1, membrane: 1 };
      if (i % 2) traits.photosynthesis = 1; // a life saved before the forks existed
      const offers = generateOffers(traits, era);
      expect(offers.length).toBeGreaterThan(0);
      expect(offers.length).toBeLessThanOrEqual(3);
      expect(new Set(offers.map((o) => o.trait.id)).size).toBe(offers.length);
      for (const o of offers) {
        expect(isEligible(o.trait, traits, era)).toBe(true);
        const rivals = (o.trait.excludes || []).filter((r) => !traits[o.trait.id] && !traits[r] && isEligible(TRAIT_BY_ID[r], traits, era));
        if (rivals.length) expect(offers.some((q) => rivals.includes(q.trait.id)), `${o.trait.id} without its rival`).toBe(true);
      }
    }
  });
  it('closing a door works from both sides', () => {
    for (const t of TRAITS) for (const r of t.excludes || []) expect(TRAIT_BY_ID[r].excludes, `${r} should exclude ${t.id}`).toContain(t.id);
  });
  it('every leap asks for no more mutations than a lineage with closed doors can own', () => {
    const traits: Record<string, number> = {};
    for (const e of ERAS.slice(0, MAX_PLAYABLE_ERA - 1)) {
      // take every first offer going, always closing the other door: at least a third of the options stay unspent
      let open = 0;
      const sim = { ...traits };
      for (let o = generateOffers(sim, e.index); o.length; o = generateOffers(sim, e.index)) { sim[o[0].trait.id] = (sim[o[0].trait.id] || 0) + 1; open++; }
      const owned = Object.values(traits).reduce((x, y) => x + y, 0);
      expect(e.mutationsToLeap).toBeLessThanOrEqual(owned + open * 0.67);
      for (let need = e.mutationsToLeap - owned; need > 0; need--) { const o = generateOffers(traits, e.index)[0]; traits[o.trait.id] = (traits[o.trait.id] || 0) + 1; }
    }
  });
  it('a life saved with both sides of a fork keeps them and can still improve both', () => {
    expect(isEligible(TRAIT_BY_ID.flagellum, { flagellum: 1, cilia: 1 }, 2)).toBe(true);
    expect(isEligible(TRAIT_BY_ID.cilia, { flagellum: 1, cilia: 1 }, 2)).toBe(true);
  });
  it('advice never names a mutation this body can no longer grow', () => {
    expect(wayPast(['membrane', 'pseudopods'], {}, 1, 'x')).toContain('Pseudopods');
    expect(wayPast(['membrane', 'pseudopods'], { photosynthesis: 1 }, 1, 'x')).not.toContain('Pseudopods');
    expect(wayPast(['membrane', 'pseudopods'], { photosynthesis: 1, sensory: 1 }, 1, 'Go around')).toBe('Go around');
    expect(wayPast(['pseudopods'], { pseudopods: 1 }, 1, 'x')).toContain('Engulf');
  });
  it('dominant archetype reflects choices', () => {
    expect(dominantArchetype({ membrane: 2 })).toBe('defender');
    expect(dominantArchetype({ photosynthesis: 1 })).toBe('phototroph');
    expect(dominantArchetype({ flagellum: 2, sensory: 1 })).toBe('predator');
    expect(dominantArchetype({ cilia: 2 })).toBe('opportunist');
  });
  it('there are at least 3 distinct evolutionary outcomes per advanced era', () => {
    expect(FORMS.filter((f) => f.era === 2).length).toBeGreaterThanOrEqual(3);
    expect(FORMS.filter((f) => f.era === 3).length).toBeGreaterThanOrEqual(3);
    expect(FORMS.filter((f) => f.era === 4).length).toBeGreaterThanOrEqual(3);
    for (const f of FORMS.filter((f) => f.era === 4)) expect(buildPlayerLook({}, 4, f).body).toBe('swimmer');
  });
});

describe('progress persistence', () => {
  it('round-trips through storage', () => {
    const m = new Map<string, string>();
    const kv: KV = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v) };
    const p = new Progress(kv);
    expect(p.seeSpecies('bacillus')).toBe(true);
    expect(p.seeSpecies('bacillus')).toBe(false);
    p.eatSpecies('bacillus');
    p.discoverMutation('flagellum', 1);
    p.endRun(90, 30, 5, 'predator');
    const q = new Progress(kv);
    expect(q.data.species.bacillus.eaten).toBe(1);
    expect(q.data.mutations.flagellum).toBe(1);
    expect(q.data.records.bestTime).toBe(90);
    expect(q.data.records.deaths.predator).toBe(1);
  });
  it('survives corrupt storage', () => {
    const kv: KV = { getItem: () => '{not json', setItem: () => {} };
    expect(new Progress(kv).data.records.runs).toBe(0);
  });
});

describe('eat rules', () => {
  const g = new Game();
  g.newRun();
  const mk = (id: string, r: number) => g.world.spawnOrganism(SPECIES_BY_ID[id], g.player.x + 500, g.player.y, r)!;
  it('size decides edibility', () => {
    expect(g.canEat(mk('bacillus', 6))).toBe('ok');
    expect(g.canEat(mk('coccus', 12))).toBe('size');
  });
  it('spines and shells need adaptations', () => {
    g.player.r = 20;
    expect(g.canEat(mk('burr', 12))).toBe('spiny');
    expect(g.canEat(mk('diatom', 12))).toBe('shelled');
    g.player.addTrait('membrane');
    expect(g.canEat(mk('burr', 12))).toBe('ok');
    g.player.addTrait('pseudopods');
    expect(g.canEat(mk('diatom', 12), true)).toBe('ok');
    expect(g.canEat(mk('diatom', 12), false)).toBe('shelled');
  });
  it('predators are recognised as threats only when larger', () => {
    g.player.r = 10;
    expect(g.isThreat(mk('lurker', 22))).toBe(true);
    g.player.r = 30;
    expect(g.isThreat(mk('lurker', 22))).toBe(false);
  });
  it('species data is sane', () => {
    for (const s of SPECIES) { expect(s.size[0]).toBeLessThanOrEqual(s.size[1]); expect(s.eras.length).toBeGreaterThan(0); }
  });
});

describe('era IV', () => {
  it('is playable and reachable from Era III', () => {
    expect(MAX_PLAYABLE_ERA).toBeGreaterThanOrEqual(4);
    expect(ERAS[2].mutationsToLeap).toBeLessThan(20);
    expect(SPECIES.filter((s) => s.eras.includes(4)).length).toBeGreaterThanOrEqual(8);
  });
  it('the leap rescales the sea and keeps the player inside it', () => {
    const g = new Game();
    g.newRun();
    const p = g.player;
    // fast-forward to a fully grown Era III organism
    g.state = 'leap'; g.pendingLeapForm = formFor(2, 'predator'); g.confirmLeap();
    g.state = 'leap'; g.pendingLeapForm = formFor(3, 'predator'); g.confirmLeap();
    expect(g.env.scale).toBe(2);
    const fx = p.x / g.env.w, fy = p.y / g.env.h;
    g.state = 'leap'; g.pendingLeapForm = formFor(4, 'predator'); g.confirmLeap();
    expect(p.eraIndex).toBe(4);
    expect(g.env.scale).toBe(4);
    expect(p.x / g.env.w).toBeCloseTo(fx, 1);
    expect(p.y / g.env.h).toBeCloseTo(fy, 1);
    expect(g.world.countAlive()).toBeGreaterThan(10);
    for (let i = 0; i < 300; i++) g.update(1 / 60, { mx: 1, my: 0, burst: false, abilities: {} });
    expect(Number.isFinite(p.x)).toBe(true);
    expect(p.x).toBeLessThanOrEqual(g.env.w);
    // a new run returns the sea to its original size
    g.newRun();
    expect(g.env.scale).toBe(1);
  });
  it('strike seizes shelled prey that would otherwise be too hard', () => {
    const g = new Game();
    g.newRun();
    const p = g.player;
    p.r = 150;
    const o = g.world.spawnOrganism(SPECIES_BY_ID.crawler, p.x + 400, p.y, 110)!;
    expect(g.canEat(o)).not.toBe('ok');
    p.strikeT = 0.5;
    expect(g.canEat(o)).toBe('ok');
  });
});

describe('era V', () => {
  it('is playable with vertebrate forms, species and mutations', () => {
    expect(MAX_PLAYABLE_ERA).toBeGreaterThanOrEqual(5);
    expect(ERAS[3].mutationsToLeap).toBeLessThan(20);
    expect(SPECIES.filter((s) => s.eras.includes(5)).length).toBeGreaterThanOrEqual(8);
    for (const f of FORMS.filter((f) => f.era === 5)) {
      const l = buildPlayerLook({ carapace: 1, claws: 1 }, 5, f);
      expect(l.vertebrate).toBe(true);
      // invertebrate armour and claws are re-expressed as head armour and jaws
      expect(l.carapace).toBe(false);
      expect(l.claws).toBe(0);
      expect(l.jaw).toBeGreaterThanOrEqual(2);
    }
  });
  it('recent choices steer the next leap', () => {
    const g = new Game();
    g.newRun();
    const p = g.player;
    ['membrane', 'membrane', 'cilia', 'cilia'].forEach((t) => p.addTrait(t));
    p.recentTraits = {};
    p.addTrait('flagellum'); p.addTrait('flagellum'); p.addTrait('sensory');
    expect(p.leapArchetype).toBe('predator');
  });
  it('jaws make strikes seize bigger prey and countershading hides a still player', () => {
    const g = new Game();
    g.newRun();
    const p = g.player;
    p.addTrait('jaws');
    expect(p.stats.strikeRatio).toBe(1.5);
    expect(p.stats.abilities).toContain('strike');
    p.addTrait('camo');
    p.vx = 0; p.vy = 0;
    for (let i = 0; i < 60; i++) g.update(1 / 60, { mx: 0, my: 0, burst: false, abilities: {} });
    expect(g.playerLike.hidden).toBe(true);
  });
  it('leaps all the way to Era V with an 8x sea', () => {
    const g = new Game();
    g.newRun();
    for (let e = 2; e <= 5; e++) { g.state = 'leap'; g.pendingLeapForm = formFor(e, 'defender'); g.confirmLeap(); }
    expect(g.player.eraIndex).toBe(5);
    expect(g.env.scale).toBe(8);
    expect(g.world.countAlive()).toBeGreaterThan(10);
    for (let i = 0; i < 200; i++) g.update(1 / 60, { mx: 0.7, my: 0.7, burst: i % 50 === 0, abilities: {} });
    expect(Number.isFinite(g.player.x)).toBe(true);
  });
});

describe('era VI', () => {
  const toEra6 = (arch: 'predator' | 'defender' | 'opportunist' | 'phototroph' = 'opportunist') => {
    const g = new Game();
    g.newRun();
    for (let e = 2; e <= 6; e++) { g.state = 'leap'; g.pendingLeapForm = formFor(e, arch); g.confirmLeap(); }
    return g;
  };
  it('is playable, with tetrapod forms and a land ecosystem', () => {
    expect(ERAS[5].playable).toBe(true);
    expect(SPECIES.filter((s) => s.eras.includes(6) && s.habitat === 'land').length).toBeGreaterThanOrEqual(4);
    for (const f of FORMS.filter((f) => f.era === 6)) expect(buildPlayerLook({}, 6, f).legs).toBe(2);
  });
  it('the leap raises a coastline and starts you in the water', () => {
    const g = toEra6();
    expect(g.env.land).toBe(true);
    expect(g.env.scale).toBe(14);
    expect(g.env.isLand(g.env.w / 2, 10)).toBe(true);
    expect(g.env.isLand(g.env.w / 2, g.env.h - 10)).toBe(false);
    expect(g.env.isLand(g.player.x, g.player.y)).toBe(false);
    expect(g.env.zoneAt(g.env.w / 2, 10)).toBe('land');
    g.newRun();
    expect(g.env.land).toBe(false);
  });
  it('without lungs you run out of breath on land; full lungs fix it', () => {
    const g = toEra6();
    const p = g.player;
    const put = () => { p.x = g.env.w / 2; p.y = g.env.coastY(p.x) - p.r * 4; p.vx = p.vy = 0; };
    put();
    for (let i = 0; i < 60 * 3; i++) { put(); g.update(1 / 60, { mx: 0, my: 0, burst: false, abilities: {} }); }
    expect(p.onLand).toBe(true);
    expect(p.breath).toBeLessThan(0.75);
    p.addTrait('lungs'); p.addTrait('lungs'); p.breath = 1;
    for (let i = 0; i < 60 * 3; i++) { put(); g.update(1 / 60, { mx: 0, my: 0, burst: false, abilities: {} }); }
    expect(p.breath).toBe(1);
  });
  it('limbs let you walk; fish flop', () => {
    const g = toEra6();
    expect(g.player.stats.landSpeed).toBeLessThan(0.5);
    g.player.addTrait('limbs');
    expect(g.player.stats.landSpeed).toBeGreaterThan(0.8);
  });
  it('sea creatures never crawl onto land', () => {
    const g = toEra6();
    const x = g.env.w / 2, cy = g.env.coastY(x);
    const shark = g.world.spawnOrganism(SPECIES_BY_ID.shark, x, cy + 600, 400)!;
    shark.vx = 0; shark.vy = -3000; shark.wanderA = -Math.PI / 2;
    g.player.x = x; g.player.y = cy - 3000;
    for (let i = 0; i < 240; i++) g.update(1 / 60, { mx: 0, my: 0, burst: false, abilities: {} });
    if (shark.alive) expect(g.env.isLand(shark.x, shark.y)).toBe(false);
  });
  it('an amniotic egg hatches once instead of dying', () => {
    const g = toEra6();
    const p = g.player;
    p.addTrait('egg');
    g.damage(1e9, 'predator', SPECIES_BY_ID.shark);
    g.update(1 / 60, { mx: 0, my: 0, burst: false, abilities: {} });
    expect(g.state).toBe('playing');
    expect(p.hp).toBeGreaterThan(0);
    g.damage(1e9, 'predator', SPECIES_BY_ID.shark);
    g.update(1 / 60, { mx: 0, my: 0, burst: false, abilities: {} });
    expect(g.state).toBe('dead');
  });
});

describe('era VII', () => {
  const toEra7 = (arch: 'predator' | 'defender' | 'opportunist' | 'phototroph' = 'opportunist') => {
    const g = new Game();
    g.newRun();
    for (let e = 2; e <= 7; e++) { g.state = 'leap'; g.pendingLeapForm = formFor(e, arch); g.confirmLeap(); }
    return g;
  };
  it('has amniote forms, new mutations and a reptile ecosystem', () => {
    expect(ERAS[6].playable).toBe(true);
    expect(ERAS[5].mutationsToLeap).toBeLessThan(30);
    expect(SPECIES.filter((s) => s.eras.includes(7)).length).toBeGreaterThanOrEqual(8);
    expect(SPECIES.filter((s) => s.eras[0] === 7 && s.category === 'predator').length).toBeGreaterThanOrEqual(1);
    expect(TRAITS.filter((t) => t.era === 7).length).toBeGreaterThanOrEqual(6);
    const forms = FORMS.filter((f) => f.era === 7);
    expect(forms.length).toBe(4);
    for (const f of forms) { const l = buildPlayerLook({}, 7, f); expect(l.legs).toBe(2); expect(l.scales).toBe(true); }
    expect(buildPlayerLook({}, 7, formFor(7, 'phototroph')).sail).toBeGreaterThan(0);
    expect(buildPlayerLook({}, 7, formFor(7, 'defender')).horns).toBeGreaterThan(0);
  });
  it('every form across all eras is reachable from the one before it', () => {
    for (let e = 2; e <= MAX_PLAYABLE_ERA; e++) for (const a of ['predator', 'defender', 'opportunist', 'phototroph'] as const) expect(formFor(e, a).era).toBe(e);
  });
  it('the leap grows the land and the amniote body breathes and walks there', () => {
    const g = toEra7();
    const p = g.player;
    expect(g.env.scale).toBe(24);
    expect(g.env.inland).toBeGreaterThan(0);
    expect(p.stats.landSpeed).toBeGreaterThanOrEqual(0.95);
    const put = () => { p.x = g.env.w / 2; p.y = g.env.coastY(p.x) - p.r * 4; p.vx = p.vy = 0; };
    for (let i = 0; i < 60 * 3; i++) { put(); g.update(1 / 60, { mx: 0, my: 0, burst: false, abilities: {} }); }
    expect(p.onLand).toBe(true);
    expect(p.breath).toBeGreaterThan(0.85);
    g.newRun();
    expect(g.env.inland).toBe(0);
  });
  it('era VII mutations change the body and the stats', () => {
    const g = toEra7('predator');
    const p = g.player;
    const before = p.stats.strikeDamage;
    p.addTrait('serrated');
    expect(p.stats.strikeDamage).toBeGreaterThan(before);
    expect(p.stats.abilities).toContain('strike');
    p.addTrait('sail');
    expect(p.look.sail).toBe(1);
    p.addTrait('horns');
    expect(p.look.horns).toBeGreaterThanOrEqual(2);
    expect(p.stats.contactDamage).toBeGreaterThan(0);
    expect(isEligible(TRAIT_BY_ID.warmblood, { bask: 1 }, 7)).toBe(false);
    expect(isEligible(TRAIT_BY_ID.warmblood, {}, 6)).toBe(false);
    expect(isEligible(TRAIT_BY_ID.warmblood, {}, 7)).toBe(true);
  });
  it('an era VI life can now leap into era VII', () => {
    const g = new Game();
    g.newRun();
    for (let e = 2; e <= 6; e++) { g.state = 'leap'; g.pendingLeapForm = formFor(e, 'defender'); g.confirmLeap(); }
    const p = g.player;
    while (p.mutationCount < p.era.mutationsToLeap) {
      const offer = generateOffers(p.traits, p.eraIndex, 30).find((o) => o);
      if (!offer) break;
      p.addTrait(offer.trait.id);
    }
    p.growth = p.era.growthNeeded;
    expect(p.mutationCount).toBeGreaterThanOrEqual(p.era.mutationsToLeap);
    expect(g.leapAvailable).toBe(true);
  });
});

describe('era VIII', () => {
  const still = { mx: 0, my: 0, burst: false, abilities: {} };
  const toEra8 = (arch: 'predator' | 'defender' | 'opportunist' | 'phototroph' = 'opportunist') => {
    const g = new Game();
    g.newRun();
    for (let e = 2; e <= 8; e++) { g.state = 'leap'; g.pendingLeapForm = formFor(e, arch); g.confirmLeap(); }
    return g;
  };
  it('has dinosaur forms, mutations and an ecosystem on land and at sea', () => {
    expect(MAX_PLAYABLE_ERA).toBe(10);
    expect(ERAS[6].mutationsToLeap).toBeLessThan(30);
    const here = SPECIES.filter((s) => s.eras.includes(8));
    expect(here.length).toBeGreaterThanOrEqual(12);
    expect(here.filter((s) => s.category === 'predator' && s.habitat === 'land').length).toBeGreaterThanOrEqual(2);
    expect(here.filter((s) => !s.habitat || s.habitat === 'water').length).toBeGreaterThanOrEqual(3);
    // something to eat on land from the first moment of the era
    expect(here.some((s) => s.habitat === 'land' && s.category !== 'predator' && s.size[1] < ERAS[7].minR * 0.9)).toBe(true);
    expect(TRAITS.filter((t) => t.era === 8).length).toBeGreaterThanOrEqual(8);
    const forms = FORMS.filter((f) => f.era === 8);
    expect(forms.length).toBe(4);
    for (const f of forms) { const l = buildPlayerLook({}, 8, f); expect(l.legs).toBe(2); expect(l.neck).toBeGreaterThan(0); }
    expect(buildPlayerLook({}, 8, formFor(8, 'predator')).biped).toBe(true);
    expect(buildPlayerLook({}, 8, formFor(8, 'defender')).tailClub).toBe(true);
    expect(buildPlayerLook({}, 8, formFor(8, 'phototroph')).backPlates).toBeGreaterThan(0);
    expect(buildPlayerLook({}, 8, formFor(8, 'opportunist')).feathers).toBeGreaterThan(0);
  });
  it('every species of the era has a clade of its own and unique ids', () => {
    expect(new Set(SPECIES.map((s) => s.id)).size).toBe(SPECIES.length);
    for (const s of SPECIES.filter((s) => s.eras[0] === 8)) expect(cladeOf(s).key).not.toBe('chordata');
  });
  it('the leap grows the continent and fills a lake inland', () => {
    const g = toEra8();
    const env = g.env;
    expect(env.scale).toBe(40);
    expect(env.lake).toBe(true);
    const [lx, ly, lr] = env.lakeBasin;
    expect(ly + lr * 1.3).toBeLessThan(env.coastY(lx));
    expect(env.isLand(lx, ly)).toBe(false);
    expect(env.zoneAt(lx, ly)).toBe('shallows');
    expect(env.isLand(lx + lr * 1.6, ly)).toBe(true);
    expect(env.zoneAt(lx + lr * 1.6, ly)).toBe('land');
    // the lake is open water: light, no thicket drag, no abyssal dark
    expect(env.density(lx, ly)).toBe(0);
    expect(env.darkness(lx, ly)).toBeLessThan(0.1);
    g.newRun();
    expect(g.env.lake).toBe(false);
    expect(g.env.isLand(lx, ly)).toBe(false);
  });
  it('a life in era VII can leap into era VIII', () => {
    const g = new Game();
    g.newRun();
    for (let e = 2; e <= 7; e++) { g.state = 'leap'; g.pendingLeapForm = formFor(e, 'predator'); g.confirmLeap(); }
    const p = g.player;
    while (p.mutationCount < p.era.mutationsToLeap) {
      const offer = generateOffers(p.traits, p.eraIndex, 30).find((o) => o);
      if (!offer) break;
      p.addTrait(offer.trait.id);
    }
    p.growth = p.era.growthNeeded;
    expect(g.leapAvailable).toBe(true);
    g.state = 'playing';
    g.openLeap();
    expect(g.leapOptions.every((f) => f.era === 8)).toBe(true);
    g.confirmLeap(0);
    expect(p.eraIndex).toBe(8);
    expect(g.leapAvailable).toBe(false);
  });
  it('era VIII mutations change the body and the stats', () => {
    const g = toEra8('defender');
    const p = g.player;
    const hp = p.stats.maxHp, taken = p.stats.damageTaken;
    p.addTrait('osteoderms');
    expect(p.stats.damageTaken).toBeLessThan(taken);
    expect(p.stats.maxHp).toBeGreaterThan(hp);
    expect(isEligible(TRAIT_BY_ID.hollow, p.traits, 8)).toBe(false);
    p.addTrait('club');
    expect(p.stats.contactDamage).toBeGreaterThanOrEqual(100);
    p.addTrait('dplates');
    expect(p.look.backPlates).toBeGreaterThan(0);
    expect(p.stats.bask).toBeGreaterThan(0);
    p.addTrait('longneck');
    expect(p.look.neck).toBeGreaterThanOrEqual(0.6);
    p.addTrait('sickle');
    expect(p.stats.abilities).toContain('strike');
    expect(p.look.sickle).toBe(true);
    expect(isEligible(TRAIT_BY_ID.feathers, {}, 7)).toBe(false);
  });
  it('a roar routs hunters it can frighten and only checks the ones it cannot', () => {
    const g = toEra8('predator');
    const p = g.player;
    p.addTrait('roar');
    expect(p.stats.abilities).toContain('roar');
    g.world.clearLife();
    p.x = g.env.w / 2; p.y = g.env.coastY(p.x) - p.r * 30; p.vx = p.vy = 0;
    g.world.cx = p.x; g.world.cy = p.y;
    const place = (id: string, dx: number, r: number) => {
      const o = g.world.spawnOrganism(SPECIES.find((s) => s.id === id)!, p.x + dx, p.y)!;
      o.r = r; o.mode = 'hunt'; o.target = null; o.targetIsPlayer = true;
      return o;
    };
    const small = place('sickleclaw', p.r * 4, p.r * 1.3);
    const huge = place('tyrant', -p.r * 5, p.r * 2.2);
    const prey = place('compy', p.r * 3, p.r * 0.4);
    g.update(1 / 60, still); // the world indexes the newcomers
    for (const o of [small, huge]) { o.mode = 'hunt'; o.targetIsPlayer = true; }
    p.hp = p.maxHp;
    g.update(1 / 60, { ...still, abilities: { roar: true } });
    expect(small.mode).toBe('flee');
    expect(small.targetIsPlayer).toBe(false);
    expect(prey.stunT).toBeGreaterThan(1);
    expect(p.cooldowns.roar).toBeGreaterThan(5);
    for (let i = 0; i < 60; i++) { p.hp = p.maxHp; g.update(1 / 60, still); }
    expect(small.mode).toBe('flee'); // still running a second later
    expect(Math.hypot(small.x - p.x, small.y - p.y)).toBeGreaterThan(p.r * 4);
    expect(huge.mode).not.toBe('flee');
  });
  it('wearing down the great beasts earns their milestones', () => {
    const g = toEra8('predator');
    const p = g.player;
    p.addTrait('serrated');
    g.world.clearLife();
    p.x = g.env.w / 2; p.y = g.env.coastY(p.x) - p.r * 30;
    g.world.cx = p.x; g.world.cy = p.y;
    const titan = g.world.spawnOrganism(SPECIES.find((s) => s.id === 'longneck')!, p.x + p.r * 2, p.y)!;
    for (let i = 0; i < 60 * 80 && titan.alive && titan.dyingT < 0; i++) {
      p.energy = p.maxEnergy; p.hp = p.maxHp; p.cooldowns.strike = 0;
      titan.x = p.x + (p.r + titan.r) * 0.9; titan.y = p.y;
      g.update(1 / 60, { ...still, abilities: { strike: true } });
    }
    expect(g.run.milestones).toContain('giantfall');
  });
  it('a saved era VIII life resumes with its continent and lake', () => {
    const g = toEra8('phototroph');
    const s = snapshot(g);
    expect(isValid(JSON.parse(JSON.stringify(s)))).toBe(true);
    const g2 = new Game();
    g2.resumeRun(JSON.parse(JSON.stringify(s)));
    expect(g2.player.eraIndex).toBe(8);
    expect(g2.env.lake).toBe(true);
    expect(g2.env.inland).toBe(g.env.inland);
    expect(g2.player.form.id).toBe('e8-phototroph');
  });
});

import { isValid, RunStore, snapshot } from '../src/game/save';

describe('save & resume', () => {
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  it('a saved life resumes with its body, era, DNA and run stats intact', () => {
    const g = new Game();
    g.newRun();
    const p = g.player;
    ['flagellum', 'flagellum', 'membrane', 'sensory'].forEach((t) => p.addTrait(t));
    for (let e = 2; e <= 4; e++) { g.state = 'leap'; g.pendingLeapForm = formFor(e, 'predator'); g.confirmLeap(); }
    p.addTrait('claws');
    p.dna = 123; p.growth = 777; p.r = 150; g.run.time = 1234; g.run.eaten = 99; g.run.zones.add('abyss');
    const store = new RunStore(mem());
    store.save(snapshot(g));
    const s = store.load();
    expect(s).not.toBeNull();
    const h = new Game();
    h.resumeRun(s!);
    const q = h.player;
    expect(h.state).toBe('playing');
    expect(q.eraIndex).toBe(4);
    expect(q.form.id).toBe('e4-predator');
    expect(q.traits).toEqual(p.traits);
    expect(q.stats.abilities).toContain('strike');
    expect(q.look.body).toBe('swimmer');
    expect(q.dna).toBe(123);
    expect(q.growth).toBe(777);
    expect(q.r).toBe(150);
    expect(h.env.scale).toBe(4);
    expect(h.run.time).toBe(1234);
    expect(h.run.eaten).toBe(99);
    expect(h.run.zones.has('abyss')).toBe(true);
    expect(h.world.countAlive()).toBeGreaterThan(10);
    for (let i = 0; i < 120; i++) h.update(1 / 60, { mx: 0.5, my: 0.2, burst: false, abilities: {} });
    expect(Number.isFinite(q.x)).toBe(true);
  });
  it('an Era VI save brings the coastline back', () => {
    const g = new Game();
    g.newRun();
    for (let e = 2; e <= 6; e++) { g.state = 'leap'; g.pendingLeapForm = formFor(e, 'opportunist'); g.confirmLeap(); }
    const h = new Game();
    h.resumeRun(JSON.parse(JSON.stringify(snapshot(g))));
    expect(h.env.land).toBe(true);
    expect(h.env.scale).toBe(14);
  });
  it('rejects corrupt or tampered saves', () => {
    expect(isValid(null)).toBe(false);
    expect(isValid({ v: 1 })).toBe(false);
    const g = new Game(); g.newRun();
    const s = JSON.parse(JSON.stringify(snapshot(g)));
    expect(isValid(s)).toBe(true);
    expect(isValid({ ...s, player: { ...s.player, traits: { flagellum: 9 } } })).toBe(false);
    expect(isValid({ ...s, player: { ...s.player, traits: { notATrait: 1 } } })).toBe(false);
    expect(isValid({ ...s, player: { ...s.player, eraIndex: 11 } })).toBe(false);
    expect(isValid({ ...s, player: { ...s.player, x: NaN } })).toBe(false);
    const kv = mem(); kv.setItem('primordia.run.v1', '{broken');
    expect(new RunStore(kv).load()).toBeNull();
  });
});

describe('art direction data', () => {
  it('every species has a taxonomy entry and field-journal notes', async () => {
    const { SPECIES } = await import('../src/sim/species');
    const { cladeOf, characteristics, behaviour, habitat, relations } = await import('../src/game/codex');
    const { CLADES } = await import('../src/game/codex');
    for (const sp of SPECIES) {
      const c = cladeOf(sp);
      expect(CLADES[c.key]).toBeTruthy();
      expect(characteristics(sp).length).toBeGreaterThan(0);
      expect(behaviour(sp).length).toBeGreaterThan(0);
      expect(habitat(sp).length).toBeGreaterThan(0);
      expect(relations(sp).relatives).not.toContain(sp);
    }
  });
  it('look morphing grows structures in and lands exactly on the new form', async () => {
    const { baseLook, lerpLook } = await import('../src/render/look');
    const a = baseLook({ membrane: '#000000' });
    const b = baseLook({ membrane: '#ffffff', spikes: 16, spikeLen: 0.5 });
    expect(lerpLook(a, b, 0)).toBe(a);
    expect(lerpLook(a, b, 1)).toBe(b);
    const mid = lerpLook(a, b, 0.5);
    expect(mid.spikes).toBe(8);
    expect(mid.membrane).toBe('#808080');
  });
});

describe('lineage history', () => {
  it('is recorded per era and survives save & resume', async () => {
    const { snapshot } = await import('../src/game/save');
    const g = new Game();
    g.newRun();
    g.player.addTrait('flagellum');
    g.state = 'leap'; g.pendingLeapForm = formFor(2, 'predator'); g.confirmLeap();
    g.player.addTrait('membrane');
    expect(g.player.history.map((h) => h.formId)).toEqual(['protocell', 'e2-predator']);
    expect(g.player.history[0].traits).toEqual(['flagellum']);
    const h = new Game();
    h.resumeRun(JSON.parse(JSON.stringify(snapshot(g))));
    expect(h.player.history).toEqual(g.player.history);
  });
});

describe('branching leaps and metamorphosis', () => {
  const growToLeap = (g: Game) => {
    const p = g.player;
    while (p.mutationCount < p.era.mutationsToLeap) p.addTrait(p.mutationCount % 2 ? 'membrane' : 'flagellum');
    p.growth = p.era.growthNeeded;
  };

  it('offers the lineage path and a distinct alternative', async () => {
    const { leapChoices } = await import('../src/game/eras');
    const { archetypeWeights } = await import('../src/game/traits');
    for (const era of [2, 3, 4, 5, 6]) {
      const traits = { flagellum: 1, membrane: 1 };
      const opts = leapChoices(era, archetypeWeights(traits), dominantArchetype(traits));
      expect(opts).toHaveLength(2);
      expect(opts[0].id).not.toBe(opts[1].id);
      expect(opts.every((f) => f.era === era)).toBe(true);
      expect(opts[0].archetype).toBe(dominantArchetype(traits));
    }
  });

  it('the chosen branch becomes the form and grants its inherited gift', () => {
    const g = new Game();
    g.newRun();
    growToLeap(g);
    g.openLeap();
    expect(g.state).toBe('leap');
    const alt = g.leapOptions[1];
    const before = deriveStats(g.player.traits, 2);
    g.confirmLeap(1);
    expect(g.player.eraIndex).toBe(2);
    expect(g.player.form.id).toBe(alt.id);
    const s = g.player.stats;
    const changed = s.speed !== before.speed || s.damageTaken !== before.damageTaken || s.digestion !== before.digestion || s.photo !== before.photo;
    expect(changed).toBe(true);
  });

  it('a cinematic leap encysts, swaps at the midpoint and returns to play', async () => {
    const { META_SWAP, META_DUR } = await import('../src/game/game');
    const g = new Game();
    g.newRun();
    growToLeap(g);
    g.openLeap();
    g.confirmLeap(0, true);
    expect(g.state).toBe('metamorph');
    const input = { mx: 1, my: 0, burst: true, abilities: {} };
    let t = 0;
    while (t < META_SWAP - 0.1) { g.update(1 / 60, input); t += 1 / 60; }
    expect(g.player.eraIndex).toBe(1);
    while (t < META_SWAP + 0.1) { g.update(1 / 60, input); t += 1 / 60; }
    expect(g.player.eraIndex).toBe(2);
    expect(g.state).toBe('metamorph');
    while (t < META_DUR + 0.1) { g.update(1 / 60, input); t += 1 / 60; }
    expect(g.state).toBe('playing');
    expect(g.player.hp).toBeGreaterThan(0);
  });

  it('growth quarters emit growth-stage events once each', () => {
    const g = new Game();
    g.newRun();
    const p = g.player;
    const stages: number[] = [];
    for (let k = 1; k <= 8; k++) {
      p.growth = p.era.growthNeeded * (k / 8) * 0.99;
      g.update(1 / 60, { mx: 0, my: 0, burst: false, abilities: {} });
      for (const e of g.events) if (e.type === 'grow') stages.push(e.stage);
      g.events.length = 0;
      if (g.state !== 'playing') g.state = 'playing';
    }
    expect(stages).toEqual([1, 2, 3]);
  });
});

describe('era IX: the great extinction', () => {
  const still = { mx: 0, my: 0, burst: false, abilities: {} };
  const toEra = (era: number, arch: 'predator' | 'defender' | 'opportunist' | 'phototroph' = 'opportunist') => {
    const g = new Game();
    g.newRun();
    for (let e = 2; e <= era; e++) { g.state = 'leap'; g.pendingLeapForm = formFor(e, arch); g.confirmLeap(); }
    return g;
  };
  it('has survivor forms from four lineages, new mutations and a survivor ecosystem', () => {
    const forms = FORMS.filter((f) => f.era === 9);
    expect(forms).toHaveLength(4);
    const looks = forms.map((f) => buildPlayerLook({}, 9, f));
    expect(looks.some((l) => l.mammal)).toBe(true);
    expect(looks.some((l) => l.beak && l.biped)).toBe(true);
    expect(looks.some((l) => l.shell)).toBe(true);
    expect(TRAITS.filter((t) => t.era === 9).length).toBeGreaterThanOrEqual(8);
    const here = SPECIES.filter((s) => s.eras.includes(9));
    expect(here.length).toBeGreaterThanOrEqual(10);
    expect(here.some((s) => s.carrion)).toBe(true);
    expect(here.filter((s) => !s.habitat || s.habitat === 'water').length).toBeGreaterThanOrEqual(3);
    // no dinosaur survives into the new era (birds aside)
    for (const id of ['tyrant', 'longneck', 'sickleclaw', 'plated', 'crested', 'ammonite', 'paddler', 'ichthy']) expect(SPECIES_BY_ID[id].eras).not.toContain(9);
    // survivors are small: the era's bodies are smaller than the dinosaurs they replace
    expect(ERAS[8].maxR).toBeLessThan(ERAS[7].minR);
  });
  it('the leap is an impact: a long cinematic, then a dark, cold world with the same continent', async () => {
    const { metaDurFor, metaSwapFor } = await import('../src/game/game');
    const g = toEra(8);
    const p = g.player;
    while (p.mutationCount < p.era.mutationsToLeap) {
      const offer = generateOffers(p.traits, p.eraIndex, 40).find((o) => o);
      if (!offer) break;
      p.addTrait(offer.trait.id);
    }
    p.growth = p.era.growthNeeded;
    g.state = 'playing';
    g.openLeap();
    expect(g.leapOptions.every((f) => f.era === 9)).toBe(true);
    g.confirmLeap(0, true);
    expect(g.events.some((e) => e.type === 'impact')).toBe(true);
    expect(metaDurFor(9)).toBeGreaterThan(metaDurFor(8));
    let t = 0;
    while (t < metaSwapFor(9) + 0.1) { g.update(1 / 60, still); t += 1 / 60; }
    expect(p.eraIndex).toBe(9);
    expect(g.env.scale).toBe(40);
    expect(g.env.lake).toBe(true);
    expect(g.env.winter).toBeGreaterThan(0.9);
    // no dinosaur is left alive in the world
    expect(g.world.organisms.filter((o) => o.alive && o.dyingT < 0).every((o) => o.sp.eras.includes(9))).toBe(true);
    while (t < metaDurFor(9) + 0.1) { g.update(1 / 60, still); t += 1 / 60; }
    expect(g.state).toBe('playing');
    expect(p.hp).toBeGreaterThan(0);
    expect(p.r).toBeLessThan(ERAS[7].minR);
  });
  it('the winter dims the light and lifts as the survivors grow', () => {
    const g = toEra(9);
    const p = g.player;
    p.x = g.env.w / 2; p.y = g.env.coastY(p.x) - p.r * 40;
    g.env.winter = 1;
    expect(g.env.light(p.x, p.y)).toBeLessThan(0.3);
    p.growth = p.era.growthNeeded;
    for (let i = 0; i < 60 * 20; i++) { p.energy = p.maxEnergy; p.hp = p.maxHp; g.update(1 / 60, still); if (g.state !== 'playing') g.state = 'playing'; }
    expect(g.env.winter).toBeLessThan(0.3);
  });
  it('the cold drains a bare body faster than a furred, small, specialisation-free one', () => {
    const drainOf = (traits: string[]) => {
      const g = toEra(9, 'predator');
      const p = g.player;
      for (const t of traits) p.addTrait(t);
      g.world.clearLife();
      p.x = g.env.w / 2; p.y = g.env.coastY(p.x) - p.r * 40;
      g.env.winter = 1; p.growth = 0;
      p.energy = p.maxEnergy * 0.8;
      const e0 = p.energy;
      for (let i = 0; i < 60; i++) { (g as unknown as { metabolism(dt: number): void }).metabolism(1 / 60); }
      return (e0 - p.energy) / p.maxEnergy;
    };
    const bare = drainOf(['sail', 'sail', 'dplates', 'longneck']);
    const adapted = drainOf(['fur', 'fur', 'dwarfism']);
    expect(adapted).toBeLessThan(bare * 0.6);
  });
  it('burrowing hides you, shields you from fire and costs little energy', () => {
    const g = toEra(9, 'defender');
    const p = g.player;
    p.addTrait('burrowing');
    expect(p.stats.abilities).toContain('burrow');
    g.world.clearLife();
    p.x = g.env.w / 2; p.y = g.env.coastY(p.x) - p.r * 40;
    g.env.fires.push({ x: p.x, y: p.y, r: p.r * 3, vx: 0, vy: 0, age: 10, life: 60, seed: 1 });
    expect(g.env.heat(p.x, p.y)).toBeGreaterThan(0.8);
    g.update(1 / 60, { ...still, abilities: { burrow: true } });
    expect(p.burrowT).toBeGreaterThan(3);
    expect(g.playerLike.hidden).toBe(true);
    const hp = p.hp;
    for (let i = 0; i < 120; i++) g.update(1 / 60, still);
    expect(p.hp).toBeGreaterThanOrEqual(hp - 0.001);
    // out of the burrow the fire hurts
    p.burrowT = 0;
    for (let i = 0; i < 60; i++) g.update(1 / 60, still);
    expect(p.hp).toBeLessThan(hp);
  });
  it('fires never start on top of the player', () => {
    const g = toEra(9);
    const p = g.player;
    g.world.clearLife();
    p.x = g.env.w / 2; p.y = g.env.coastY(p.x) - p.r * 40;
    for (let i = 0; i < 60 * 120; i++) {
      p.energy = p.maxEnergy; p.hp = p.maxHp;
      const before = g.env.fires.length;
      g.update(1 / 60, still);
      if (g.env.fires.length > before) { const f = g.env.fires[g.env.fires.length - 1]; expect(Math.hypot(f.x - p.x, f.y - p.y) - f.r).toBeGreaterThan(p.r * 4); }
    }
    expect(g.env.fires.length).toBeGreaterThan(0);
  });
  it('a fallen titan is too big to swallow but feeds a scavenger who stays against it', () => {
    const g = toEra(9, 'predator');
    const p = g.player;
    g.world.clearLife();
    p.x = g.env.w / 2; p.y = g.env.coastY(p.x) - p.r * 40;
    g.world.cx = p.x; g.world.cy = p.y;
    const c = g.world.spawnOrganism(SPECIES_BY_ID.carcass, p.x + p.r * 3, p.y)!;
    expect(g.canEat(c)).toBe('size');
    const feed = (scav: boolean) => {
      if (scav) p.addTrait('scavenger');
      c.hp = c.maxHp; c.dyingT = -1; c.alive = true;
      p.growth = 0;
      for (let i = 0; i < 60 * 3; i++) { p.x = c.x - (c.r + p.r) * 0.9; p.y = c.y; p.vx = p.vy = 0; g.update(1 / 60, still); if (g.state !== 'playing') g.state = 'playing'; }
      return p.growth;
    };
    const plain = feed(false);
    expect(plain).toBeGreaterThan(0);
    expect(feed(true)).toBeGreaterThan(plain * 1.5);
  });
  it('a saved era IX life resumes in the winter, and older saves still load', () => {
    const g = toEra(9, 'opportunist');
    const s = JSON.parse(JSON.stringify(snapshot(g)));
    expect(isValid(s)).toBe(true);
    const g2 = new Game();
    g2.resumeRun(s);
    expect(g2.player.eraIndex).toBe(9);
    expect(g2.env.winter).toBeGreaterThan(0.5);
    expect(g2.player.form.id).toBe('e9-opportunist');
    // a save from before these eras existed (Era VIII, no new fields) is still valid
    const old = JSON.parse(JSON.stringify(snapshot(toEra(8))));
    expect(isValid(old)).toBe(true);
  });
});

describe('era X: the age of mammals', () => {
  const still = { mx: 0, my: 0, burst: false, abilities: {} };
  const toEra10 = (arch: 'predator' | 'defender' | 'opportunist' | 'phototroph' = 'opportunist') => {
    const g = new Game();
    g.newRun();
    for (let e = 2; e <= 10; e++) { g.state = 'leap'; g.pendingLeapForm = formFor(e, arch); g.confirmLeap(); }
    return g;
  };
  it('is the last playable era: four distinct mammals, new mutations, predators, herbivores and whales', () => {
    expect(MAX_PLAYABLE_ERA).toBe(10);
    const forms = FORMS.filter((f) => f.era === 10);
    expect(forms).toHaveLength(4);
    for (const f of forms) expect(buildPlayerLook({}, 10, f).mammal).toBe(true);
    expect(buildPlayerLook({}, 10, formFor(10, 'opportunist')).primate).toBe(true);
    expect(buildPlayerLook({}, 10, formFor(10, 'phototroph')).hooves).toBe(true);
    expect(TRAITS.filter((t) => t.era === 10).length).toBeGreaterThanOrEqual(9);
    const here = SPECIES.filter((s) => s.eras.includes(10));
    expect(here.filter((s) => s.category === 'predator').length).toBeGreaterThanOrEqual(3);
    expect(here.some((s) => s.habitat === 'both' && s.look.mammal)).toBe(true);
    for (const s of here) expect(cladeOf(s).key).not.toBe('chordata');
  });
  it('rain returns: a river runs from the lake to the sea, and the winter is over', () => {
    const g = toEra10();
    expect(g.env.river).toBe(true);
    const mid = g.env.riverPts[Math.floor(g.env.riverPts.length / 2)];
    expect(g.env.isLand(mid.x, mid.y)).toBe(false);
    expect(g.env.zoneAt(mid.x, mid.y)).toBe('shallows');
    expect(g.env.isLand(mid.x + mid.w * 3, mid.y)).toBe(true);
    const p = g.player;
    p.growth = p.era.growthNeeded * 0.6;
    for (let i = 0; i < 60 * 15; i++) { p.energy = p.maxEnergy; p.hp = p.maxHp; g.update(1 / 60, still); if (g.state !== 'playing') g.state = 'playing'; }
    expect(g.env.winter).toBeLessThan(0.02);
  });
  it('mammal mutations change body and behaviour: kin, a larger brain, climbing', () => {
    const g = toEra10('opportunist');
    const p = g.player;
    p.addTrait('social');
    expect(p.satellites.length).toBe(2);
    expect(p.look.social).toBe(1);
    const n0 = g.newOffers().length;
    p.addTrait('cognition');
    expect(p.stats.dnaMult).toBeGreaterThan(1);
    expect(g.newOffers().length).toBe(Math.min(n0 + 1, g.newOffers().length));
    p.addTrait('climbing');
    expect(p.look.primate).toBe(true);
    expect(isEligible(TRAIT_BY_ID.hooves, p.traits, 10)).toBe(false);
    // in forest, a climber is out of reach
    g.world.clearLife();
    let found = false;
    for (let k = 0; k < 4000 && !found; k++) {
      const x = g.env.w * (0.1 + 0.8 * ((k * 0.618) % 1)), y = g.env.coastY(x) - g.env.scale * (200 + (k % 40) * 30);
      if (g.env.isLand(x, y) && g.env.forest(x, y) > 0.7) { p.x = x; p.y = y; found = true; }
    }
    expect(found).toBe(true);
    for (let i = 0; i < 60; i++) { p.vx = p.vy = 0; g.update(1 / 60, still); }
    expect(g.playerLike.hidden).toBe(true);
  });
  it('previous structures are re-expressed in a mammal body', () => {
    const l = buildPlayerLook({ feathers: 2, sail: 2, dplates: 1, scales: 1 }, 10, formFor(10, 'predator'));
    expect(l.fur).toBeGreaterThanOrEqual(1);
    expect(l.feathers).toBe(0);
    expect(l.sail).toBe(0);
    expect(l.backPlates).toBe(0);
  });
  it('a life in era IX can leap into era X', () => {
    const g = new Game();
    g.newRun();
    for (let e = 2; e <= 9; e++) { g.state = 'leap'; g.pendingLeapForm = formFor(e, 'defender'); g.confirmLeap(); }
    const p = g.player;
    while (p.mutationCount < p.era.mutationsToLeap) {
      const offer = generateOffers(p.traits, p.eraIndex, 50).find((o) => o);
      if (!offer) break;
      p.addTrait(offer.trait.id);
    }
    p.growth = p.era.growthNeeded;
    expect(g.leapAvailable).toBe(true);
    g.state = 'playing';
    g.openLeap();
    expect(g.leapOptions.every((f) => f.era === 10)).toBe(true);
    g.confirmLeap(0);
    expect(p.eraIndex).toBe(10);
    expect(g.leapAvailable).toBe(false);
    expect(g.env.river).toBe(true);
  });
});

describe('stabilisation: dead ends and the herbivore niche', () => {
  const toEra = (era: number, arch: 'predator' | 'defender' | 'opportunist' | 'phototroph' = 'defender') => {
    const g = new Game();
    g.newRun();
    for (let e = 2; e <= era; e++) { g.state = 'leap'; g.pendingLeapForm = formFor(e, arch); g.confirmLeap(); }
    return g;
  };
  it('an amniote breathes on land without Lungs; an Era VI body without them still cannot', () => {
    for (const era of [7, 8, 9, 10]) {
      const g = toEra(era);
      const p = g.player;
      p.x = g.env.w / 2; p.y = g.env.coastY(p.x) - p.r * 30;
      for (let i = 0; i < 60 * 60; i++) { p.energy = p.maxEnergy; p.hp = p.maxHp; g.update(1 / 60, { mx: 0, my: 0, burst: false, abilities: {} }); if (g.state !== 'playing') g.state = 'playing'; }
      expect(p.onLand).toBe(true);
      expect(p.breath, `era ${era}`).toBe(1);
    }
    expect(deriveStats({}, 6).breathDrain).toBeGreaterThan(0);
  }, 60000);
  it('a sea animal shoved onto the shore makes its way back to the water', () => {
    const g = toEra(8);
    const p = g.player;
    g.world.clearLife();
    const x = g.env.w / 2, coast = g.env.coastY(x);
    p.x = x; p.y = coast - p.r * 40; g.world.cx = x; g.world.cy = coast;
    const fish = g.world.spawnOrganism(SPECIES_BY_ID.ichthy, x, coast - SPECIES_BY_ID.ichthy.size[1] * 0.6)!;
    expect(g.env.isLand(fish.x, fish.y)).toBe(true);
    for (let i = 0; i < 60 * 6; i++) g.update(1 / 60, { mx: 0, my: 0, burst: false, abilities: {} });
    expect(!fish.alive || !g.env.isLand(fish.x, fish.y)).toBe(true);
  });
  it('the land keeps its plants even when herds fill the population', () => {
    const g = toEra(8);
    const p = g.player;
    p.x = g.env.w / 2; p.y = g.env.coastY(p.x) - p.r * 60;
    g.world.clearLife();
    g.world.cx = p.x; g.world.cy = p.y; g.viewR = g.world.viewR = p.r * 26;
    // a herd fills the whole population
    for (let i = 0; i < g.world.era.populationTarget; i++) g.world.spawnOrganism(SPECIES_BY_ID.crested, p.x + p.r * 12 * Math.cos(i), p.y + p.r * 12 * Math.sin(i));
    for (let i = 0; i < 60 * 10; i++) { p.energy = p.maxEnergy; p.hp = p.maxHp; g.update(1 / 60, { mx: 0, my: 0, burst: false, abilities: {} }); if (g.state !== 'playing') g.state = 'playing'; }
    const plants = g.world.organisms.filter((o) => o.alive && o.sp.look.body === 'plant').length;
    expect(plants).toBeGreaterThanOrEqual(5);
  });
  it('a drifting DNA mote is worth more as mutations grow dearer', () => {
    const a = toEra(1), b = toEra(8);
    const ma = a.world.spawnNutrient(0, 0, 'dna')!, mb = b.world.spawnNutrient(0, 0, 'dna')!;
    expect(mb.dna).toBeGreaterThan(ma.dna * 3);
  });
});

describe('body shading', () => {
  it('keeps the lit flank toward the sun (upper left) whichever way the animal faces', () => {
    for (let k = 0; k < 8; k++) {
      const angle = k * Math.PI / 4 + 0.2;
      // a straight spine along x; record which flank each fill covers
      const fills: { y: number; light: boolean }[] = [];
      let pts: number[] = [];
      const ctx = {
        fillStyle: '', beginPath() { pts = []; }, closePath() {}, moveTo(_x: number, y: number) { pts.push(y); }, lineTo(_x: number, y: number) { pts.push(y); },
        fill() { fills.push({ y: pts.reduce((a, b) => a + b, 0) / pts.length, light: ctx.fillStyle.startsWith('rgba(255') }); },
      };
      const n = 4, line = [0, 1, 2, 3, 4], zero = [0, 0, 0, 0, 0], one = [1, 1, 1, 1, 1];
      shadeVolume(ctx as unknown as CanvasRenderingContext2D, line, zero, zero, one, one, n, angle, 1, true);
      expect(fills.some((f) => f.light) && fills.some((f) => !f.light)).toBe(true);
      for (const f of fills) {
        // the flank's direction on screen
        const x = -Math.sin(angle) * f.y, y = Math.cos(angle) * f.y;
        expect(x * -0.655 + y * -0.756 > 0).toBe(f.light);
      }
    }
  });
});

describe('the way home', () => {
  const still = { mx: 0, my: 0, burst: false, abilities: {} };
  const grownTo = (era: number) => {
    const g = new Game();
    g.newRun();
    g.player.addTrait('cilia');
    for (let e = 2; e <= era; e++) { g.state = 'leap'; g.pendingLeapForm = formFor(e, 'opportunist'); g.confirmLeap(); }
    return g;
  };
  const kill = (g: Game) => { g.damage(1e9, 'predator', SPECIES_BY_ID.shark); g.update(1 / 60, still); expect(g.state).toBe('dead'); };
  const settle = (g: Game, seconds = 60) => { const eras: number[] = []; for (let i = 0; i < seconds * 60 && !g.descent!.settled; i++) { g.update(1 / 60, still); if (eras[eras.length - 1] !== g.player.eraIndex) eras.push(g.player.eraIndex); } return eras; };

  it('a new cell swims and feeds before it is asked to change', () => {
    const g = new Game();
    g.newRun();
    g.player.dna = 500;
    for (let i = 0; i < 60 * 8; i++) g.update(1 / 60, still);
    expect(g.state).toBe('playing');
  });
  it('a death falls back through every ancestor to the first cell, and that cell is the next life', () => {
    const g = grownTo(6);
    kill(g);
    const { player, run } = g;
    g.beginDescent();
    expect(settle(g)).toEqual([6, 5, 4, 3, 2, 1]);
    // the finished life is kept whole for the summary, and written down once
    expect(g.ended).toMatchObject({ player, run, complete: false });
    expect(player.eraIndex).toBe(6);
    expect(run.causeDetail).toMatch(/^Consumed by an? /);
    expect(g.progress.data.records.runs).toBe(1);
    expect(g.progress.data.records.deaths.predator).toBe(1);
    const cell = g.player;
    expect(cell.traits).toEqual({});
    expect(g.env.scale).toBe(1);
    expect(g.env.land).toBe(false);
    g.beginLife();
    expect(g.state).toBe('playing');
    expect(g.player).toBe(cell);
    expect(g.run.time).toBe(0);
    for (let i = 0; i < 120; i++) g.update(1 / 60, still);
    expect(g.state).toBe('playing');
  });
  it('shows one ancestor at a time, without the kin that travelled with it', () => {
    const g = grownTo(4);
    g.player.addTrait('colony');
    g.state = 'leap'; g.pendingLeapForm = formFor(5, 'opportunist'); g.confirmLeap();
    expect(g.player.satellites.length).toBeGreaterThan(0);
    g.state = 'leap'; g.pendingLeapForm = formFor(6, 'opportunist'); g.confirmLeap();
    kill(g);
    g.beginDescent();
    for (let i = 0; i < 60 * 10 && g.player.eraIndex !== 5; i++) g.update(1 / 60, still);
    expect(g.player.traits.colony).toBe(1);
    expect(g.player.satellites).toHaveLength(0);
  });
  it('can be skipped at any moment and still ends at the first cell', () => {
    const g = grownTo(8);
    kill(g);
    g.beginDescent();
    g.update(1 / 60, still);
    g.skipDescent();
    expect(g.descent!.last).toBe(true);
    settle(g, 4);
    expect(g.descent!.settled).toBe(true);
    expect(g.player.eraIndex).toBe(1);
  });
  it('a lineage fully grown in the last era can stay, or look back and be complete without dying', () => {
    const g = grownTo(MAX_PLAYABLE_ERA);
    g.player.growth = g.player.era.growthNeeded;
    g.openSummit();
    expect(g.state).toBe('summit');
    g.stay();
    expect(g.state).toBe('playing');
    g.openSummit();
    g.lookBack();
    expect(g.state).toBe('descent');
    expect(g.descent!.full).toBe(true);
    expect(settle(g)).toEqual([10, 9, 8, 7, 6, 5, 4, 3, 2, 1]);
    const r = g.progress.data.records;
    expect(r.completed).toBe(1);
    expect(r.deaths).toEqual({});
  });
  it('the clock runs back smoothly from one age to the next', () => {
    const g = grownTo(4);
    kill(g);
    g.beginDescent();
    let last = 0;
    for (let i = 0; i < 60 * 30 && !g.descent!.settled; i++) { const m = g.descent!.mya; expect(m).toBeGreaterThanOrEqual(last - 1e-6); last = m; g.update(1 / 60, still); }
    expect(fmtAgo(last)).toBe('3.8 billion years ago');
    expect(fmtAgo(365)).toBe('365 million years ago');
  });
  it('lives saved before the lineage was recorded still find their way home', () => {
    const g = grownTo(5);
    const s = snapshot(g);
    delete s.player.history;
    const old = new Game();
    old.newRun();
    restoreInto(old, s);
    expect(stopsOf(old.player.history).map((x) => x.era)).toEqual([5, 1, 1]);
  });
});

describe('Era IX: from giant to giant', () => {
  const still = { mx: 0, my: 0, burst: false, abilities: {} };
  const winter = () => {
    const g = new Game();
    g.viewR = ERAS[8].minR * 24;
    g.newRun();
    for (let e = 2; e <= 9; e++) { g.state = 'leap'; g.pendingLeapForm = formFor(e, 'opportunist'); g.confirmLeap(); }
    g.evolveSnoozeDna = 1e9;
    return g;
  };
  const live = (g: Game, seconds: number, each?: () => void) => { for (let i = 0; i < seconds * 30; i++) { g.player.hp = g.player.maxHp; g.player.energy = g.player.maxEnergy; g.update(1 / 30, still); each?.(); g.events.length = 0; } };

  it('there is always a giant out there, it can be walked to, and its scent is known', () => {
    for (let n = 0; n < 6; n++) {
      const g = winter();
      live(g, 2);
      expect(g.scent?.sp.carrion).toBe(true);
      if (g.env.isLand(g.player.x, g.player.y)) expect(g.world.walkable(g.scent!.x, g.scent!.y)).toBe(true);
    }
  });
  it('a giant pays as it is stripped, and pays more than an era of grazing did', () => {
    const g = winter();
    live(g, 2);
    const o = g.scent!, p = g.player, before = p.dnaTotal, grown = p.growth;
    const paid: number[] = [];
    live(g, 24, () => { p.x = o.x - o.r; p.y = o.y; for (const h of g.world.organisms) if (h.sp?.category === 'predator') h.alive = false; for (const e of g.events) if (e.type === 'scavenge' && e.dna) paid.push(e.dna); });
    expect(paid).toEqual([30, 30, 30, 30]);
    expect(p.dnaTotal - before).toBeGreaterThanOrEqual(120);
    expect(p.growth - grown).toBeGreaterThan(p.era.growthNeeded * 0.05);
  });
  it('an opened giant brings a hunter', () => {
    const g = winter();
    live(g, 2);
    for (const h of g.world.organisms) if (h.sp?.category === 'predator') h.alive = false;
    const o = g.scent!;
    g.player.x = o.x - o.r * 3; g.player.y = o.y;
    o.hp = o.maxHp * 0.5;
    live(g, 4);
    const near = () => Math.min(...g.world.organisms.filter((h) => h.alive && h.sp.category === 'predator' && h.sp.habitat !== 'water').map((h) => Math.hypot(h.x - o.x, h.y - o.y)));
    expect(near()).toBeLessThan(Infinity);
  });
});

describe('fossils of past lives', () => {
  const still = { mx: 0, my: 0, burst: false, abilities: {} };
  const past = (run: number, era: number, found = false): Fossil => ({ run, era, form: formFor(era, 'opportunist').id, traits: { cilia: 1 }, fate: 'Nothing left to burn.', time: 60, found });
  const begin = (fossils: Fossil[], runs = 9) => { const g = new Game(); g.progress.data.fossils = fossils; g.progress.data.records.runs = runs; g.viewR = 260; g.newRun(); g.evolveSnoozeDna = 1e9; return g; };
  const wait = (g: Game, seconds: number) => { for (let i = 0; i < seconds * 30; i++) { g.player.energy = g.player.maxEnergy; g.player.hp = g.player.maxHp; g.update(1 / 30, still); } };

  it('every life that changed is laid down with its body and its end; one that never changed leaves nothing', () => {
    const g = begin([], 0);
    g.player.addTrait('cilia');
    g.damage(1e9, 'predator', SPECIES_BY_ID.shark); g.update(1 / 60, still);
    g.beginDescent();
    expect(g.progress.data.fossils).toMatchObject([{ run: 1, era: 1, form: g.ended!.player.form.id, traits: { cilia: 1 }, fate: g.ended!.run.causeDetail }]);
    const h = begin([], 0);
    h.damage(1e9, 'predator', SPECIES_BY_ID.shark); h.update(1 / 60, still);
    h.beginDescent();
    expect(h.progress.data.fossils ?? []).toHaveLength(0);
  });
  it('a first life, and a save from before fossils, find an empty rock', () => {
    const g = begin([], 0);
    wait(g, 45);
    expect(g.fossil).toBeNull();
    const store: Record<string, string> = { 'primordia.save.v1': JSON.stringify({ v: 1, records: { runs: 3 } }) };
    const p = new Progress({ getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v; } } as KV);
    expect(buried(p.data.fossils, 5)).toBeNull();
    p.bury({ era: 1, form: 'protocell', traits: {}, fate: '', time: 1 });
    expect(JSON.parse(store['primordia.save.v1']).fossils).toHaveLength(1);
  });
  it('the rock gives back the furthest life not yet found; cells only while life is small', () => {
    const l = [past(1, 2), past(2, 4), past(3, 4), past(4, 7), past(5, 5, true)];
    expect(buried(l, 1)).toBeNull();
    expect(buried(l, 3)!.run).toBe(1);
    expect(buried(l, 6)!.run).toBe(3);
    expect(buried(l, 10)!.run).toBe(4);
    expect(buried([past(1, 2)], 8)).toBeNull();
    expect(buried([{ ...past(1, 2), form: 'nonsense' }, null as unknown as Fossil], 2)).toBeNull();
  });
  it('the rock keeps only so much, and wears away what was found first', () => {
    let l: Fossil[] = [past(0, 3), past(1, 3, true)];
    for (let i = 2; i < 40; i++) l = layDown(l, past(i, 3));
    expect(l).toHaveLength(14);
    expect(l.some((f) => f.found)).toBe(false);
    expect(l[13].run).toBe(39);
  });
  it('lies out of sight ahead, follows a wanderer, and is uncovered once by staying beside it', () => {
    const g = begin([past(7, 1)]);
    wait(g, 34);
    expect(g.fossil).toBeNull();
    wait(g, 6);
    const s = g.fossil!, p = g.player;
    expect(Math.hypot(s.x - p.x, s.y - p.y)).toBeGreaterThan(g.viewR);
    s.x = p.x + g.viewR * 3;
    wait(g, 0.1);
    expect(Math.hypot(s.x - p.x, s.y - p.y)).toBeLessThan(g.viewR * 1.7);
    const dna = p.dna;
    g.events.length = 0;
    for (let i = 0; i < 30 * 4; i++) { p.x = s.x - s.r; p.y = s.y; p.energy = p.maxEnergy; p.hp = p.maxHp; g.update(1 / 30, still); }
    const e = g.events.filter((q) => q.type === 'fossil');
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({ ago: 'Three lives ago' });
    expect(p.dna).toBeGreaterThanOrEqual(dna + 5);
    expect(g.progress.data.fossils![0].found).toBe(true);
    wait(g, 60);
    expect(g.events.filter((q) => q.type === 'fossil')).toHaveLength(1);
  });
  it('reads as time spent, not as a number', () => {
    expect(livesAgo(past(4, 1), 5)).toBe('Your last life');
    expect(livesAgo(past(4, 1), 6)).toBe('Two lives ago');
    expect(livesAgo(past(4, 1), 30)).toBe('26 lives ago');
  });
});
