import type { Look } from '../render/look';

/**
 * Data-driven mutation system. Each trait modifies derived Stats (mechanics)
 * AND the organism Look (visuals) at every level, so evolution is always
 * both visible and functional.
 */
export type AbilityId = 'engulf' | 'harden' | 'pulse' | 'toxin' | 'strike' | 'ink' | 'tongue' | 'roar' | 'burrow';
export type Archetype = 'predator' | 'defender' | 'opportunist' | 'phototroph';
export type TraitCategory = 'Locomotion' | 'Feeding' | 'Defense' | 'Senses' | 'Metabolism' | 'Colonial';

export interface Stats {
  speed: number;
  accel: number;
  drag: number;
  eatRatio: number;
  engulfRatio: number;
  magnet: number;
  damageTaken: number;
  spinyImmune: boolean;
  shellBreaker: boolean;
  toxicImmune: boolean;
  /** damage multiplier for toxic meals and barbs */
  hazardDamage: number;
  heatResist: number;
  contactDamage: number;
  metabolism: number;
  digestion: number;
  photo: number;
  photoMinLight: number;
  darkPenalty: number;
  sense: number;
  vision: number;
  thicketImmune: boolean;
  currentResist: number;
  burstPower: number;
  burstCost: number;
  maxEnergy: number;
  maxHp: number;
  regen: number;
  satellites: number;
  tentacles: number;
  lure: number;
  predatorDeter: number;
  detectability: number;
  /** predator wind-up multiplier against you (more time to react) */
  reaction: number;
  /** nutrient energy multiplier */
  nutrientMult: number;
  /** Harden duration multiplier */
  hardenMult: number;
  /** turn responsiveness multiplier */
  turn: number;
  /** largest prey (relative size) a Strike can seize */
  strikeRatio: number;
  /** strike damage multiplier against things too big to swallow */
  strikeDamage: number;
  /** 0..1: how well you vanish when holding still */
  stealth: number;
  /** speed multiplier on dry land (fish flop, legs walk) */
  landSpeed: number;
  /** breath lost per second out of water (fraction of full) */
  breathDrain: number;
  /** extra lives from an amniotic clutch */
  extraLives: number;
  /** energy per second basking in sunlight on land */
  bask: number;
  /** ── Era IX/X ── */
  /** 0..1 how well the body holds its heat in the impact winter (negative: the cold bites harder) */
  insulation: number;
  /** feeding rate on carrion (fallen giants) */
  scavenge: number;
  /** Burrow duration multiplier; `burrowFeed`: dig up roots and grubs while dug in */
  burrowMult: number;
  burrowFeed: boolean;
  /** 0..1 metabolic drain saved while holding still; `hibernate`: heal while resting even when hungry */
  torpor: number;
  hibernate: boolean;
  /** body size multiplier for the era (miniaturisation) */
  sizeK: number;
  /** starvation damage multiplier */
  starveK: number;
  /** share of the energy cost of moving that is saved (endurance running) */
  runEfficiency: number;
  /** 0: none; 1+: climbs in forest (hidden from ground hunters, finds fruit); value = fruit multiplier */
  climb: number;
  /** DNA gain multiplier (cognition) */
  dnaMult: number;
  /** extra evolution offers shown */
  extraOffers: number;
  abilities: AbilityId[];
}

export const baseStats = (): Stats => ({
  speed: 1,
  accel: 1,
  drag: 2.6,
  eatRatio: 0.9,
  engulfRatio: 0,
  magnet: 1.6,
  damageTaken: 1,
  spinyImmune: false,
  shellBreaker: false,
  toxicImmune: false,
  hazardDamage: 1,
  heatResist: 0,
  contactDamage: 0,
  metabolism: 1,
  digestion: 1,
  photo: 0,
  photoMinLight: 0.2,
  darkPenalty: 1,
  sense: 0,
  vision: 0,
  thicketImmune: false,
  currentResist: 0,
  burstPower: 1,
  burstCost: 1,
  maxEnergy: 1,
  maxHp: 1,
  regen: 1,
  satellites: 0,
  tentacles: 0,
  lure: 0,
  predatorDeter: 0,
  detectability: 1,
  reaction: 1,
  nutrientMult: 1,
  hardenMult: 1,
  turn: 1,
  strikeRatio: 1.35,
  strikeDamage: 1,
  stealth: 0,
  landSpeed: 0.42,
  breathDrain: 0.1,
  extraLives: 0,
  bask: 0,
  insulation: 0,
  scavenge: 1,
  burrowMult: 1,
  burrowFeed: false,
  torpor: 0,
  hibernate: false,
  sizeK: 1,
  starveK: 1,
  runEfficiency: 0,
  climb: 0,
  dnaMult: 1,
  extraOffers: 0,
  abilities: [],
});

export interface TraitLevel {
  name: string;
  cost: number;
  pros: string[];
  cons: string[];
}

export interface TraitDef {
  id: string;
  name: string;
  icon: string;
  category: TraitCategory;
  era: number;
  bio: string;
  levels: TraitLevel[];
  requires?: string[];
  /** the other side of a fork: once one of these is grown, this can never be */
  excludes?: string[];
  archetype: Partial<Record<Archetype, number>>;
  ability?: AbilityId;
  /** a big-bodied specialisation: costly to keep alive through the impact winter (Era IX) */
  specialized?: boolean;
  apply: (s: Stats, level: number) => void;
  look: (l: Look, level: number) => void;
}

const T = (d: TraitDef) => d;

