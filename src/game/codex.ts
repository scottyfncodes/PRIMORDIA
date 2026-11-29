import type { SpeciesDef } from '../sim/species';
import { SPECIES } from '../sim/species';
import { ZONES, type ZoneId } from '../sim/environment';

/**
 * Field-journal knowledge about each species, derived from the species data
 * (look, behaviour, habitat) plus a small taxonomy table. Adding a species only
 * needs a clade entry here; everything else is inferred.
 */

export interface Clade { key: string; name: string; path: string[]; blurb: string }

export const CLADES: Record<string, Clade> = {
  protobacteria: { key: 'protobacteria', name: 'Protobacteria', path: ['Bacteria', 'Protobacteria'], blurb: 'The first free-living cells: tiny, nucleus-free and quick to divide.' },
  archaea: { key: 'archaea', name: 'Thermoarchaea', path: ['Archaea', 'Thermoarchaea'], blurb: 'Ancient heat-lovers with membranes unlike any other life.' },
  luminaria: { key: 'luminaria', name: 'Luminaria', path: ['Incertae sedis', 'Luminaria'], blurb: 'Glowing cells of uncertain ancestry. No one knows where they belong.' },
  excavata: { key: 'excavata', name: 'Excavata', path: ['Eukaryota', 'Excavata'], blurb: 'Whip-tailed swimmers with a feeding groove: some hunt, some photosynthesise.' },
  amoebozoa: { key: 'amoebozoa', name: 'Amoebozoa', path: ['Eukaryota', 'Amoebozoa'], blurb: 'Shape-shifting cells that crawl and feed on flowing pseudopods.' },
  stramenopiles: { key: 'stramenopiles', name: 'Stramenopila', path: ['Eukaryota', 'Stramenopila'], blurb: 'Algae that build intricate glass houses of silica.' },
  alveolata: { key: 'alveolata', name: 'Alveolata', path: ['Eukaryota', 'Alveolata'], blurb: 'Cells with a quilted layer of sacs beneath the membrane: ciliates and armoured flagellates.' },
  haptista: { key: 'haptista', name: 'Actinophryida', path: ['Eukaryota', 'Actinophryida'], blurb: 'Sun-shaped cells radiating stiff, sticky arms.' },
  chlorophyta: { key: 'chlorophyta', name: 'Volvocales', path: ['Eukaryota', 'Chlorophyta'], blurb: 'Green algae that learned to live together as one rolling body.' },
  rotifera: { key: 'rotifera', name: 'Rotifera', path: ['Animalia', 'Rotifera'], blurb: 'Microscopic animals crowned with a wheel of beating cilia.' },
  cnidaria: { key: 'cnidaria', name: 'Cnidaria', path: ['Animalia', 'Cnidaria'], blurb: 'Bells and polyps armed with stinging cells.' },
  ctenophora: { key: 'ctenophora', name: 'Ctenophora', path: ['Animalia', 'Ctenophora'], blurb: 'Comb-rowed drifters that scatter rainbows as they swim.' },
  annelida: { key: 'annelida', name: 'Annelida', path: ['Animalia', 'Annelida'], blurb: 'Segmented worms, the first bodies built from repeating units.' },
  petalonamae: { key: 'petalonamae', name: 'Petalonamae', path: ['Animalia', 'Petalonamae'], blurb: 'Frond-shaped animals of the earliest seafloor gardens.' },
  arthropoda: { key: 'arthropoda', name: 'Arthropoda', path: ['Animalia', 'Arthropoda'], blurb: 'Jointed legs and armoured plates: the most successful body plan ever evolved.' },
  mollusca: { key: 'mollusca', name: 'Cephalopoda', path: ['Animalia', 'Mollusca'], blurb: 'Shelled hunters that steer with jets of water.' },
  chordata: { key: 'chordata', name: 'Proto-chordata', path: ['Animalia', 'Chordata'], blurb: 'Soft swimmers with a stiffening rod along the back: the first hint of a spine.' },
  agnatha: { key: 'agnatha', name: 'Agnatha', path: ['Chordata', 'Agnatha'], blurb: 'Jawless fish: the first animals with a true backbone.' },
  chondrichthyes: { key: 'chondrichthyes', name: 'Chondrichthyes', path: ['Chordata', 'Chondrichthyes'], blurb: 'Cartilage skeletons, sharp senses and jaws full of replaceable teeth.' },
  placodermi: { key: 'placodermi', name: 'Placodermi', path: ['Chordata', 'Placodermi'], blurb: 'Armour-headed fish, the first giants with jaws.' },
  actinopterygii: { key: 'actinopterygii', name: 'Actinopterygii', path: ['Chordata', 'Actinopterygii'], blurb: 'Ray-finned fish: light bones, quick fins, endless variety.' },
  sarcopterygii: { key: 'sarcopterygii', name: 'Sarcopterygii', path: ['Chordata', 'Sarcopterygii'], blurb: 'Lobe-finned fish whose fleshy fins would become legs.' },
  reptilia: { key: 'reptilia', name: 'Sauropsida', path: ['Chordata', 'Sauropsida'], blurb: 'Scaly amniotes: lizards, crocodile kin and, one day, the dinosaurs.' },
  synapsida: { key: 'synapsida', name: 'Synapsida', path: ['Chordata', 'Synapsida'], blurb: 'Amniotes with a single opening behind the eye: sail-backs, tuskers, gorgons — and the ancestors of mammals.' },
  theropoda: { key: 'theropoda', name: 'Theropoda', path: ['Chordata', 'Dinosauria', 'Theropoda'], blurb: 'Two-legged, hollow-boned dinosaurs: every great land predator of the age, and the line that leads to birds.' },
  ornithischia: { key: 'ornithischia', name: 'Ornithischia', path: ['Chordata', 'Dinosauria', 'Ornithischia'], blurb: 'Beaked plant-eaters with a talent for ornament: plates, spikes, crests and clubs.' },
  sauropoda: { key: 'sauropoda', name: 'Sauropoda', path: ['Chordata', 'Dinosauria', 'Sauropoda'], blurb: 'Long necks, long tails and pillar legs: the largest animals that have ever walked.' },
  avialae: { key: 'avialae', name: 'Avialae', path: ['Chordata', 'Dinosauria', 'Avialae'], blurb: 'Feathered dinosaurs that took to the air. Their descendants will inherit the sky.' },
  sauropterygia: { key: 'sauropterygia', name: 'Sauropterygia', path: ['Chordata', 'Sauropterygia'], blurb: 'Reptiles that returned to the sea and flew through it on four flippers.' },
  ichthyosauria: { key: 'ichthyosauria', name: 'Ichthyosauria', path: ['Chordata', 'Ichthyosauria'], blurb: 'Sea reptiles reshaped by the water into the form of a fish.' },
  ammonoidea: { key: 'ammonoidea', name: 'Ammonoidea', path: ['Animalia', 'Mollusca', 'Ammonoidea'], blurb: 'Coiled, chambered cephalopods in endless variety: the clocks by which the rocks are dated.' },
  polypodiopsida: { key: 'polypodiopsida', name: 'Polypodiopsida', path: ['Plantae', 'Polypodiopsida'], blurb: 'Ferns grown into trees, unrolling new fronds from a crown of crosiers.' },
  cycadophyta: { key: 'cycadophyta', name: 'Cycadophyta', path: ['Plantae', 'Cycadophyta'], blurb: 'Seed plants with crowns of stiff fronds, the gardens of the reptile age.' },
  remains: { key: 'remains', name: 'Dinosauria (remains)', path: ['Chordata', 'Dinosauria', 'Remains'], blurb: 'The last of the non-avian dinosaurs, dead where the winter found them. Carrion for a generation of survivors.' },
  insecta: { key: 'insecta', name: 'Insecta', path: ['Animalia', 'Arthropoda', 'Insecta'], blurb: 'Six legs, a hard shell and an appetite for anything dead: insects barely noticed the extinction.' },
  eutheria: { key: 'eutheria', name: 'Eutheria', path: ['Chordata', 'Mammalia', 'Eutheria'], blurb: 'Small, furred, night-active mammals that carry their young inside: the stem of almost every mammal alive today.' },
  neornithes: { key: 'neornithes', name: 'Neornithes', path: ['Chordata', 'Dinosauria', 'Neornithes'], blurb: 'Modern birds: toothless, beaked and small at first. The only dinosaurs that survived.' },
  squamata: { key: 'squamata', name: 'Squamata', path: ['Chordata', 'Sauropsida', 'Squamata'], blurb: 'Lizards and snakes: scaly, cold-blooded and economical, they lost many lines but kept the clade.' },
  choristodera: { key: 'choristodera', name: 'Choristodera', path: ['Chordata', 'Sauropsida', 'Choristodera'], blurb: 'Long-snouted freshwater reptiles that lived through the extinction in the rivers.' },
  testudines: { key: 'testudines', name: 'Testudines', path: ['Chordata', 'Sauropsida', 'Testudines'], blurb: 'Turtles: a body built inside its own ribs. Slow, cold-blooded survivors of every catastrophe since the Triassic.' },
  nautiloidea: { key: 'nautiloidea', name: 'Nautiloidea', path: ['Animalia', 'Mollusca', 'Nautiloidea'], blurb: 'Chambered cephalopods that lay few, large eggs in deep water — a strategy that saw them through the end of the ammonites.' },
  rodentia: { key: 'rodentia', name: 'Rodentia', path: ['Chordata', 'Mammalia', 'Rodentia'], blurb: 'Gnawers with ever-growing incisors: the most numerous mammals that will ever live.' },
  artiodactyla: { key: 'artiodactyla', name: 'Artiodactyla', path: ['Chordata', 'Mammalia', 'Artiodactyla'], blurb: 'Even-toed hoofed mammals: deer, pigs, cattle — and, by a long road, the whales.' },
  perissodactyla: { key: 'perissodactyla', name: 'Perissodactyla', path: ['Chordata', 'Mammalia', 'Perissodactyla'], blurb: 'Odd-toed hoofed mammals: horses, rhinoceroses and the giant horned brontotheres.' },
  pantodonta: { key: 'pantodonta', name: 'Pantodonta', path: ['Chordata', 'Mammalia', 'Pantodonta'], blurb: 'The first big plant-eating mammals: heavy, tusked and slow-witted, gone before the grasslands came.' },
  creodonta: { key: 'creodonta', name: 'Hyaenodonta', path: ['Chordata', 'Mammalia', 'Hyaenodonta'], blurb: 'Meat-eating mammals that ruled before the true carnivores, with shearing teeth further back in the jaw.' },
  mesonychia: { key: 'mesonychia', name: 'Mesonychia', path: ['Chordata', 'Mammalia', 'Mesonychia'], blurb: 'Wolf-like hunters on hooves: an early, failed experiment in mammalian predation.' },
  cetacea: { key: 'cetacea', name: 'Cetacea', path: ['Chordata', 'Mammalia', 'Cetacea'], blurb: 'Hoofed mammals that walked back into the sea, step by step, and became whales.' },
  sirenia: { key: 'sirenia', name: 'Sirenia', path: ['Chordata', 'Mammalia', 'Sirenia'], blurb: 'Sea cows: slow, gentle grazers of the seagrass meadows, cousins of the elephants.' },
  chiroptera: { key: 'chiroptera', name: 'Chiroptera', path: ['Chordata', 'Mammalia', 'Chiroptera'], blurb: 'Bats: hands turned into wings. A quarter of all mammal species will be bats.' },
  magnoliopsida: { key: 'magnoliopsida', name: 'Magnoliopsida', path: ['Plantae', 'Angiospermae'], blurb: 'Flowering plants: fruit, nectar and broad leaves. After the impact they inherit the forests.' },
  poaceae: { key: 'poaceae', name: 'Poaceae', path: ['Plantae', 'Angiospermae', 'Poaceae'], blurb: 'Grasses: plants that grow from the base and shrug off grazing. They will remake the continents.' },
  plantae: { key: 'plantae', name: 'Progymnospermae', path: ['Plantae', 'Progymnospermae'], blurb: 'The first true trees, raising wood toward an open sky.' },
};

