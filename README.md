# PRIMORDIA

A mobile-first evolutionary survival arcade game. Begin as a single cell in a primordial sea — explore, eat, grow, mutate, evolve, survive.

**Playable eras:** I Primordial Life → II Complex Cells → III Multicellular Life → IV Early Aquatic Life (animal body plans: eyes, fins, claws, carapace, ink) → V Vertebrate Life (jaws, scales, lobe fins, electroreception, sharks and armoured titans) → VI Land Transition (a coastline appears: breath, legs, lungs and a land ecosystem) → VII Age of Reptiles (the land grows into a continent: sails, horns, serrated teeth, warm blood, gorgons, tusked grazers and river stalkers) → VIII Age of Dinosaurs (conifer forest and a lake at the heart of the continent: feathers, killing claws, bone armour, tail clubs, a ROAR that routs hunters, sickle-claw packs, tyrant kings, longneck titans, and plesiosaurs, ichthyosaurs and ammonites offshore) → IX The Great Extinction (an asteroid impact played as a catastrophe, not a metamorphosis: fire, ash and a long winter on the same continent; choose a survivor lineage — crocodyliform, turtle, burrowing mammal or seed-eating bird; fur, burrowing, torpor, small bodies, scavenging fallen titans, wildfires to avoid) → X Age of Mammals (rain returns, a river runs from the lake to the sea, broadleaf forest and grass; creodonts, brontotheres, primates and dawn horses; kin that travel with you, climbing, endurance, larger brains, walking whales).

## Art direction
*An entire universe inside a drop of water.* Eras I–III are rendered as if under a darkfield microscope: phase-contrast halos, translucent bilayer membranes, streaming cytoplasm, nuclei with ER and chromatin, food vacuoles digesting what you eat, binary fission, and lysis when cells die. The water itself is alive (`src/render/microcosm.ts`), with out-of-focus distant organisms, drifting molecules and debris, fluid flow, Brownian specks and chemical reactions, each region with its own character. Every mutation visibly morphs the body, and a micrograph scale bar tracks your size. The Codex is a field journal with specimen plates, taxonomy, behaviour, habitat, relationships and a Tree of Life of every form a lineage can take.

**On land** (Eras VI–VIII, `src/render/terrain.ts`) the world is drawn from above as living ground: soil whose colour drifts from meadow to bare earth, a beach that grades from dry sand to the wet edge with swash running up it, and plant life that changes with the era: moss and lichen on the first bare shores, ferns and cycads on the red earth of the reptile age, conifer forest in the age of dinosaurs. Tall crowns pass over the animals and thin out above the player; cloud shadows cross the ground, and in Era VIII so does the shadow of something flying. Out of the water a body is no longer a lit membrane: it is hide, drawn like a plate in a natural-history atlas (`src/render/tetrapod.ts`): an ink contour, countershading, scales, feathers or fur, coat patterns, and a skull, neck, barrel and tail of each animal's own proportions. Limbs are two bones and a foot, solved from where each foot is planted: a sprawler swings its body, an upright walker carries it, a biped strides. After the impact the land is ash, charred snags and bones under a brown sky; in the age of mammals it greens again, with a river, reed beds and broadleaf forest.

**Light.** Everything that is not alive is painted by one fragment shader (`src/render/world.ts`, `worldShader.ts`): fluid under the condenser, sea floor and caustics, surf, sand, soil and turf. It reads the simulation's own coastline as a distance field, so what you see is where you can stand. Boulders and vents (`stone.ts`) are sculpted as height fields and lit per pixel. The sun is always at the upper left, for ground, stone and animals alike. The 2D painters remain as the fallback: without WebGL2, or when a slow device has stepped quality down to the floor, the ground and water are drawn in Canvas 2D.

**The interface** is the instrument you are looking through: engraved scales, culture dishes, and one warm paper label for the action that matters on each screen.

## Evolving
Eat to grow; each quarter of growth is a visible step. Spend DNA on mutations that change both body and behaviour. When fully grown with enough mutations, the helix becomes **Leap**: choose between two branches of the tree of life (each body plan carries an inherited gift), then watch the metamorphosis: endosymbiosis, cell division, gastrulation, a backbone, limbs, an egg that cracks from within, a crown of feathers.

**Forks.** The first cell is asked three questions: how will it move (Flagellum or Cilia), how will it feed (Pseudopods or Chloroplasts), how will it stay alive (Protective Membrane or Chemoreceptors). Each answer closes the other for good, so there are eight possible first cells and a lineage is somebody from its first minute. Later forks (hooves or grasping hands, bone armour or hollow bones…) are shown the same way: a choice that closes a door always appears beside the door it closes.

**The way home** (`src/game/descent.ts`). Every life ends by falling back through itself. The view enters the body and finds the ancestor it came from inside, then that one's ancestor, while the date runs back and the scale bar shrinks from metres to micrometres, until a single cell is left. That cell is the next life: *Begin again* starts it where it floats. A lineage that reaches full size in Era X is offered the same journey unhurried, as its ending: **Look back**, or keep living. A tap skips it; with reduced motion the bodies give way to one another without the flight.

**Fossils of your own lives** (`src/game/fossils.ts`, `src/render/fossilStone.ts`). Every life that changed is laid down in the rock, and a later one can come across it: a split slab lying ahead, uncovered by resting beside it. The stone holds the body that life had really grown (its skeleton, shell segments or cell walls, drawn from the same look data), and reads out how long ago it was and how it ended. It pays part of the next change, once. Found stones stay in the Codex under Records. Cells are only found while life is small; from Era IV hard parts last into every later age.