export const TRAITS: TraitDef[] = [
  T({
    id: 'flagellum', name: 'Flagellum', icon: '〰', category: 'Locomotion', era: 1,
    bio: 'A whip-like protein filament spun by a rotary motor in the membrane — the fastest engine in the microscopic world.',
    excludes: ['cilia'],
    levels: [
      { name: 'Flagellum', cost: 14, pros: ['+40% top speed', 'Burst travels much farther', 'Glides with momentum'], cons: ['+15% metabolism', 'Wider turns'] },
      { name: 'Twin Flagella', cost: 34, pros: ['+25% more top speed', 'Burst cost −20%'], cons: ['+10% metabolism'] },
    ],
    archetype: { predator: 2, opportunist: 0.5 },
    apply: (s, lv) => {
      s.speed *= 1.4; s.burstPower *= 1.6; s.drag *= 0.7; s.accel *= 0.88; s.metabolism *= 1.15;
      if (lv >= 2) { s.speed *= 1.25; s.burstCost *= 0.8; s.metabolism *= 1.1; }
    },
    look: (l, lv) => { l.flagella = lv; l.flagLen = 2.1; l.elong += 0.18; l.taper += 0.2; },
  }),
  T({
    id: 'cilia', name: 'Cilia', icon: '≋', category: 'Locomotion', era: 1,
    bio: 'Thousands of tiny hairs beating in coordinated waves. Precise, agile and unbothered by tangled surroundings.',
    excludes: ['flagellum'],
    levels: [
      { name: 'Cilia', cost: 14, pros: ['Sharp, precise turning', 'Ignores Biofilm Thicket drag', 'Resists currents'], cons: ['−8% top speed'] },
      { name: 'Dense Ciliation', cost: 30, pros: ['Sweeps nutrients from 35% farther', 'Even quicker acceleration'], cons: ['+6% metabolism'] },
    ],
    archetype: { opportunist: 2, defender: 0.3 },
    apply: (s, lv) => {
      s.accel *= 1.7; s.drag *= 1.7; s.speed *= 0.92; s.thicketImmune = true; s.currentResist = Math.max(s.currentResist, 0.7);
      if (lv >= 2) { s.magnet *= 1.35; s.accel *= 1.2; s.metabolism *= 1.06; }
    },
    look: (l, lv) => { l.cilia = lv >= 2 ? 1 : 0.65; },
  }),
  T({
    id: 'pseudopods', name: 'Pseudopods', icon: '❋', category: 'Feeding', era: 1,
    bio: 'Flowing extensions of cytoplasm that reach out and fold around food — phagocytosis, the origin of eating.',
    excludes: ['photosynthesis'],
    levels: [
      { name: 'Pseudopods', cost: 17, pros: ['ENGULF ability: lunge and swallow prey up to 30% larger than you', 'Engulf cracks shells and ignores spines', 'Pulls nutrients from 50% farther'], cons: ['−12% top speed'] },
      { name: 'Phagocytic Lobes', cost: 38, pros: ['Engulf prey up to 45% larger', 'Engulf recharges faster', '+15% food energy'], cons: ['−6% top speed'] },
    ],
    archetype: { predator: 1.5, opportunist: 1 },
    ability: 'engulf',
    apply: (s, lv) => {
      s.engulfRatio = lv >= 2 ? 1.45 : 1.3; s.magnet *= 1.5; s.speed *= 0.88; s.abilities.push('engulf');
      if (lv >= 2) { s.speed *= 0.94; s.digestion *= 1.15; }
    },
    look: (l, lv) => { l.lobes = Math.max(l.lobes, lv >= 2 ? 6 : 4); l.lobeAmp = Math.max(l.lobeAmp, lv >= 2 ? 0.26 : 0.18); l.wobble += 0.03; },
  }),
  T({
    id: 'membrane', name: 'Protective Membrane', icon: '◎', category: 'Defense', era: 1,
    bio: 'A reinforced double membrane with a stiff protein cortex. Bites glance off, toxins and heat struggle to get through.',
    excludes: ['sensory'],
    levels: [
      { name: 'Protective Membrane', cost: 15, pros: ['−40% damage taken', 'Safe contact with spiny cells', 'Resists vent heat', 'HARDEN ability: brief near-invulnerability'], cons: ['−15% top speed', 'Slower acceleration'] },
      { name: 'Pellicle Plates', cost: 34, pros: ['−60% damage taken in total', '+30% integrity', 'Immune to toxic prey'], cons: ['−10% more top speed'] },
    ],
    archetype: { defender: 2.5 },
    ability: 'harden',
    apply: (s, lv) => {
      s.damageTaken *= 0.6; s.spinyImmune = true; s.heatResist = Math.max(s.heatResist, 0.6); s.speed *= 0.85; s.accel *= 0.85; s.abilities.push('harden');
      if (lv >= 2) { s.damageTaken *= 0.66; s.maxHp *= 1.3; s.toxicImmune = true; s.speed *= 0.9; }
    },
    look: (l, lv) => { l.plates = Math.max(l.plates || 0, lv); },
  }),
  T({
    id: 'photosynthesis', name: 'Photosynthesis', icon: '☀', category: 'Metabolism', era: 1,
    bio: 'Captured cyanobacteria become chloroplasts, turning sunlight into sugar. Why hunt when you can bask?',
    excludes: ['pseudopods'],
    levels: [
      { name: 'Chloroplasts', cost: 17, pros: ['Generates energy in light', 'Barely needs to eat in the Shallows'], cons: ['Prey yields −25% energy', 'Burns energy faster in darkness'] },
      { name: 'Chloroplast Arrays', cost: 32, pros: ['+80% photosynthesis', 'Works in dimmer light'], cons: ['−5% top speed'] },
    ],
    archetype: { phototroph: 3 },
    apply: (s, lv) => {
      s.photo += lv >= 2 ? 4.3 : 2.4; s.digestion *= 0.75; s.darkPenalty *= 1.3;
      if (lv >= 2) { s.photoMinLight = 0.12; s.speed *= 0.95; }
    },
    look: (l, lv) => { l.chloro = (l.chloro || 0) + (lv >= 2 ? 9 : 5); },
  }),
  T({
    id: 'sensory', name: 'Sensory Receptors', icon: '◉', category: 'Senses', era: 1,
    bio: 'Chemoreceptors taste the water and a pigmented eyespot reads the light. The world becomes legible.',
    excludes: ['membrane'],
    levels: [
      { name: 'Chemoreceptors', cost: 15, pros: ['Shows direction of nearby threats', 'Tastes danger: toxins and barbs hurt 60% less', 'Reveals rare organisms at range', 'PULSE ability: reveal & stun small life'], cons: ['+8% metabolism'] },
      { name: 'Eyespot', cost: 28, pros: ['See much farther in the Abyssal Dark', 'Detection range +50%'], cons: ['+5% metabolism'] },
    ],
    archetype: { predator: 1, opportunist: 1 },
    ability: 'pulse',
    apply: (s, lv) => {
      s.sense = lv >= 2 ? 30 : 20; s.hazardDamage *= 0.4; s.magnet *= 1.15; s.metabolism *= 1.08; s.abilities.push('pulse');
      if (lv >= 2) { s.vision += 0.55; s.metabolism *= 1.05; }
    },
    look: (l, lv) => { l.receptors = 3; l.eyespot = lv >= 2; },
  }),

  // ───────────── ERA II ─────────────
  T({
    id: 'toxin', name: 'Toxicysts', icon: '☣', category: 'Defense', era: 2,
    bio: 'Vesicles packed with paralytic toxin, ready to be fired into the water around you.',
    levels: [
      { name: 'Toxicysts', cost: 40, pros: ['TOXIN ability: a cloud that poisons and scatters everything nearby', 'Predators hesitate to attack you'], cons: ['+12% metabolism'] },
    ],
    archetype: { predator: 1.5, defender: 1 },
    ability: 'toxin',
    apply: (s) => { s.abilities.push('toxin'); s.predatorDeter = Math.max(s.predatorDeter, 0.35); s.metabolism *= 1.12; },
    look: (l) => { l.vesicles = (l.vesicles || 0) + 8; l.vesicleColor = '#c77dff'; },
  }),
  T({
    id: 'spines', name: 'Silica Spicules', icon: '✳', category: 'Defense', era: 2,
    bio: 'Needles of glass grow outward through the membrane. Anything that bites you regrets it.',
    levels: [
      { name: 'Silica Spicules', cost: 42, pros: ['Attackers take heavy damage and recoil', 'Most predators avoid you', 'Crush shelled prey'], cons: ['−8% top speed', 'Nutrients harder to sweep up'] },
    ],
    archetype: { defender: 2 },
    apply: (s) => { s.contactDamage = 40; s.predatorDeter = Math.max(s.predatorDeter, 0.55); s.speed *= 0.92; s.magnet *= 0.7; s.shellBreaker = true; },
    look: (l) => { l.spikes = 16; l.spikeLen = 0.5; },
  }),
  T({
    id: 'mitochondria', name: 'Mitochondria', icon: '⬭', category: 'Metabolism', era: 2,
    bio: 'An ancient bacterium swallowed and never digested. Now it burns oxygen to power you.',
    levels: [
      { name: 'Endosymbiont', cost: 38, pros: ['+40% max energy', 'Burst costs −40%', '−10% metabolism'], cons: ['Photosynthesis −30%'] },
      { name: 'Cristae Folding', cost: 60, pros: ['+20% max energy', '+20% top speed in bursts'], cons: ['+4% metabolism'] },
    ],
    archetype: { opportunist: 1.5, predator: 0.6 },
    apply: (s, lv) => {
      s.maxEnergy *= 1.4; s.burstCost *= 0.6; s.metabolism *= 0.9; s.photo *= 0.7;
      if (lv >= 2) { s.maxEnergy *= 1.2; s.burstPower *= 1.2; s.metabolism *= 1.04; }
    },
    look: (l, lv) => { l.mito = (l.mito || 0) + (lv >= 2 ? 7 : 4); },
  }),
  T({
    id: 'gullet', name: 'Oral Groove', icon: '◖', category: 'Feeding', era: 2,
    bio: 'A permanent ciliated mouth funnels food straight into digestive vacuoles.',
    requires: ['cilia'],
    levels: [
      { name: 'Oral Groove', cost: 40, pros: ['Eat prey up to your own size', '+30% food energy', 'Nutrients pulled in faster'], cons: ['Requires Cilia', '+5% metabolism'] },
    ],
    archetype: { opportunist: 2 },
    apply: (s) => { s.eatRatio = Math.max(s.eatRatio, 1.0); s.digestion *= 1.3; s.magnet *= 1.2; s.metabolism *= 1.05; },
    look: (l) => { l.groove = true; l.slipper = Math.max(l.slipper, 0.22); l.elong += 0.15; },
  }),
  T({
    id: 'vacuole', name: 'Contractile Vacuole', icon: '✲', category: 'Defense', era: 2,
    bio: 'A pulsing pump that expels excess water and heat, keeping the cell intact under stress.',
    levels: [
      { name: 'Contractile Vacuole', cost: 34, pros: ['Integrity regenerates 2.2× faster', 'Strong vent-heat resistance'], cons: ['+5% metabolism'] },
    ],
    archetype: { defender: 1, phototroph: 0.5 },
    apply: (s) => { s.regen *= 2.2; s.heatResist = Math.max(s.heatResist, 0.85); s.metabolism *= 1.05; },
    look: (l) => { l.vacuole = true; },
  }),

  // ───────────── ERA III ─────────────
  T({
    id: 'colony', name: 'Colonial Bonding', icon: '⁂', category: 'Colonial', era: 3,
    bio: 'Daughter cells stay attached after division. A body of many begins — the first step to multicellular life.',
    levels: [
      { name: 'Bonded Daughters', cost: 105, pros: ['2 satellite cells orbit you', 'Each absorbs one bite, then regrows', 'They gather nutrients'], cons: ['−6% top speed', '+8% metabolism'] },
      { name: 'Cell Cluster', cost: 140, pros: ['+2 more satellites'], cons: ['−6% top speed', '+8% metabolism'] },
      { name: 'True Colony', cost: 180, pros: ['+2 more satellites', '+20% integrity'], cons: ['−6% top speed', '+8% metabolism'] },
    ],
    archetype: { defender: 1, opportunist: 1, phototroph: 0.5 },
    apply: (s, lv) => { s.satellites = 2 * lv; s.speed *= Math.pow(0.94, lv); s.metabolism *= Math.pow(1.08, lv); if (lv >= 3) s.maxHp *= 1.2; },
    look: () => {},
  }),
  T({
    id: 'tentacles', name: 'Stinging Tentacles', icon: '⫛', category: 'Feeding', era: 3,
    bio: 'Trailing filaments lined with harpoon-like cnidocytes. Prey that brushes them is stunned and reeled in.',
    levels: [
      { name: 'Stinging Tentacles', cost: 120, pros: ['Tentacles stun and reel in smaller prey automatically'], cons: ['−10% top speed'] },
    ],
    archetype: { predator: 2 },
    apply: (s) => { s.tentacles = 5; s.speed *= 0.9; },
    look: (l) => { l.tentacles = 5; },
  }),
  T({
    id: 'lure', name: 'Bioluminescent Lure', icon: '✦', category: 'Senses', era: 3,
    bio: 'Glowing photophores pulse a hypnotic rhythm. Small creatures can\'t resist swimming closer.',
    levels: [
      { name: 'Bioluminescent Lure', cost: 110, pros: ['Draws small prey toward you', 'Lights up the darkness around you'], cons: ['Predators notice you from 50% farther'] },
    ],
    archetype: { predator: 1, phototroph: 1 },
    apply: (s) => { s.lure = 14; s.vision += 0.35; s.detectability *= 1.5; },
    look: (l) => { l.lure = 4; l.glowStrength = (l.glowStrength || 1) + 0.6; },
  }),
  T({
    id: 'symbiosis', name: 'Algal Symbiosis', icon: '❀', category: 'Metabolism', era: 3,
    requires: ['photosynthesis'],
    bio: 'Whole algal cells live inside your tissues, trading sugar for shelter.',
    levels: [
      { name: 'Algal Symbiosis', cost: 115, pros: ['Photosynthesis +60% and works in dim light', '+20% max energy'], cons: ['Requires Photosynthesis', '−8% top speed'] },
    ],
    archetype: { phototroph: 2 },
    apply: (s) => { s.photo *= 1.6; s.photoMinLight = 0.05; s.maxEnergy *= 1.2; s.speed *= 0.92; },
    look: (l) => { l.chloro = (l.chloro || 0) + 6; },
  }),
  // ───────────── ERA IV ─────────────
  T({
    id: 'eyes', name: 'Camera Eyes', icon: '◐', category: 'Senses', era: 4,
    bio: 'A lens focuses light onto a cup of photoreceptors. For the first time, a creature can truly see.',
    levels: [
      { name: 'Camera Eyes', cost: 150, pros: ['See far into the Abyssal Dark', 'Shows nearby threats at the screen edge', 'Predators telegraph strikes 60% longer'], cons: ['+8% metabolism'] },
    ],
    archetype: { predator: 1.5, opportunist: 0.5 },
    apply: (s) => { s.vision += 0.9; s.sense = Math.max(s.sense, 34); s.reaction *= 1.6; s.metabolism *= 1.08; },
    look: (l) => { l.eyes = 2; },
  }),
  T({
    id: 'fins', name: 'Paired Fins', icon: '⋎', category: 'Locomotion', era: 4,
    bio: 'Flaps of muscle on each flank — stabilisers, rudders and brakes. Swimming becomes steering.',
    levels: [
      { name: 'Paired Fins', cost: 140, pros: ['+15% top speed', 'Much sharper turning and acceleration'], cons: ['+10% metabolism'] },
      { name: 'Ray Fins', cost: 200, pros: ['+10% more top speed', 'Burst travels farther'], cons: ['+6% metabolism'] },
    ],
    archetype: { opportunist: 1.5, predator: 1 },
    apply: (s, lv) => {
      s.speed *= 1.15; s.accel *= 1.5; s.turn *= 1.6; s.metabolism *= 1.1;
      if (lv >= 2) { s.speed *= 1.1; s.burstPower *= 1.25; s.metabolism *= 1.06; }
    },
    look: (l, lv) => { l.fins = (l.fins || 0) + (lv >= 2 ? 3 : 2); },
  }),
  T({
    id: 'claws', name: 'Raptorial Claws', icon: '❯', category: 'Feeding', era: 4,
    bio: 'Spiny grasping limbs folded beneath the head, ready to snap out and seize.',
    levels: [
      { name: 'Raptorial Claws', cost: 170, pros: ['STRIKE ability: lunge and seize prey up to 35% larger than you', 'Strikes crack shells and wound bigger animals'], cons: ['−8% top speed'] },
    ],
    archetype: { predator: 2.5 },
    ability: 'strike',
    apply: (s) => { s.abilities.push('strike'); s.speed *= 0.92; s.eatRatio = Math.max(s.eatRatio, 0.95); },
    look: (l) => { l.claws = 2; },
  }),
  T({
    id: 'carapace', name: 'Mineral Carapace', icon: '⬢', category: 'Defense', era: 4,
    bio: 'Calcium and chitin harden into a jointed exoskeleton — the first true armour.',
    levels: [
      { name: 'Mineral Carapace', cost: 160, pros: ['−50% damage taken', '+40% integrity', 'Immune to spines', 'Harden lasts much longer'], cons: ['−15% top speed', 'Slower turning'] },
    ],
    archetype: { defender: 3 },
    apply: (s) => { s.damageTaken *= 0.5; s.maxHp *= 1.4; s.spinyImmune = true; s.hardenMult *= 1.8; s.speed *= 0.85; s.turn *= 0.8; },
    look: (l) => { l.carapace = true; },
  }),
  T({
    id: 'lateral', name: 'Lateral Line', icon: '┅', category: 'Senses', era: 4,
    bio: 'A row of pressure-sensing pores along each flank feels every ripple in the water.',
    levels: [
      { name: 'Lateral Line', cost: 140, pros: ['Feel hunters coming from any direction', 'Predators telegraph strikes 50% longer', 'Nutrients sensed from farther'], cons: ['+6% metabolism'] },
    ],
    archetype: { defender: 1, opportunist: 1.5 },
    apply: (s) => { s.sense = Math.max(s.sense, 42); s.reaction *= 1.5; s.magnet *= 1.2; s.metabolism *= 1.06; },
    look: (l) => { l.lateral = true; },
  }),
  T({
    id: 'ink', name: 'Ink Sac', icon: '●', category: 'Defense', era: 4,
    bio: 'A pouch of dark pigment. One squeeze and the water turns to night.',
    levels: [
      { name: 'Ink Sac', cost: 150, pros: ['INK ability: a dark cloud that makes hunters lose you', 'You vanish from predators for a few seconds'], cons: ['+5% metabolism'] },
    ],
    archetype: { defender: 1.5, opportunist: 1 },
    ability: 'ink',
    apply: (s) => { s.abilities.push('ink'); s.metabolism *= 1.05; },
    look: (l) => { l.ink = true; },
  }),
  T({
    id: 'filter', name: 'Filter Gills', icon: '≣', category: 'Feeding', era: 4,
    bio: 'Feathered gills strain food from the water as you swim. The whole sea becomes a meal.',
    levels: [
      { name: 'Filter Gills', cost: 145, pros: ['Sweep nutrients from twice as far', 'Nutrients give +60% energy'], cons: ['Can only swallow smaller prey (−10% size)'] },
    ],
    archetype: { opportunist: 2, phototroph: 1 },
    apply: (s) => { s.magnet *= 2; s.nutrientMult *= 1.6; s.eatRatio *= 0.9; },
    look: (l) => { l.gills = true; },
  }),
  T({
    id: 'fronds', name: 'Sun Fronds', icon: '❦', category: 'Metabolism', era: 4,
    requires: ['photosynthesis'],
    bio: 'Broad living fronds packed with symbiotic algae unfurl from your back.',
    levels: [
      { name: 'Sun Fronds', cost: 160, pros: ['Photosynthesis +80%', '+25% max energy'], cons: ['Requires Photosynthesis', '−10% top speed'] },
    ],
    archetype: { phototroph: 3 },
    apply: (s) => { s.photo *= 1.8; s.maxEnergy *= 1.25; s.speed *= 0.9; },
    look: (l) => { l.fronds = (l.fronds || 0) + 3; },
  }),
  // ───────────── ERA V ─────────────
  T({
    id: 'jaws', name: 'Hinged Jaws', icon: '⋀', category: 'Feeding', era: 5,
    bio: 'Gill arches fold forward into a biting jaw — the single most important invention in vertebrate history.',
    levels: [
      { name: 'Hinged Jaws', cost: 230, pros: ['STRIKE ability (or a stronger one): seize prey up to 50% larger', 'Strikes deal double damage to big animals', '+25% food energy'], cons: ['+8% metabolism'] },
      { name: 'Serrated Teeth', cost: 320, pros: ['Strike seizes prey up to 65% larger', 'Strikes deal triple damage'], cons: ['+6% metabolism'] },
    ],
    archetype: { predator: 2.5 },
    ability: 'strike',
    apply: (s, lv) => {
      if (!s.abilities.includes('strike')) s.abilities.push('strike');
      s.strikeRatio = Math.max(s.strikeRatio, lv >= 2 ? 1.65 : 1.5); s.strikeDamage *= lv >= 2 ? 3 : 2; s.digestion *= 1.25; s.metabolism *= 1.08;
      if (lv >= 2) s.metabolism *= 1.06;
    },
    look: (l, lv) => { l.jaw = Math.max(l.jaw || 0, lv >= 2 ? 2 : 1); },
  }),
  T({
    id: 'electro', name: 'Electroreception', icon: 'ϟ', category: 'Senses', era: 5,
    bio: 'Jelly-filled pores on the snout feel the faint electric hum of every living muscle nearby.',
    levels: [
      { name: 'Electroreception', cost: 220, pros: ['See clearly in total darkness', 'Sense hunters and rare life from very far away', 'Predators telegraph strikes 40% longer'], cons: ['+7% metabolism'] },
    ],
    archetype: { predator: 1.5, opportunist: 1 },
    apply: (s) => { s.vision += 1.2; s.sense = Math.max(s.sense, 60); s.reaction *= 1.4; s.metabolism *= 1.07; },
    look: (l) => { l.electro = true; },
  }),
  T({
    id: 'bladder', name: 'Swim Bladder', icon: '◌', category: 'Metabolism', era: 5,
    bio: 'A gas-filled sac lets you hang weightless in the water instead of fighting to stay level.',
    levels: [
      { name: 'Swim Bladder', cost: 210, pros: ['−25% metabolism', '+10% top speed'], cons: ['Burst costs +30%'] },
    ],
    archetype: { opportunist: 1.5, phototroph: 1.5 },
    apply: (s) => { s.metabolism *= 0.75; s.speed *= 1.1; s.burstCost *= 1.3; },
    look: (l) => { l.vacuole = true; },
  }),
  T({
    id: 'scales', name: 'Bony Scales', icon: '⛆', category: 'Defense', era: 5,
    bio: 'Overlapping plates of enamel-coated bone — light, flexible armour.',
    levels: [
      { name: 'Bony Scales', cost: 220, pros: ['−40% damage taken', 'Attackers take damage when they bite you'], cons: ['−6% top speed'] },
    ],
    archetype: { defender: 2.5 },
    apply: (s) => { s.damageTaken *= 0.6; s.contactDamage = Math.max(s.contactDamage, 30); s.speed *= 0.94; },
    look: (l) => { l.scales = true; },
  }),
  T({
    id: 'lobes', name: 'Lobe Fins', icon: '⫚', category: 'Locomotion', era: 5,
    bio: 'Fins with bones and muscle inside them. You can push off the bottom, brace and turn on the spot.',
    levels: [
      { name: 'Lobe Fins', cost: 230, pros: ['Very sharp turning and acceleration', 'Ignores thickets and currents', '+20% integrity'], cons: ['−8% top speed'] },
    ],
    archetype: { opportunist: 2, defender: 1 },
    apply: (s) => { s.turn *= 1.8; s.accel *= 1.6; s.thicketImmune = true; s.currentResist = 1; s.maxHp *= 1.2; s.speed *= 0.92; },
    look: (l) => { l.lobeFins = true; l.fins = Math.max(l.fins || 0, 4); },
  }),
  T({
    id: 'shoal', name: 'Shoaling Instinct', icon: '⋰', category: 'Colonial', era: 5,
    bio: 'Kin stay close and move as one. There is safety in numbers — and more eyes for food.',
    levels: [
      { name: 'Shoaling Instinct', cost: 240, pros: ['+3 shoal-mates swim with you', 'Each takes a bite for you, then rejoins', 'They gather food'], cons: ['+10% metabolism'] },
    ],
    archetype: { defender: 1.5, opportunist: 1 },
    apply: (s) => { s.satellites += 3; s.metabolism *= 1.1; },
    look: () => {},
  }),
  T({
    id: 'muscle', name: 'Fast-Twitch Muscle', icon: '⟿', category: 'Locomotion', era: 5,
    bio: 'White muscle fibres burn fuel without oxygen for explosive bursts of speed.',
    levels: [
      { name: 'Fast-Twitch Muscle', cost: 220, pros: ['Burst is 60% stronger and 40% cheaper', '+8% top speed'], cons: ['+10% metabolism'] },
    ],
    archetype: { predator: 1.5, opportunist: 0.5 },
    apply: (s) => { s.burstPower *= 1.6; s.burstCost *= 0.6; s.speed *= 1.08; s.metabolism *= 1.1; },
    look: (l) => { l.tailFin = (l.tailFin || 0) + 0.5; },
  }),
  T({
    id: 'camo', name: 'Countershading', icon: '◑', category: 'Defense', era: 5,
    bio: 'Dark above, pale below, broken up by blotches. Hold still and you simply disappear.',
    levels: [
      { name: 'Countershading', cost: 210, pros: ['Hold still to vanish from predators', 'Predators spot you from 40% closer'], cons: ['Halves the pull of a Bioluminescent Lure'] },
    ],
    archetype: { defender: 1.5, phototroph: 1 },
    apply: (s) => { s.stealth = 1; s.detectability *= 0.6; s.lure *= 0.5; },
    look: (l) => { l.mottled = true; },
  }),
  // ───────────── ERA VI ─────────────
  T({
    id: 'lungs', name: 'Primitive Lungs', icon: '♺', category: 'Metabolism', era: 6,
    bio: 'A pouch off the gut, lined with blood vessels, gulps air. The sky becomes breathable.',
    levels: [
      { name: 'Primitive Lungs', cost: 300, pros: ['Hold your breath on land 4× longer'], cons: ['+5% metabolism'] },
      { name: 'Full Lungs', cost: 380, pros: ['Breathe freely on land', '−10% metabolism'], cons: ['None — the sky is yours'] },
    ],
    archetype: { opportunist: 1.5, defender: 1 },
    apply: (s, lv) => { s.breathDrain *= lv >= 2 ? 0 : 0.25; s.metabolism *= lv >= 2 ? 0.9 : 1.05; },
    look: (l, lv) => { l.gills = false; l.airSac = true; if (lv >= 2) l.vacuole = true; },
  }),
  T({
    id: 'limbs', name: 'Weight-Bearing Limbs', icon: '⩚', category: 'Locomotion', era: 6,
    bio: 'Shoulder and hip girdles lock onto the spine. For the first time, a body can lift itself off the ground.',
    levels: [
      { name: 'Weight-Bearing Limbs', cost: 290, pros: ['Walk on land nearly as fast as you swim'], cons: ['−8% speed in water'] },
      { name: 'Five Digits', cost: 360, pros: ['Faster and nimbler on land', 'Sharper turning everywhere'], cons: ['+5% metabolism'] },
    ],
    archetype: { opportunist: 2, predator: 0.5 },
    apply: (s, lv) => { s.landSpeed = Math.max(s.landSpeed, lv >= 2 ? 1.05 : 0.85); s.speed *= 0.92; if (lv >= 2) { s.turn *= 1.4; s.metabolism *= 1.05; } },
    look: (l, lv) => { l.legLen = (l.legLen || 0.6) + (lv >= 2 ? 0.2 : 0.1); },
  }),
  T({
    id: 'skin', name: 'Keratin Skin', icon: '▦', category: 'Defense', era: 6,
    bio: 'A tough, waxy outer skin that keeps water in and teeth out.',
    levels: [
      { name: 'Keratin Skin', cost: 280, pros: ['−40% breath lost on land', '−20% damage taken'], cons: ['−5% top speed'] },
    ],
    archetype: { defender: 2 },
    apply: (s) => { s.breathDrain *= 0.6; s.damageTaken *= 0.8; s.speed *= 0.95; },
    look: (l) => { l.scales = true; },
  }),
  T({
    id: 'egg', name: 'Amniotic Egg', icon: '⬮', category: 'Colonial', era: 6,
    bio: 'An egg with its own private pond inside. Your young no longer need the sea — and neither does your line.',
    levels: [
      { name: 'Amniotic Egg', cost: 360, pros: ['Once per life: when you die, your clutch hatches and your lineage carries on'], cons: ['The hatchling loses some growth'] },
    ],
    archetype: { defender: 1.5, phototroph: 1 },
    apply: (s) => { s.extraLives = 1; },
    look: (l) => { l.eggs = true; },
  }),
  T({
    id: 'ears', name: 'Middle Ear', icon: '◖', category: 'Senses', era: 6,
    bio: 'A gill bone becomes a tiny lever that carries sound through air. You hear footsteps before you see them.',
    levels: [
      { name: 'Middle Ear', cost: 290, pros: ['Sense hunters from very far away', 'Predators telegraph strikes 50% longer'], cons: ['+6% metabolism'] },
    ],
    archetype: { predator: 1, opportunist: 1, defender: 0.5 },
    apply: (s) => { s.sense = Math.max(s.sense, 70); s.reaction *= 1.5; s.metabolism *= 1.06; },
    look: (l) => { l.ears = true; },
  }),
  T({
    id: 'tongue', name: 'Sticky Tongue', icon: '⟼', category: 'Feeding', era: 6,
    bio: 'A long muscular tongue tipped with glue. Small prey is caught before it knows you are there.',
    levels: [
      { name: 'Sticky Tongue', cost: 300, pros: ['TONGUE ability: snatch small prey from a distance'], cons: ['+5% metabolism'] },
    ],
    archetype: { predator: 1.5, opportunist: 1 },
    ability: 'tongue',
    apply: (s) => { s.abilities.push('tongue'); s.metabolism *= 1.05; },
    look: (l) => { l.tongue = true; },
  }),
  T({
    id: 'tailpower', name: 'Muscular Tail', icon: '∿', category: 'Locomotion', era: 6,
    bio: 'A thick tail that sculls through water and props you up on land.',
    levels: [
      { name: 'Muscular Tail', cost: 270, pros: ['+18% top speed in water', 'Burst 30% stronger'], cons: ['Slightly slower on land'] },
    ],
    archetype: { predator: 1.5, defender: 0.5 },
    apply: (s) => { s.speed *= 1.18; s.burstPower *= 1.3; s.landSpeed *= 0.88; },
    look: (l) => { l.tailFin = (l.tailFin || 0) + 0.6; },
  }),
  T({
    id: 'bask', name: 'Sun Basking', icon: '☼', category: 'Metabolism', era: 6,
    bio: 'Cold-blooded and proud of it: soak up the sun on warm rock and let the day feed you.',
    levels: [
      { name: 'Sun Basking', cost: 280, pros: ['Gain energy resting in sunlight on land', '−15% metabolism on land'], cons: ['Sluggish in the cold deep (+15% metabolism in darkness)'] },
    ],
    archetype: { phototroph: 3 },
    excludes: ['warmblood'],
    apply: (s) => { s.bask = 9; s.darkPenalty *= 1.15; },
    look: (l) => { l.mottled = true; },
  }),
  // ───────────── ERA VII ─────────────
  T({
    id: 'sail', name: 'Dorsal Sail', icon: '◭', category: 'Metabolism', era: 7,
    specialized: true,
    bio: 'Long spines along the back grow a web of skin full of blood vessels: a solar panel that warms you at dawn.',
    levels: [
      { name: 'Dorsal Sail', cost: 380, pros: ['Bask in the sun 60% faster', 'Draw a little energy from light anywhere'], cons: ['Easier for hunters to spot (+15%)'] },
      { name: 'Great Sail', cost: 460, pros: ['Bask in the sun twice as fast', '−10% metabolic drain'], cons: ['Easier for hunters to spot (+25%)'] },
    ],
    archetype: { phototroph: 3, defender: 0.5 },
    apply: (s, lv) => { s.bask = Math.max(s.bask, 6) * (lv >= 2 ? 2 : 1.6); s.photo += 0.25; s.detectability *= lv >= 2 ? 1.25 : 1.15; if (lv >= 2) s.metabolism *= 0.9; },
    look: (l, lv) => { l.sail = lv; },
  }),
  T({
    id: 'horns', name: 'Brow Horns', icon: '⋏', category: 'Defense', era: 7,
    specialized: true,
    bio: 'Bony cores sheathed in keratin sprout above the eyes. A charge with these behind it is not something to stand in front of.',
    levels: [
      { name: 'Brow Horns', cost: 360, pros: ['Ramming deals heavy damage', 'Hunters think twice (+35% deterrence)'], cons: ['−5% top speed'] },
      { name: 'Great Horns', cost: 440, pros: ['Ramming deals even more damage', '−15% damage taken'], cons: ['−5% top speed'] },
    ],
    archetype: { defender: 2, predator: 0.5 },
    apply: (s, lv) => { s.contactDamage = Math.max(s.contactDamage, lv >= 2 ? 70 : 50); s.predatorDeter = Math.min(0.9, s.predatorDeter + 0.35); s.speed *= 0.95; if (lv >= 2) s.damageTaken *= 0.85; },
    look: (l, lv) => { l.horns = lv >= 2 ? 3 : 2; },
  }),
  T({
    id: 'serrated', name: 'Serrated Teeth', icon: '⩘', category: 'Feeding', era: 7,
    bio: 'Every tooth edged like a saw. Flesh that once slipped out of the jaws is now sliced clean.',
    levels: [
      { name: 'Serrated Teeth', cost: 400, pros: ['STRIKE ability (if you lack one)', 'Strikes deal +60% damage', 'Swallow slightly larger prey'], cons: ['+8% metabolism'] },
    ],
    archetype: { predator: 3 },
    ability: 'strike',
    apply: (s) => { if (!s.abilities.includes('strike')) s.abilities.push('strike'); s.strikeDamage *= 1.6; s.eatRatio += 0.05; s.metabolism *= 1.08; },
    look: (l) => { l.jaw = 2; l.serrated = true; },
  }),
  T({
    id: 'stride', name: 'Upright Stride', icon: '⇑', category: 'Locomotion', era: 7,
    bio: 'Legs swing under the body instead of sprawling out to the side. Breathing and running at the same time becomes possible.',
    levels: [
      { name: 'Upright Stride', cost: 370, pros: ['+25% speed on land', 'Sharper turning'], cons: ['−10% speed in water'] },
      { name: 'Runner\'s Legs', cost: 450, pros: ['+20% more speed on land', 'Burst 25% stronger'], cons: ['+6% metabolism'] },
    ],
    archetype: { opportunist: 2, predator: 1 },
    apply: (s, lv) => { s.landSpeed = Math.max(s.landSpeed, 0.85) * (lv >= 2 ? 1.5 : 1.25); s.turn *= 1.25; s.speed *= 0.9; if (lv >= 2) { s.burstPower *= 1.25; s.metabolism *= 1.06; } },
    look: (l, lv) => { l.legLen = (l.legLen || 0.6) + (lv >= 2 ? 0.3 : 0.15); },
  }),
  T({
    id: 'scent', name: 'Scent Organ', icon: '⌇', category: 'Senses', era: 7,
    bio: 'A pit in the roof of the mouth tastes the air. A flick of the tongue tells you who passed by, and how long ago.',
    levels: [
      { name: 'Scent Organ', cost: 350, pros: ['Sense hunters and food from very far away', 'Wider nutrient pull'], cons: ['+5% metabolism'] },
    ],
    archetype: { opportunist: 1.5, predator: 1 },
    apply: (s) => { s.sense = Math.max(s.sense, 90); s.magnet += 0.6; s.reaction *= 1.25; s.metabolism *= 1.05; },
    look: (l) => { l.tongue = true; },
  }),
  T({
    id: 'frill', name: 'Neck Frill', icon: '❂', category: 'Defense', era: 7,
    specialized: true,
    bio: 'A fan of skin around the neck that flares when threatened: suddenly you look twice your size.',
    levels: [
      { name: 'Neck Frill', cost: 340, pros: ['Hunters often break off the chase (+30% deterrence)', 'More time to react to strikes'], cons: ['+4% metabolism'] },
    ],
    archetype: { defender: 1.5, phototroph: 0.5 },
    apply: (s) => { s.predatorDeter = Math.min(0.9, s.predatorDeter + 0.3); s.reaction *= 1.3; s.metabolism *= 1.04; },
    look: (l) => { l.frill = true; },
  }),
  T({
    id: 'warmblood', name: 'Warm Blood', icon: '✺', category: 'Metabolism', era: 7,
    bio: 'A furnace inside: you make your own heat. The cold no longer slows you, but the fire has to be fed.',
    levels: [
      { name: 'Warm Blood', cost: 420, pros: ['+12% top speed everywhere', 'No penalty in darkness or cold', 'Heal faster'], cons: ['+15% metabolism'] },
    ],
    archetype: { predator: 1.5, opportunist: 1.5 },
    excludes: ['bask', 'coldblood'],
    apply: (s) => { s.speed *= 1.12; s.darkPenalty = 1; s.regen *= 1.4; s.metabolism *= 1.15; },
    look: (l) => { l.glowStrength = (l.glowStrength || 1) * 1.15; },
  }),
  T({
    id: 'nesting', name: 'Nesting Grounds', icon: '⬯', category: 'Colonial', era: 7,
    bio: 'Clutches buried in warm sand and guarded by the whole herd. More young survive than ever before.',
    levels: [
      { name: 'Nesting Grounds', cost: 380, pros: ['Heal 40% faster', '+10% integrity'], cons: ['+5% metabolism'] },
      { name: 'Guarded Clutch', cost: 520, pros: ['One more hatchling carries your lineage on when you die'], cons: ['+5% metabolism'] },
    ],
    archetype: { defender: 1.5, phototroph: 1, opportunist: 0.5 },
    apply: (s, lv) => { s.regen *= 1.4; s.maxHp *= 1.1; s.metabolism *= lv >= 2 ? 1.1 : 1.05; if (lv >= 2) s.extraLives += 1; },
    look: (l) => { l.eggs = true; },
  }),
  // ───────────── ERA VIII ─────────────
  T({
    id: 'feathers', name: 'Feathers', icon: '❧', category: 'Metabolism', era: 8,
    bio: 'Scales fray into filaments, and filaments into down. A coat that holds your own heat in, whatever the weather.',
    levels: [
      { name: 'Downy Coat', cost: 480, pros: ['−12% metabolic drain', 'No penalty in darkness or cold', 'Holds off the winter cold (half as much drain)'], cons: ['Easier for hunters to spot (+8%)'] },
      { name: 'Display Plumes', cost: 580, pros: ['Hunters often break off the chase (+25% deterrence)', 'Burst 20% stronger'], cons: ['Easier for hunters to spot (+12%)'] },
    ],
    archetype: { opportunist: 2, predator: 1 },
    apply: (s, lv) => { s.metabolism *= 0.88; s.darkPenalty = 1; s.insulation = Math.max(s.insulation, lv >= 2 ? 0.65 : 0.5); s.detectability *= lv >= 2 ? 1.2 : 1.08; if (lv >= 2) { s.predatorDeter = Math.min(0.9, s.predatorDeter + 0.25); s.burstPower *= 1.2; } },
    look: (l, lv) => { l.feathers = Math.max(l.feathers || 0, lv); },
  }),
  T({
    id: 'sickle', name: 'Killing Claw', icon: '☽', category: 'Feeding', era: 8,
    bio: 'One toe on each foot lifts clear of the ground and grows into a hooked blade. You do not bite prey down: you ride it down.',
    levels: [
      { name: 'Killing Claw', cost: 500, pros: ['STRIKE ability (if you lack one)', 'Strikes deal +50% damage', 'Seize larger prey'], cons: ['+6% metabolism'] },
      { name: 'Pounce', cost: 600, pros: ['Strikes deal +40% more damage', 'Sharper turning'], cons: ['+6% metabolism'] },
    ],
    archetype: { predator: 3 },
    ability: 'strike',
    apply: (s, lv) => { if (!s.abilities.includes('strike')) s.abilities.push('strike'); s.strikeDamage *= lv >= 2 ? 2.1 : 1.5; s.strikeRatio += 0.15; s.metabolism *= lv >= 2 ? 1.12 : 1.06; if (lv >= 2) s.turn *= 1.2; },
    look: (l) => { l.sickle = true; },
  }),
  T({
    id: 'club', name: 'Tail Club', icon: '⚈', category: 'Defense', era: 8,
    specialized: true,
    bio: 'The last vertebrae of the tail fuse inside a knob of solid bone. Swung at knee height, it breaks legs.',
    levels: [
      { name: 'Tail Club', cost: 470, pros: ['Anything that bites you is struck hard', 'Hunters think twice (+30% deterrence)'], cons: ['−4% top speed'] },
      { name: 'Bone Hammer', cost: 570, pros: ['The blow lands far harder', '−12% damage taken'], cons: ['−4% top speed'] },
    ],
    archetype: { defender: 3 },
    apply: (s, lv) => { s.contactDamage = Math.max(s.contactDamage, lv >= 2 ? 150 : 100); s.predatorDeter = Math.min(0.9, s.predatorDeter + 0.3); s.speed *= lv >= 2 ? 0.92 : 0.96; if (lv >= 2) s.damageTaken *= 0.88; },
    look: (l) => { l.tailClub = true; },
  }),
  T({
    id: 'osteoderms', name: 'Bone Armour', icon: '⬣', category: 'Defense', era: 8,
    specialized: true,
    bio: 'Plates of bone grow inside the skin itself, row upon row, until the back is a pavement no tooth can find a seam in.',
    levels: [
      { name: 'Bone Armour', cost: 460, pros: ['−20% damage taken', '+15% integrity'], cons: ['−6% top speed'] },
      { name: 'Living Fortress', cost: 560, pros: ['−15% more damage taken', 'Spines and shells no longer hurt you'], cons: ['−5% top speed'] },
    ],
    archetype: { defender: 2, phototroph: 0.5 },
    excludes: ['hollow'],
    apply: (s, lv) => { s.damageTaken *= lv >= 2 ? 0.68 : 0.8; s.maxHp *= 1.15; s.speed *= lv >= 2 ? 0.89 : 0.94; if (lv >= 2) s.spinyImmune = true; },
    look: (l) => { l.osteoderms = true; },
  }),
  T({
    id: 'hollow', name: 'Hollow Bones', icon: '◌', category: 'Locomotion', era: 8,
    bio: 'Bones struck through with air, braced inside like the wing of a bridge. Half the weight, nearly all of the strength.',
    levels: [
      { name: 'Hollow Bones', cost: 480, pros: ['+14% top speed', 'Sharper turning', 'Burst costs 25% less'], cons: ['−12% integrity'] },
    ],
    archetype: { opportunist: 2, predator: 1 },
    excludes: ['osteoderms'],
    apply: (s) => { s.speed *= 1.14; s.turn *= 1.2; s.burstCost *= 0.75; s.maxHp *= 0.88; },
    look: (l) => { l.elong += 0.1; },
  }),
  T({
    id: 'dplates', name: 'Dorsal Plates', icon: '◮', category: 'Metabolism', era: 8,
    specialized: true,
    bio: 'Tall blades of bone along the spine, wrapped in skin thick with blood vessels. Turned to the sun they warm you; flushed red they warn.',
    levels: [
      { name: 'Dorsal Plates', cost: 470, pros: ['Bask in the sun 70% faster', 'Draw energy from light anywhere', 'Hunters think twice (+20% deterrence)'], cons: ['Easier for hunters to spot (+10%)'] },
      { name: 'Great Plates', cost: 570, pros: ['Bask in the sun twice as fast', '−10% metabolic drain'], cons: ['Easier for hunters to spot (+10%)'] },
    ],
    archetype: { phototroph: 3, defender: 0.5 },
    apply: (s, lv) => { s.bask = Math.max(s.bask, 6) * (lv >= 2 ? 2 : 1.7); s.photo += 0.3; s.predatorDeter = Math.min(0.9, s.predatorDeter + 0.2); s.detectability *= lv >= 2 ? 1.2 : 1.1; if (lv >= 2) s.metabolism *= 0.9; },
    look: (l, lv) => { l.backPlates = Math.max(l.backPlates || 0, lv); },
  }),
  T({
    id: 'roar', name: 'Thunder Call', icon: '≋', category: 'Senses', era: 8,
    bio: 'A chest like a bellows and a throat like a horn. The sound is felt in the ground before it is heard.',
    levels: [
      { name: 'Thunder Call', cost: 490, pros: ['ROAR ability: hunters up to 1.5× your size turn and run', 'Small prey freezes in fear'], cons: ['+5% metabolism'] },
      { name: 'Resonating Crest', cost: 590, pros: ['Roar carries further', 'Routs hunters up to twice your size'], cons: ['+4% metabolism'] },
    ],
    archetype: { predator: 1, defender: 1, phototroph: 0.5 },
    ability: 'roar',
    apply: (s, lv) => { if (!s.abilities.includes('roar')) s.abilities.push('roar'); s.metabolism *= lv >= 2 ? 1.09 : 1.05; },
    look: (l, lv) => { if (lv >= 2) l.crest = true; },
  }),
  T({
    id: 'longneck', name: 'Long Neck', icon: '↟', category: 'Feeding', era: 8,
    specialized: true,
    bio: 'A dozen stretched vertebrae carry a small head to food that nothing else can reach, without taking a single step.',
    levels: [
      { name: 'Long Neck', cost: 460, pros: ['Much wider nutrient pull', '+20% energy from nutrients', 'See further'], cons: ['Slower to turn (−15%)'] },
    ],
    archetype: { phototroph: 1.5, opportunist: 1 },
    apply: (s) => { s.magnet += 1.3; s.nutrientMult *= 1.2; s.vision += 0.15; s.turn *= 0.85; },
    look: (l) => { l.neck = Math.max(l.neck || 0, 0.6); l.head = Math.min(l.head ?? 0.5, 0.4); },
  }),
  T({
    id: 'gizzard', name: 'Gizzard Stones', icon: '◍', category: 'Feeding', era: 8,
    bio: 'Swallowed pebbles tumble in a muscular pouch and grind whatever arrives: fern, bone, shell. Nothing eaten is wasted.',
    levels: [
      { name: 'Gizzard Stones', cost: 450, pros: ['+22% energy from everything you eat', 'Crack shelled prey'], cons: ['−3% top speed'] },
    ],
    archetype: { opportunist: 2, phototroph: 1 },
    apply: (s) => { s.digestion *= 1.22; s.shellBreaker = true; s.speed *= 0.97; },
    look: (l) => { l.mottled = true; },
  }),
  // ───────────── ERA IX ─────────────
  T({
    id: 'fur', name: 'Fur', icon: '≈', category: 'Metabolism', era: 9,
    bio: 'Scales give way to hair: a coat of keratin threads that traps a layer of warm air against the skin. In a world without sunlight, it is the difference between sleeping and freezing.',
    levels: [
      { name: 'Fur Coat', cost: 520, pros: ['Shrugs off most of the winter cold', '−8% metabolic drain'], cons: ['Heat and fire hurt 20% more'] },
      { name: 'Dense Underfur', cost: 620, pros: ['The cold no longer drains you at all', 'Heal 30% faster'], cons: ['Heat and fire hurt 20% more again'] },
    ],
    archetype: { opportunist: 2, phototroph: 1, defender: 0.5 },
    excludes: ['coldblood'],
    apply: (s, lv) => { s.insulation = Math.max(s.insulation, lv >= 2 ? 1 : 0.7); s.metabolism *= 0.92; s.heatResist -= lv >= 2 ? 0.4 : 0.2; if (lv >= 2) s.regen *= 1.3; },
    look: (l, lv) => { l.fur = Math.max(l.fur || 0, lv); },
  }),
  T({
    id: 'burrowing', name: 'Digging Claws', icon: '⛏', category: 'Defense', era: 9,
    bio: 'Broad forefeet tipped with spade-like claws. When the sky burned, the animals that lived were the ones already underground.',
    levels: [
      { name: 'Digging Claws', cost: 540, pros: ['BURROW ability: dig in, vanish from hunters and sit out fire and cold', 'Burns energy at a third of the rate while dug in'], cons: ['−4% top speed'] },
      { name: 'Burrow Network', cost: 640, pros: ['Stay dug in 60% longer', 'Unearth roots and grubs while dug in'], cons: ['+5% metabolism'] },
    ],
    archetype: { defender: 2, opportunist: 1.5 },
    ability: 'burrow',
    apply: (s, lv) => { if (!s.abilities.includes('burrow')) s.abilities.push('burrow'); s.speed *= 0.96; if (lv >= 2) { s.burrowMult = 1.6; s.burrowFeed = true; s.metabolism *= 1.05; } },
    look: (l) => { l.diggers = true; },
  }),
  T({
    id: 'scavenger', name: 'Carrion Gut', icon: '☍', category: 'Feeding', era: 9,
    bio: 'Stomach acid strong enough to dissolve bone, and gut flora that shrug off rot. For a few hungry years the dead feed the living.',
    levels: [
      { name: 'Carrion Gut', cost: 500, pros: ['Feed on fallen giants twice as fast', 'Tainted meat can no longer poison you'], cons: ['Hunters smell you more easily (+8%)'] },
      { name: 'Bone-Cracking Jaws', cost: 600, pros: ['Scavenging yields 40% more', '+12% energy from everything you eat'], cons: ['+5% metabolism'] },
    ],
    archetype: { predator: 1.5, opportunist: 1.5 },
    apply: (s, lv) => { s.scavenge *= lv >= 2 ? 2.8 : 2; s.toxicImmune = true; s.detectability *= 1.08; if (lv >= 2) { s.digestion *= 1.12; s.metabolism *= 1.05; } },
    look: (l, lv) => { l.jaw = Math.max(l.jaw || 0, lv >= 2 ? 2 : 1); l.snout = (l.snout ?? 0.5) + 0.1; },
  }),
  T({
    id: 'omnivore', name: 'Generalist Teeth', icon: '✣', category: 'Feeding', era: 9,
    bio: 'Incisors to nip, canines to grip, cheek teeth to grind. A mouth that can make a meal of a seed, a beetle, an egg or a carcass.',
    levels: [
      { name: 'Omnivore', cost: 480, pros: ['+15% energy from everything', '+25% from seeds, scraps and nutrients'], cons: ['Swallows slightly smaller prey'] },
    ],
    archetype: { opportunist: 2.5, phototroph: 0.5 },
    apply: (s) => { s.digestion *= 1.15; s.nutrientMult *= 1.25; s.eatRatio -= 0.03; },
    look: (l) => { l.snout = (l.snout ?? 0.5) + 0.15; l.whiskers = true; },
  }),
  T({
    id: 'torpor', name: 'Torpor', icon: '☾', category: 'Metabolism', era: 9,
    bio: 'The body lets its fire burn low: heart slows, temperature drops, and a day costs what an hour used to.',
    levels: [
      { name: 'Torpor', cost: 500, pros: ['Holding still cuts metabolic drain by 60%'], cons: ['Slow to get going (−10% acceleration)'] },
      { name: 'Hibernation', cost: 600, pros: ['Holding still cuts drain by 75%', 'Heal while resting, even when hungry'], cons: ['−5% top speed'] },
    ],
    archetype: { defender: 1.5, phototroph: 1.5 },
    apply: (s, lv) => { s.torpor = lv >= 2 ? 0.75 : 0.6; s.accel *= 0.9; if (lv >= 2) { s.hibernate = true; s.speed *= 0.95; } },
    look: (l, lv) => { l.girth = (l.girth ?? 1) + 0.06 * lv; },
  }),
  T({
    id: 'dwarfism', name: 'Small Body', icon: '⦁', category: 'Locomotion', era: 9,
    bio: 'Nothing larger than a dog survived the impact on land. Smaller bodies need less food, hide in smaller places, and breed faster.',
    levels: [
      { name: 'Miniaturisation', cost: 520, pros: ['Body 12% smaller: −15% metabolic drain', 'Harder to spot (−15%)', '+8% top speed'], cons: ['Swallows only smaller prey'] },
      { name: 'Shrew Scale', cost: 600, pros: ['10% smaller still: −12% more drain', 'Hunters often overlook you (+15% deterrence)'], cons: ['−15% integrity'] },
    ],
    archetype: { opportunist: 2, phototroph: 1, predator: 0.5 },
    apply: (s, lv) => { s.sizeK *= 0.88; s.metabolism *= 0.85; s.detectability *= 0.85; s.speed *= 1.08; if (lv >= 2) { s.sizeK *= 0.9; s.metabolism *= 0.88; s.predatorDeter = Math.min(0.9, s.predatorDeter + 0.15); s.maxHp *= 0.85; } },
    look: (l, lv) => { l.girth = (l.girth ?? 1) - 0.04 * lv; },
  }),
  T({
    id: 'nighteyes', name: 'Night Eyes', icon: '◕', category: 'Senses', era: 9,
    bio: 'Big pupils and a retina packed with rods. Our ancestors spent a hundred million years in the dark; the dark after the impact was nothing new.',
    levels: [
      { name: 'Night Eyes', cost: 520, pros: ['See much further in darkness and ash', 'Hunters show at the edge of the screen'], cons: ['+4% metabolism'] },
      { name: 'Mirror Retina', cost: 600, pros: ['Hunters take 30% longer to strike'], cons: ['+3% metabolism'] },
    ],
    archetype: { predator: 1.5, opportunist: 1 },
    apply: (s, lv) => { s.vision += 0.5; s.sense = Math.max(s.sense, 14); s.darkPenalty = 1; s.metabolism *= 1.04; if (lv >= 2) { s.reaction *= 1.3; s.metabolism *= 1.03; } },
    look: (l, lv) => { l.eyes = Math.max(l.eyes || 0, 2); l.eyeSize = 1.3 + 0.15 * lv; },
  }),
  T({
    id: 'beak', name: 'Seed Beak', icon: '◁', category: 'Feeding', era: 9,
    bio: 'A toothless bill of keratin, light and endlessly regrowing. Seeds lay dormant in the soil through the fire and the dark; the birds that could crack them lived.',
    levels: [
      { name: 'Seed Beak', cost: 480, pros: ['+35% energy from seeds and nutrients', 'Cracks shelled prey'], cons: ['Strikes deal 15% less damage'] },
    ],
    archetype: { phototroph: 2.5, opportunist: 1 },
    apply: (s) => { s.nutrientMult *= 1.35; s.shellBreaker = true; s.strikeDamage *= 0.85; },
    look: (l) => { l.beak = true; },
  }),
  T({
    id: 'coldblood', name: 'Slow Metabolism', icon: '❄', category: 'Metabolism', era: 9,
    bio: 'A crocodile can go a year between meals. When the food chain collapsed, the animals that needed the least were the ones left standing.',
    levels: [
      { name: 'Cold-Blooded Patience', cost: 480, pros: ['−30% metabolic drain', 'Starvation hurts half as fast'], cons: ['−10% top speed', 'The winter cold bites harder'] },
    ],
    archetype: { defender: 1.5, predator: 1.5 },
    excludes: ['fur', 'warmblood', 'endothermy'],
    apply: (s) => { s.metabolism *= 0.7; s.starveK *= 0.5; s.speed *= 0.9; s.insulation -= 0.25; },
    look: (l) => { l.mottled = true; l.scales = true; },
  }),
  // ───────────── ERA X ─────────────
  T({
    id: 'molars', name: 'Grinding Molars', icon: '⩩', category: 'Feeding', era: 10,
    bio: 'Cheek teeth with cusps that interlock like millstones. Leaves, stems and seeds are ground to a paste before they are swallowed, and nothing is wasted.',
    levels: [
      { name: 'Grinding Molars', cost: 560, pros: ['+25% energy from plants and nutrients', '+10% from everything'], cons: ['Strikes deal 10% less damage'] },
      { name: 'High-Crowned Teeth', cost: 660, pros: ['+20% more from plants and nutrients', 'Teeth that never wear out: +10% integrity'], cons: ['+4% metabolism'] },
    ],
    archetype: { phototroph: 2.5, defender: 1 },
    apply: (s, lv) => { s.nutrientMult *= 1.25; s.digestion *= 1.1; s.strikeDamage *= 0.9; if (lv >= 2) { s.nutrientMult *= 1.2; s.maxHp *= 1.1; s.metabolism *= 1.04; } },
    look: (l) => { l.jaw = Math.max(l.jaw || 0, 1); l.head = (l.head ?? 0.5) + 0.05; },
  }),
  T({
    id: 'carnassials', name: 'Carnassial Teeth', icon: '⋈', category: 'Feeding', era: 10,
    bio: 'Two cheek teeth that pass each other like the blades of shears. Every true meat-eater of the mammal age is built around them.',
    levels: [
      { name: 'Carnassial Teeth', cost: 600, pros: ['STRIKE ability (if you lack one)', 'Strikes deal +60% damage'], cons: ['+6% metabolism'] },
      { name: 'Bone-Crusher', cost: 700, pros: ['Strikes deal +40% more damage', 'Seize larger prey'], cons: ['+6% metabolism'] },
    ],
    archetype: { predator: 3 },
    ability: 'strike',
    apply: (s, lv) => { if (!s.abilities.includes('strike')) s.abilities.push('strike'); s.strikeDamage *= lv >= 2 ? 2.25 : 1.6; s.metabolism *= lv >= 2 ? 1.12 : 1.06; if (lv >= 2) s.strikeRatio += 0.15; },
    look: (l) => { l.jaw = 2; l.serrated = true; },
  }),
  T({
    id: 'endothermy', name: 'Warm-Blooded Heart', icon: '♥', category: 'Metabolism', era: 10,
    bio: 'Four chambers keep rich and spent blood apart, and the body burns its fuel hot and steady. Endurance, speed and a fever against the cold.',
    levels: [
      { name: 'Warm-Blooded Heart', cost: 580, pros: ['+12% top speed', 'Heal 50% faster', 'Holds off the cold'], cons: ['+12% metabolism'] },
      { name: 'Four-Chambered Heart', cost: 680, pros: ['Burst costs 25% less', '+15% acceleration'], cons: ['+6% metabolism'] },
    ],
    archetype: { predator: 1.5, opportunist: 1.5 },
    excludes: ['coldblood'],
    apply: (s, lv) => { s.speed *= 1.12; s.regen *= 1.5; s.insulation = Math.max(s.insulation, 0.6); s.metabolism *= 1.12; if (lv >= 2) { s.burstCost *= 0.75; s.accel *= 1.15; s.metabolism *= 1.06; } },
    look: (l) => { l.fur = Math.max(l.fur || 0, 1); },
  }),
  T({
    id: 'endurance', name: 'Endurance Runner', icon: '⇶', category: 'Locomotion', era: 10,
    bio: 'Springy tendons store each stride and give it back. Not the fastest animal on the plain, but the last one still running.',
    levels: [
      { name: 'Endurance Runner', cost: 560, pros: ['Running costs 40% less energy', 'Burst costs 30% less'], cons: ['−8% integrity'] },
      { name: 'Long Legs', cost: 660, pros: ['+12% top speed on land'], cons: ['Slower to turn (−10%)'] },
    ],
    archetype: { opportunist: 2, phototroph: 1.5, predator: 1 },
    apply: (s, lv) => { s.runEfficiency = Math.max(s.runEfficiency, 0.4); s.burstCost *= 0.7; s.maxHp *= 0.92; if (lv >= 2) { s.landSpeed *= 1.12; s.turn *= 0.9; } },
    look: (l, lv) => { l.legLen = (l.legLen || 0.6) + 0.1 * lv; },
  }),
  T({
    id: 'hooves', name: 'Hooves', icon: '∩', category: 'Locomotion', era: 10,
    bio: 'The animal stands on the tips of its toes, each wrapped in a cup of horn. Built for hard ground, long distances and a kick nothing forgets.',
    levels: [
      { name: 'Hooves', cost: 540, pros: ['+12% top speed', 'A kick: anything that bites you is struck'], cons: ['Turns 10% wider'] },
    ],
    archetype: { phototroph: 2, defender: 1 },
    excludes: ['climbing'],
    apply: (s) => { s.speed *= 1.12; s.contactDamage = Math.max(s.contactDamage, 60); s.turn *= 0.9; },
    look: (l) => { l.hooves = true; },
  }),
  T({
    id: 'climbing', name: 'Grasping Hands', icon: '✋', category: 'Locomotion', era: 10,
    bio: 'Long fingers, nails instead of claws and a thumb that closes against them. Up in the branches there is fruit, and very little that can follow.',
    levels: [
      { name: 'Grasping Hands', cost: 580, pros: ['In forest you climb out of reach: hunters lose you', 'Find fruit in the canopy (energy while among trees)'], cons: ['−6% top speed in the open'] },
      { name: 'Opposable Thumbs', cost: 680, pros: ['Fruit is 60% richer', '+12% energy from food'], cons: ['+4% metabolism'] },
    ],
    archetype: { opportunist: 2.5, phototroph: 1 },
    excludes: ['hooves'],
    apply: (s, lv) => { s.climb = lv >= 2 ? 1.6 : 1; s.speed *= 0.94; if (lv >= 2) { s.digestion *= 1.12; s.metabolism *= 1.04; } },
    look: (l) => { l.primate = true; l.tail = (l.tail ?? 1) + 0.25; },
  }),
  T({
    id: 'whiskers', name: 'Keen Senses', icon: '⁘', category: 'Senses', era: 10,
    bio: 'Whiskers that feel the air move, a nose with a billion receptors and ears that swivel to a twig breaking. The world arrives before it can be seen.',
    levels: [
      { name: 'Whiskers & Keen Nose', cost: 540, pros: ['Sense hunters and carrion beyond the screen', 'Hunters take 20% longer to strike'], cons: ['+4% metabolism'] },
      { name: 'Binocular Vision', cost: 640, pros: ['See further', 'Strikes seize 10% larger prey'], cons: ['+4% metabolism'] },
    ],
    archetype: { predator: 1.5, opportunist: 1.5 },
    apply: (s, lv) => { s.sense = Math.max(s.sense, 16); s.reaction *= 1.2; s.metabolism *= 1.04; if (lv >= 2) { s.vision += 0.3; s.strikeRatio += 0.1; s.metabolism *= 1.04; } },
    look: (l, lv) => { l.whiskers = true; l.pinna = (l.pinna ?? 0.4) + 0.15 * lv; },
  }),
  T({
    id: 'social', name: 'Social Bonds', icon: '⚇', category: 'Colonial', era: 10,
    bio: 'Mothers that nurse, young that stay, and families that become herds and packs. Many eyes, shared food and a crowd for a predator to break against.',
    levels: [
      { name: 'Family Group', cost: 600, pros: ['Two kin travel with you, gathering food and taking hits for you', 'Hunters think twice (+15% deterrence)'], cons: ['+6% metabolism'] },
      { name: 'Herd & Pack', cost: 700, pros: ['Two more kin', 'Many eyes: hunters take 25% longer to strike'], cons: ['+6% metabolism'] },
    ],
    archetype: { defender: 1.5, opportunist: 1, predator: 1, phototroph: 1 },
    apply: (s, lv) => { s.satellites += 2 * lv; s.predatorDeter = Math.min(0.9, s.predatorDeter + 0.15); s.metabolism *= lv >= 2 ? 1.12 : 1.06; if (lv >= 2) s.reaction *= 1.25; },
    look: (l, lv) => { l.social = lv; },
  }),
  T({
    id: 'cognition', name: 'Larger Brain', icon: '❍', category: 'Senses', era: 10,
    bio: 'A folded neocortex: more surface, more connections, more memory of where the fruit was last year and which shadows mean danger.',
    levels: [
      { name: 'Neocortex', cost: 620, pros: ['Learn faster: +20% DNA from everything', 'See one more option when you evolve'], cons: ['+8% metabolism'] },
      { name: 'Problem Solving', cost: 720, pros: ['+15% more DNA', 'Hunters take 15% longer to strike'], cons: ['+6% metabolism'] },
    ],
    archetype: { opportunist: 2, predator: 1, phototroph: 0.5, defender: 0.5 },
    apply: (s, lv) => { s.dnaMult *= 1.2; s.extraOffers = 1; s.metabolism *= 1.08; if (lv >= 2) { s.dnaMult *= 1.15; s.reaction *= 1.15; s.metabolism *= 1.06; } },
    look: (l, lv) => { l.head = (l.head ?? 0.5) + 0.05 * lv; },
  }),
  T({
    id: 'quills', name: 'Defensive Quills', icon: '⋇', category: 'Defense', era: 10,
    bio: 'Hairs thickened into hollow, barbed spines that come away in whatever touches them. A mouthful of quills is a lesson a hunter learns once.',
    levels: [
      { name: 'Defensive Quills', cost: 560, pros: ['Anything that bites you is impaled', 'Hunters think twice (+25% deterrence)', 'Spiny prey can no longer hurt you'], cons: ['−5% top speed'] },
      { name: 'Barbed Quills', cost: 660, pros: ['Impale far harder', '−10% damage taken'], cons: ['−4% top speed'] },
    ],
    archetype: { defender: 3 },
    apply: (s, lv) => { s.contactDamage = Math.max(s.contactDamage, lv >= 2 ? 140 : 90); s.predatorDeter = Math.min(0.9, s.predatorDeter + 0.25); s.spinyImmune = true; s.speed *= lv >= 2 ? 0.91 : 0.95; if (lv >= 2) s.damageTaken *= 0.9; },
    look: (l, lv) => { l.quills = lv; },
  }),
];