const SPECIES_CLADE: Record<string, string> = {
  driftspore: 'protobacteria', bacillus: 'protobacteria', spirillum: 'protobacteria', coccus: 'protobacteria', burr: 'protobacteria',
  ember: 'archaea', aurora: 'luminaria',
  needle: 'excavata', euglena: 'excavata',
  lurker: 'amoebozoa', chaos: 'amoebozoa', testate: 'amoebozoa',
  diatom: 'stramenopiles',
  slipper: 'alveolata', dino: 'alveolata',
  heliozoan: 'haptista',
  rotifer: 'rotifera',
  volvox: 'chlorophyta',
  larva: 'cnidaria', hydra: 'cnidaria', moonbell: 'cnidaria',
  comb: 'ctenophora',
  worm: 'annelida',
  frond: 'petalonamae',
  crawler: 'arthropoda', raptor: 'arthropoda', scorpion: 'arthropoda', scuttler: 'arthropoda', millipede: 'arthropoda', landscorp: 'arthropoda', skydarter: 'arthropoda',
  nautiloid: 'mollusca',
  darter: 'chordata',
  lamprey: 'agnatha', shieldfish: 'agnatha',
  ray: 'chondrichthyes', shark: 'chondrichthyes',
  titan: 'placodermi',
  shoal: 'actinopterygii', mudskipper: 'actinopterygii',
  lobefish: 'sarcopterygii', rival: 'sarcopterygii',
  fern: 'plantae',
  cycad: 'cycadophyta',
  skink: 'reptilia', shieldback: 'reptilia', phytosaur: 'reptilia', glider: 'reptilia',
  grazer: 'synapsida', gorgon: 'synapsida',
  treefern: 'polypodiopsida',
  compy: 'theropoda', sickleclaw: 'theropoda', tyrant: 'theropoda', spino: 'theropoda',
  crested: 'ornithischia', plated: 'ornithischia',
  longneck: 'sauropoda', dawnbird: 'avialae',
  paddler: 'sauropterygia', ichthy: 'ichthyosauria', ammonite: 'ammonoidea',
  carcass: 'remains', fernspike: 'polypodiopsida', beetle: 'insecta', shrew: 'eutheria', groundbird: 'neornithes', monitor: 'squamata', champso: 'choristodera',
  softshell: 'testudines', survshark: 'chondrichthyes', nautilus: 'nautiloidea', teleost: 'actinopterygii', lastammonite: 'ammonoidea',
  laurel: 'magnoliopsida', tussock: 'poaceae', rodent: 'rodentia', mousedeer: 'artiodactyla', bronto: 'perissodactyla', pantodont: 'pantodonta',
  hyaenodon: 'creodonta', terrorbird: 'neornithes', mesonyx: 'mesonychia', walkwhale: 'cetacea', seacow: 'sirenia', basilo: 'cetacea', bat: 'chiroptera',
};

