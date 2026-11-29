import { clamp, mixHex, TAU } from '../engine/math';
import { baseLook, type Look } from '../render/look';
import { ARCHETYPE_PALETTE, BASE_PALETTE, ERAS, FORM_GIFTS, formFor, LAND_BASE, LAND_PALETTE, WATER_BASE, WATER_PALETTE, type EraDef, type FormDef } from './eras';
import { archetypeWeights, deriveStats, dominantArchetype, TRAIT_BY_ID, type AbilityId, type Archetype, type Stats, type TraitLevels } from './traits';

export interface Satellite { a: number; alive: boolean; regrow: number; x: number; y: number }

export class Player {
  x = 0; y = 0; vx = 0; vy = 0;
  r = 10; targetR = 10;
  angle = -Math.PI / 2;
  energy = 100; hp = 100;
  traits: TraitLevels = {};
  traitOrder: string[] = [];
  /** mutations gained during the current era (weights the next leap's form) */
  recentTraits: TraitLevels = {};
  stillT = 0;
  /** 0..1 air held while out of water */
  breath = 1;
  onLand = false;
  eggsUsed = 0;
  landT = 0;
  stats: Stats = deriveStats({});
  eraIndex = 1;
  form: FormDef = formFor(1, 'opportunist');
  archetype: Archetype = 'opportunist';
  look: Look = baseLook({});
  dna = 0;
  dnaTotal = 0;
  growth = 0;
  alive = true;

  burstT = 0; burstCd = 0;
  cooldowns: Record<AbilityId, number> = { engulf: 0, harden: 0, pulse: 0, toxin: 0, strike: 0, ink: 0, tongue: 0, roar: 0, burrow: 0 };
  /** dug in (Era IX): seconds left underground */
  burrowT = 0;
  /** 0..1 up in the trees (Era X climbing) */
  climbK = 0;
  /** feeding on a carcass this frame (drives the tearing animation) */
  scavengeT = 0;
  engulfT = 0; hardenT = 0; pulseT = -1; strikeT = 0; hiddenT = 0;
  hurtT = 0; sinceHurt = 99; eatPulse = 0; growPulse = 0; transformT = -1;
  spinyCd = 0; heatT = 0;
  satellites: Satellite[] = [];
  /** this life's evolutionary history: the form at each era and the mutations gained in it */
  history: { era: number; formId: string; traits: string[] }[] = [];
  /** visible tentacle trail history */
  trail: { x: number; y: number }[] = [];

  get era(): EraDef { return ERAS[this.eraIndex - 1]; }
  /** lineage direction for the next leap, favouring recent choices */
  get leapArchetype(): Archetype { return dominantArchetype(this.traits, this.recentTraits); }

  get maxEnergy() { return 100 * this.stats.maxEnergy; }
  get maxHp() { return 100 * this.stats.maxHp; }
  get mutationCount() { return Object.values(this.traits).reduce((a, b) => a + b, 0); }

  reset(x: number, y: number) {
    this.x = x; this.y = y; this.vx = 0; this.vy = 0;
    this.traits = {}; this.traitOrder = []; this.recentTraits = {}; this.stillT = 0; this.breath = 1; this.onLand = false; this.eggsUsed = 0; this.landT = 0;
    this.eraIndex = 1;
    this.r = this.targetR = ERAS[0].minR;
    this.growth = 0; this.dna = 0; this.dnaTotal = 0;
    this.alive = true;
    this.burstT = 0; this.burstCd = 0;
    this.cooldowns = { engulf: 0, harden: 0, pulse: 0, toxin: 0, strike: 0, ink: 0, tongue: 0, roar: 0, burrow: 0 };
    this.burrowT = 0; this.climbK = 0; this.scavengeT = 0;
    this.engulfT = 0; this.hardenT = 0; this.pulseT = -1; this.strikeT = 0; this.hiddenT = 0;
    this.hurtT = 0; this.sinceHurt = 99; this.eatPulse = 0; this.growPulse = 0; this.transformT = -1;
    this.trail = [];
    this.form = formFor(1, 'opportunist');
    this.history = [{ era: 1, formId: this.form.id, traits: [] }];
    this.refresh();
    this.energy = this.maxEnergy * 0.8;
    this.hp = this.maxHp;
  }

  addTrait(id: string) {
    const lv = (this.traits[id] || 0) + 1;
    this.traits[id] = lv;
    this.recentTraits[id] = (this.recentTraits[id] || 0) + 1;
    if (!this.traitOrder.includes(id)) this.traitOrder.push(id);
    if (this.history.length) this.history[this.history.length - 1].traits.push(id);
    const prevMaxE = this.maxEnergy, prevMaxH = this.maxHp;
    this.refresh();
    // keep ratios when max values change
    this.energy = this.energy * (this.maxEnergy / prevMaxE);
    this.hp = this.hp * (this.maxHp / prevMaxH);
    this.transformT = 0;
    return lv;
  }