export const TRAIT_BY_ID: Record<string, TraitDef> = Object.fromEntries(TRAITS.map((t) => [t.id, t]));

export type TraitLevels = Record<string, number>;

/** Derive the player's stats from their trait levels. Order-independent multiplicative stacking. */
export function deriveStats(traits: TraitLevels, eraIndex = 1): Stats {
  const s = baseStats();
  for (const t of TRAITS) {
    const lv = traits[t.id] || 0;
    if (lv > 0) t.apply(s, lv);
  }
  // era scaling of base capabilities
  s.maxEnergy *= 1 + (eraIndex - 1) * 0.35;
  s.maxHp *= 1 + (eraIndex - 1) * 0.5;
  // Era VII: the amniote body is a land body: dry skin and lungs, legs under it
  if (eraIndex >= 7) {
    // the amniote breathes air: being ashore no longer costs breath (Lungs were the Era VI negotiation)
    s.breathDrain = 0;
    s.landSpeed = Math.max(s.landSpeed, 0.95);
  }
  // Era IX on: the survivors are small, and small bodies burn less. A lineage's whole history of armour and
  // costly organs is carried into a new, small body: it can slow that body, but not to a crawl, and it cannot
  // cost more than a starving world could ever feed (otherwise a heavily armoured line would arrive already lost)
  if (eraIndex >= 9) {
    s.metabolism = Math.min(s.metabolism * 0.88, 1.35);
    s.speed = Math.max(s.speed, 0.6);
  }
  // dark penalty only meaningful for phototrophs
  return s;
}