export function cladeOf(sp: SpeciesDef): Clade {
  const k = SPECIES_CLADE[sp.id];
  if (k && CLADES[k]) return CLADES[k];
  const e = sp.eras[0];
  return e <= 1 ? CLADES.protobacteria : e <= 2 ? CLADES.amoebozoa : CLADES.chordata;
}

/** Visible anatomy, read straight from how the organism is built. */
export function characteristics(sp: SpeciesDef): string[] {
  const l = sp.look, out: string[] = [];
  const add = (c: unknown, s: string) => { if (c) out.push(s); };
  add(l.body === 'rod', 'Rod-shaped body');
  add(l.body === 'spiral', 'Helical body');
  add(l.body === 'diatom' && !l.plates, 'Silica frustule');
  add(l.body === 'diatom' && !!l.plates, 'Mineral test');
  add(l.body === 'colony', 'Colony of cooperating cells');
  add(l.body === 'jelly', 'Pulsing bell');
  add(l.body === 'polyp', 'Stinging tentacle crown');
  add(l.body === 'worm', 'Segmented body with jaws');
  add(l.body === 'frond', 'Feathered frond');
  add(l.body === 'nautilus', 'Chambered shell');
  add(l.body === 'plant', l.plant === 'cycad' ? 'Crown of stiff fronds around a cone' : l.plant === 'broadleaf' ? 'Broad leaves and fruit' : l.plant === 'grass' ? 'Blades growing from the base' : 'Rosette of fronds');
  add(l.body === 'carcass', 'Bones, hide and meat for the taking');
  add(l.nucleoid, 'Free DNA, no nucleus');
  add(l.nucleus, 'True nucleus');
  add(l.flagella, (l.flagella || 0) > 1 ? 'Paired flagella' : 'Whip-like flagellum');
  add(l.cilia, 'Beating cilia');
  add(l.spikes && (l.spikeLen || 0) > 0.8, 'Radiating axopodia');
  add(l.spikes && (l.spikeLen || 0) <= 0.8, 'Glassy spines');
  add(l.plates && l.body !== 'diatom', 'Armoured pellicle');
  add(l.lobes, 'Flowing pseudopods');
  add(l.chloro, 'Chloroplasts');
  add(l.mito, 'Mitochondria');
  add(l.vesicles, l.vesicleColor === '#d77bff' || l.vesicleColor === '#c77dff' ? 'Toxin vesicles' : 'Digestive vesicles');
  add(l.vacuole, 'Contractile vacuole');
  add(l.groove, 'Oral groove');
  add(l.eyespot, 'Light-sensing eyespot');
  add(l.tentacles && l.body !== 'polyp', 'Trailing tentacles');
  add(l.combs, 'Rainbow comb rows');
  add((l.glowStrength || 1) > 1.3 || l.lure, 'Bioluminescent');
  add(l.eyes, (l.eyes || 0) > 1 ? 'Paired eyes' : 'Simple eyes');
  add(l.claws, 'Grasping claws');
  add(l.carapace, 'Jointed carapace');
  add(l.fins, 'Paired fins');
  add(l.vertebrate, 'Backbone');
  add(l.jaw, (l.jaw || 0) > 1 ? 'Toothed jaws' : 'Jaws');
  add(l.headArmor, 'Bony head shield');
  add(l.scales, 'Scales');
  add(l.electro, 'Electric organs');
  add(l.lobeFins, 'Lobed fins');
  add(l.legs, 'Walking legs');
  add(l.wings, 'Wings');
  add(l.sail, 'Dorsal sail');
  add(l.horns, 'Horns');
  add(l.serrated, 'Serrated teeth');
  add(l.frill, 'Neck frill');
  add(l.biped, 'Walks on two legs');
  add(l.feathers, (l.feathers || 0) > 1 ? 'Display plumage' : 'Downy feathers');
  add(l.backPlates, 'Dorsal plates');
  add(l.tailSpikes, 'Tail spikes');
  add(l.tailClub, 'Tail club');
  add(l.osteoderms, 'Bone armour');
  add((l.neck || 0) > 0.5, 'Long neck');
  add(l.crest, 'Hollow crest');
  add(l.sickle, 'Killing claw');
  add(l.paddles, 'Flippers');
  add(l.mammal, 'Mammal: fur, warm blood, milk');
  add(l.fur && !l.mammal, 'Fur');
  add(l.beak, 'Toothless beak');
  add(l.shell, 'Shell');
  add(l.hooves, 'Hooves');
  add(l.primate, 'Grasping hands');
  add(l.whiskers, 'Whiskers');
  add(l.flukes, 'Tail flukes');
  add(l.pattern === 'stripes', 'Striped coat');
  add(l.pattern === 'spots', 'Dappled coat');
  for (const d of sp.defenses) add(true, d === 'spiny' ? 'Spiny defence' : d === 'shelled' ? 'Hard shell' : 'Toxic to eat');
  return [...new Set(out)];
}

