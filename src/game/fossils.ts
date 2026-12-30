import type { TraitLevels } from './traits';
import { ERAS, FORM_BY_ID } from './eras';

/**
 * Every life that ends is laid down in the rock. Later lives can come across it: the stone keeps the body that
 * life had actually grown into, what it carried and how it ended.
 */
export interface Fossil {
  /** which life it was (the count of lives ended, this one included) */
  run: number;
  era: number;
  form: string;
  traits: TraitLevels;
  /** how it ended, as told at the time */
  fate: string;
  time: number;
  found?: boolean;
}

/** The rock keeps only so much: found stones are worn away first, oldest first. */
const KEPT = 14;
/** Before hard parts, a body leaves a trace only a microscope finds; from Era IV it leaves bones or shell. */
const HARD_PARTS = 4;

export function layDown(list: Fossil[], f: Fossil): Fossil[] {
  const out = [...list, f];
  while (out.length > KEPT) {
    const worn = out.findIndex((x) => x.found);
    out.splice(worn >= 0 ? worn : 0, 1);
  }
  return out;
}

/** A stored fossil can come from an edited or older save: keep only what can be drawn. */
export function readable(f: Fossil | undefined): f is Fossil {
  return !!f && FORM_BY_ID[f.form]?.era === f.era && !!ERAS[f.era - 1]?.playable && typeof f.run === 'number' && !!f.traits && typeof f.traits === 'object';
}

/** The life the rocks of this era give back: the one that got furthest, and of those the latest. */
export function buried(list: Fossil[] | undefined, era: number): Fossil | null {
  let best: Fossil | null = null;
  for (const f of list || []) {
    if (!readable(f) || f.found || f.era > era || (era >= HARD_PARTS && f.era < HARD_PARTS)) continue;
    if (!best || f.era > best.era || (f.era === best.era && f.run > best.run)) best = f;
  }
  return best;
}

export const FOSSIL_HINT = 'Something is pressed into that stone. Rest beside it';

const COUNT = ['', '', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
/** "Your last life", "Three lives ago": seen from life number `now`. */
export function livesAgo(f: Fossil, now: number): string {
  const n = Math.max(1, now - f.run);
  return n === 1 ? 'Your last life' : `${COUNT[n] || n} lives ago`;
}