export function archetypeWeights(traits: TraitLevels, recent?: TraitLevels): Record<Archetype, number> {
  const w: Record<Archetype, number> = { predator: 0, defender: 0, opportunist: 0, phototroph: 0 };
  for (const t of TRAITS) {
    // choices made in the current era count extra: your lineage is shaped by what you did lately
    const lv = (traits[t.id] || 0) + (recent?.[t.id] || 0) * 1.5;
    if (!lv) continue;
    for (const k in t.archetype) w[k as Archetype] += (t.archetype[k as Archetype] || 0) * lv;
  }
  return w;
}

export function dominantArchetype(traits: TraitLevels, recent?: TraitLevels): Archetype {
  const w = archetypeWeights(traits, recent);
  let best: Archetype = 'opportunist', bv = -1;
  for (const k of ['predator', 'defender', 'phototroph', 'opportunist'] as Archetype[]) {
    if (w[k] > bv) { bv = w[k]; best = k; }
  }
  return bv <= 0 ? 'opportunist' : best;
}

export interface Offer { trait: TraitDef; level: number; cost: number }

export function isEligible(t: TraitDef, traits: TraitLevels, era: number): boolean {
  const lv = traits[t.id] || 0;
  if (lv >= t.levels.length) return false;
  if (t.era > era) return false;
  if (t.requires && !t.requires.every((r) => (traits[r] || 0) > 0)) return false;
  // a door closes only on what was never grown: lives saved before the forks existed keep both sides
  if (lv === 0 && t.excludes && t.excludes.some((r) => (traits[r] || 0) > 0)) return false;
  return true;
}