/** How the organism lives, as field notes. */
export function behaviour(sp: SpeciesDef): string[] {
  const out: string[] = [];
  out.push(
    sp.diet === 'none' ? 'Absorbs dissolved nutrients and light; never hunts.'
      : sp.diet === 'nutrients' ? 'Grazes on drifting nutrients.'
        : sp.diet === 'prey' ? 'An active predator of smaller organisms.'
          : 'Grazes, and hunts smaller cells opportunistically.');
  if (sp.sessile) out.push('Anchored in place, waiting for food to come to it.');
  if (sp.lunge) out.push('Stalks its prey, then strikes in a sudden lunge.');
  if (sp.aggression > 0.7) out.push('Aggressive: it will pursue you when hungry.');
  if (sp.schooling > 0.5) out.push('Gathers in shoals with its own kind.');
  if (sp.fear > 0.75) out.push('Skittish: flees anything larger than itself.');
  if (!sp.sessile && (sp.look.body === 'cell' || sp.look.body === 'rod') && sp.category !== 'predator' && sp.category !== 'rare') out.push('Reproduces by binary fission.');
  if (sp.carrion) out.push('Carrion: too big to swallow, but anything that touches it can feed.');
  if (sp.ventBound) out.push('Lives only in the scalding water around hydrothermal vents.');
  if (sp.habitat === 'land') out.push('A creature of dry land.');
  if (sp.habitat === 'both') out.push('Moves freely between water and land.');
  return out;
}