  /** Recompute stats + visual look from traits / era / archetype. */
  refresh() {
    this.stats = deriveStats(this.traits, this.eraIndex);
    // the body plan chosen at the last leap carries an inherited gift
    if (this.eraIndex > 1 && this.form.archetype) FORM_GIFTS[this.form.archetype].apply(this.stats, this.eraIndex);
    this.archetype = dominantArchetype(this.traits);
    this.look = buildPlayerLook(this.traits, this.eraIndex, this.form);
    const n = this.stats.satellites;
    while (this.satellites.length < n) this.satellites.push({ a: (this.satellites.length / Math.max(1, n)) * TAU, alive: true, regrow: 0, x: this.x, y: this.y });
    this.satellites.length = n;
    this.satellites.forEach((s, i) => (s.a = (i / Math.max(1, n)) * TAU));
  }

  /** Era progress 0..1 */
  get growthFrac() { return clamp(this.growth / this.era.growthNeeded, 0, 1); }

  updateSize(dt: number) {
    const e = this.era;
    this.targetR = (e.minR + (e.maxR - e.minR) * Math.sqrt(this.growthFrac)) * this.stats.sizeK;
    const prev = this.r;
    this.r += (this.targetR - this.r) * Math.min(1, dt * 2.5);
    if (Math.floor(this.r) > Math.floor(prev)) this.growPulse = 1;
  }

  get maxSpeed() {
    // absolute speed scales with body size so on-screen feel stays consistent across eras
    const scale = Math.pow(this.r / 10, 0.78);
    let s = 118 * this.stats.speed * scale;
    if (this.hardenT > 0) s *= 0.5;
    if (this.burrowT > 0) s *= 0.12;
    return s;
  }

  get canSeeThreatRatio() { return Math.max(this.stats.eatRatio, this.engulfT > 0 ? this.stats.engulfRatio : 0, this.strikeT > 0 ? this.stats.strikeRatio : 0); }
}

export function buildPlayerLook(traits: TraitLevels, eraIndex: number, form: FormDef): Look {
  // colour shifts toward the dominant strategy as mutations accumulate
  const w = archetypeWeights(traits);
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  // from Era VI the lineage lives in air: hide and earth colours rather than a lit membrane
  const land = eraIndex >= 6;
  const fishy = eraIndex === 5;
  const base = land ? LAND_BASE : fishy ? WATER_BASE : BASE_PALETTE;
  let membrane = base.membrane, inner = base.inner, glow = base.glow;
  if (total > 0) {
    const strength = clamp(0.25 + total * 0.07 + (eraIndex - 1) * 0.25, 0, land || fishy ? 0.75 : 0.85);
    for (const k of Object.keys(w) as Archetype[]) {
      const t = (w[k] / total) * strength;
      if (t <= 0) continue;
      const pal = (land ? LAND_PALETTE : fishy ? WATER_PALETTE : ARCHETYPE_PALETTE)[k];
      membrane = mixHex(membrane, pal.membrane, t);
      inner = mixHex(inner, pal.inner, t);
      glow = mixHex(glow, pal.glow, t);
    }
  }
  const l = baseLook({ membrane, inner, glow, wobble: 0.05, nucleus: eraIndex >= 2 ? '#fff4d6' : null, nucleoid: eraIndex < 2, glowStrength: 1.15 });
  form.shape(l);
  for (const id of Object.keys(traits)) {
    const t = TRAIT_BY_ID[id];
    if (t && traits[id] > 0) t.look(l, traits[id]);
  }
  // older invertebrate structures are re-expressed in a backboned body
  if (l.vertebrate) {
    if (l.carapace) { l.carapace = false; l.headArmor = true; l.scales = true; }
    if (l.claws) { l.jaw = Math.max(l.jaw || 0, 2); l.claws = 0; }
    l.receptors = 0;
  }
  // a mammal grows hair, not scales or feathers; the reptile sails, plates and crests of its ancestors do not carry over
  if (l.mammal) {
    l.fur = Math.max(l.fur || 0, l.feathers ? Math.min(2, l.feathers) : 0, 1);
    l.feathers = 0; l.scales = false; l.mottled = false; l.airSac = false; l.eggs = false;
    l.sail = 0; l.backPlates = 0; l.crest = false; l.sickle = false; l.wings = false; l.frill = false; l.biped = false;
    l.tailSpikes = false;
  }
  // a turtle's armour is its shell; a bird's is its lightness
  if (l.shell) { l.osteoderms = false; l.backPlates = 0; l.sail = 0; l.frill = false; l.crest = false; }
  if (l.beak && l.biped) { l.backPlates = 0; l.sail = 0; l.osteoderms = false; l.tailClub = false; l.tailSpikes = false; l.horns = 0; l.frill = false; l.serrated = false; l.jaw = 0; }
  return l;
}