/** Could this body still grow the trait one day? (False once the other side of its fork was chosen.) */
export const canStillGrow = (id: string, traits: TraitLevels) => !(traits[id] > 0) && !(TRAIT_BY_ID[id]?.excludes || []).some((r) => traits[r] > 0);

/** Advice that only ever names a way still open to this body: Engulf if it has it, else traits it can still grow, else `otherwise`. */
export function wayPast(ids: string[], traits: TraitLevels, era: number, otherwise: string): string {
  if (ids.includes('pseudopods') && traits.pseudopods) return 'Engulf it instead';
  const open = ids.filter((id) => TRAIT_BY_ID[id].era <= era && canStillGrow(id, traits)).map((id) => TRAIT_BY_ID[id].name);
  return open.length ? `${open.join(' or ')} would get you past it` : otherwise;
}

/** The first cell's three questions, in the order life asks them. */
const FIRST_FORKS: [string, string, string][] = [
  ['flagellum', 'cilia', 'How will it move?'],
  ['pseudopods', 'photosynthesis', 'How will it feed?'],
  ['membrane', 'sensory', 'How will it stay alive?'],
];

/** The question a pair of offers asks when choosing one closes the other for good, or null. */
export function forkQuestion(offers: Offer[]): string | null {
  const [a, b] = offers;
  if (!a || !b || a.level > 1 || b.level > 1 || !a.trait.excludes?.includes(b.trait.id)) return null;
  return FIRST_FORKS.find((f) => f.includes(a.trait.id))?.[2] ?? 'Which way will it go?';
}