export function habitat(sp: SpeciesDef): { zone: ZoneId; name: string; w: number }[] {
  const entries = (Object.entries(sp.zones) as [ZoneId, number][]).filter(([, w]) => w > 0);
  const max = Math.max(...entries.map(([, w]) => w), 0.001);
  return entries.sort((a, b) => b[1] - a[1]).map(([zone, w]) => ({ zone, name: ZONES[zone].name, w: w / max }));
}

const sharesEra = (a: SpeciesDef, b: SpeciesDef) => a.eras.some((e) => b.eras.includes(e));
const avg = (s: SpeciesDef) => (s.size[0] + s.size[1]) / 2;
function canHunt(a: SpeciesDef, b: SpeciesDef) {
  if (a.id === b.id || (a.diet !== 'prey' && a.diet !== 'both')) return false;
  if (!sharesEra(a, b)) return false;
  const ratio = a.category === 'predator' ? 0.85 : 0.6;
  if (avg(b) > avg(a) * ratio) return false;
  if (b.defenses.includes('spiny') && avg(b) > avg(a) * 0.4) return false;
  return true;
}

export interface Relations { relatives: SpeciesDef[]; preysOn: SpeciesDef[]; huntedBy: SpeciesDef[] }

export function relations(sp: SpeciesDef): Relations {
  const clade = cladeOf(sp).key;
  return {
    relatives: SPECIES.filter((s) => s !== sp && cladeOf(s).key === clade).slice(0, 6),
    preysOn: SPECIES.filter((s) => canHunt(sp, s)).sort((a, b) => avg(b) - avg(a)).slice(0, 5),
    huntedBy: SPECIES.filter((s) => canHunt(s, sp)).sort((a, b) => avg(a) - avg(b)).slice(0, 5),
  };
}

/** Specimen catalogue number (stable: species order in the data). */
export const specimenNo = (sp: SpeciesDef) => String(SPECIES.indexOf(sp) + 1).padStart(2, '0');