**The impact winter** (Era IX) is a crossing from one fallen giant to the next. There is always another within a walk, its scent drifts in from the side it lies on, and it pays DNA with every quarter stripped from it. An opened carcass also carries on the wind: every hunter on land turns toward it, so a meal is a question of when to leave.

## Assets made with GITCRAFT
| Asset | Tool | Source | Output |
|---|---|---|---|
| 3D microorganism loops (diatom, radiolarian, volvox, hydromedusa, comb jelly) | MeshCraft (Blender 5.2, Cycles) via `run_script` | `design/gitcraft/specimens.py`, packed by `build_sheets.py` | `public/assets/life/*-soft.webp` |
| Interface icon set (14 icons) | VectorCraft | `design/gitcraft/icons.py`, `icons/primordia-icons.vectorcraft`, `build_icons.py` | `src/ui/icons.ts` |
| Looping caustic light | Python (numpy photon splatting) | `design/scripts/caustics.py` | `public/assets/fx/caustics.webp` |
| Burrow ability icon and the six mutation-category icons | VectorCraft | `design/gitcraft/icons.py` | `src/ui/icons.ts` |
| Silhouette audit of the land animals, before and after the anatomy pass | TestCraft `silhouettes` | `design/gitcraft/silhouettes/{before,after}` | `design/gitcraft/silhouettes/report/` |

Everything else (organisms, terrain and plants, effects, audio) is procedural at runtime; land plants are painted once into sprites when first needed.

## Play
- **iPhone / touch:** drag on the left of the screen to swim (floating joystick). Buttons on the right: **Burst** plus any abilities you evolve. Tap the glowing **DNA helix** to evolve.
- **Settings:** Vibration (short buzzes on bites, leaps and death) and **Gentle Tides**, an assist mode with 40% less damage and slower hunger.
- **Desktop:** WASD / arrows to swim, Space to burst, Q/E/R/F/T/G/C/X/Z for abilities, V to evolve, Esc to pause. You can also hold the mouse to swim toward the cursor.

## Develop
```bash
npm install
npm run dev      # local dev server
npm test         # unit tests
npm run test:balance  # autopilot runs of every lineage (BOT_SECONDS=3000 to reach Era VI; BOT_ERA=8 or 9 starts in a late era)
npm run build    # typecheck + production build to dist/
# instrumented lives, era by era (DNA sources, energy stress, deaths, dead ends), one JSON line per life:
PLAYTHROUGH=1 PT_STRATS=defender,phototroph PT_SEEDS=3 PT_SECONDS=14400 PT_ERA=1 PT_OUT=runs.jsonl npx vitest run tests/playthrough.test.ts
```

### Automated playthroughs with GITCRAFT TestCraft

`tests/trace.test.ts` writes one autopilot life as a GITCRAFT playthrough trace (v1) when `PT_OUT` is set:

```bash
PT_STRATEGY=defender PT_SEED=11 PT_SECONDS=14400 PT_OUT=life.jsonl node_modules/.bin/vitest run tests/trace.test.ts
```

GITCRAFT's `testcraft_playthroughs` runs it for every strategy × seed and reports, per era:
- how many lives reach and finish the era, and how long that takes;
- DNA income by source, and time spent low on energy;
- causes of death, lives stuck in an era, and stalls.

Request:

```json
{"project": ".", "command": ["node_modules/.bin/vitest", "run", "tests/trace.test.ts"],
 "strategies": ["predator", "defender", "opportunist", "phototroph"], "seeds": [11, 23], "seconds": 14400,
 "low": {"energy": 0.2}, "thresholds": "tests/playthrough.thresholds.json", "determinism": true}
```

PRIMORDIA keeps its own parts here:
- the autopilot and its strategies, in `tests/bot.ts`;
- its idea of progress through an era: half growth, half the mutations still needed to leap;
- its diagnostic limits, in `tests/playthrough.thresholds.json`.

GITCRAFT only reads the traces. These are simulated lives: a diagnostic instrument for pacing and dead ends, not a substitute for playing the game.

## Architecture
| Layer | Path | Notes |
|---|---|---|
| Engine | `src/engine/` | math, spatial hash grid, touch/keyboard input, procedural WebAudio |
| Simulation | `src/sim/` | environment fields (zones, light, currents, heat, thicket density), species data, pooled organisms & nutrients, ecosystem AI |
| Gameplay | `src/game/` | player, data-driven mutation traits, eras & forms, progression, persistence |
| Rendering | `src/render/` | Canvas 2D over a WebGL2 world shader: procedural organism drawing, parallax background, land terrain with baked plant sprites, cached glow sprites, pooled particles |
| UI | `src/ui/` | DOM HUD and menus (evolution chamber, era leap, field-journal codex, tree of life, lineage ribbon, the way home) |

Species taxonomy for the Codex lives in `src/game/codex.ts` (one clade entry per species; everything else is derived).

Adding a mutation = one entry in `src/game/traits.ts` (stats + look + text). Adding a species = one entry in `src/sim/species.ts`. Eras are declared in `src/game/eras.ts`; adding one = an `ERAS` entry, four `FORMS`, its traits, species, a score in `src/engine/music.ts`, codex clades, a metamorphosis in `src/render/metamorph.ts` and, on land, a biome in `src/render/terrain.ts`.