/**
 * Choose up to n evolution offers. A choice that closes a door is always shown beside the door it closes,
 * as the first two cards; whatever is left of n is filled from different categories where possible.
 * The first cell is asked its three questions before anything else.
 */
export function generateOffers(traits: TraitLevels, era: number, n = 3, rnd: () => number = Math.random): Offer[] {
  const pool = TRAITS.filter((t) => isEligible(t, traits, era));
  const offer = (t: TraitDef): Offer => { const level = (traits[t.id] || 0) + 1; return { trait: t, level, cost: t.levels[level - 1].cost }; };
  // favour newly unlocked era traits and unowned traits
  const scored = pool.map((t) => {
    const lv = traits[t.id] || 0;
    let w = lv === 0 ? 1.6 : 1;
    if (t.era === era && era > 1) w *= 1.8;
    return { t, w: w * (0.5 + rnd()) };
  });
  scored.sort((a, b) => b.w - a.w);
  const rivalOf = (t: TraitDef) => (traits[t.id] ? undefined : pool.find((o) => !traits[o.id] && t.excludes?.includes(o.id)));
  const out: Offer[] = [];
  if (era === 1 && n >= 2) {
    const open = FIRST_FORKS.find(([a]) => canStillGrow(a, traits) && pool.some((t) => t.id === a));
    if (open) out.push(offer(TRAIT_BY_ID[open[0]]), offer(TRAIT_BY_ID[open[1]]));
  }
  const forked = () => out.length > 1 && !!forkQuestion(out);
  const usedCats = new Set<TraitCategory>(out.map((o) => o.trait.category));
  for (const pass of [0, 1]) {
    for (const { t } of scored) {
      if (out.length >= n) break;
      if (out.some((o) => o.trait.id === t.id)) continue;
      if (pass === 0 && usedCats.has(t.category)) continue;
      const rival = rivalOf(t);
      if (rival) {
        // no room to show both sides, or a fork is already on the table: this one waits for another day
        if (forked() || out.length + 2 > n) continue;
        out.unshift(offer(t), offer(rival));
        usedCats.add(rival.category);
      } else out.push(offer(t));
      usedCats.add(t.category);
    }
  }
  return out;
}

export const ABILITY_INFO: Record<AbilityId, { name: string; icon: string; cooldown: number; energy: number }> = {
  engulf: { name: 'Engulf', icon: '❋', cooldown: 3.2, energy: 4 },
  harden: { name: 'Harden', icon: '◎', cooldown: 9, energy: 6 },
  pulse: { name: 'Pulse', icon: '◉', cooldown: 8, energy: 5 },
  toxin: { name: 'Toxin', icon: '☣', cooldown: 10, energy: 9 },
  strike: { name: 'Strike', icon: '❯', cooldown: 3.6, energy: 5 },
  ink: { name: 'Ink', icon: '●', cooldown: 11, energy: 6 },
  tongue: { name: 'Tongue', icon: '⟼', cooldown: 2.2, energy: 3 },
  roar: { name: 'Roar', icon: '≋', cooldown: 13, energy: 7 },
  burrow: { name: 'Burrow', icon: '⛏', cooldown: 10, energy: 4 },
};
