import { clamp } from '../engine/math';
import { formFor, FORM_BY_ID, type FormDef } from './eras';
import type { Player } from './player';
import type { TraitLevels } from './traits';

/**
 * The way home. When a life ends the camera falls into the body and finds the one it came from inside it,
 * and the one before that, back to the single cell every lineage starts as. This module is the clock and
 * the itinerary; the game dresses the world for each stop and the renderer flies the camera.
 */

/** When each era's life swam, in millions of years ago. */
export const MYA = [3800, 1800, 800, 518, 420, 365, 280, 100, 66, 50];

/** "3.8 billion years ago", "365 million years ago". */
export function fmtAgo(mya: number): string {
  return mya >= 995 ? `${(mya / 1000).toFixed(1)} billion years ago` : `${Math.round(mya)} million years ago`;
}

export interface Stop {
  era: number;
  form: FormDef;
  /** every mutation carried by the end of this era */
  traits: TraitLevels;
  /** the mutations grown during it, in order */
  gained: string[];
}

/** The lineage from its last body back to the bare first cell. */
export function stopsOf(history: Player['history']): Stop[] {
  const traits: TraitLevels = {};
  const stops = history.map((h) => {
    for (const id of h.traits) traits[id] = (traits[id] || 0) + 1;
    return { era: h.era, form: FORM_BY_ID[h.formId] || formFor(1, 'opportunist'), traits: { ...traits }, gained: h.traits };
  });
  return [{ era: 1, form: formFor(1, 'opportunist'), traits: {}, gained: [] }, ...stops].reverse();
}

/** Fractions of a stop: the body swims up out of the dark, is seen, and is entered. */
const ARRIVE = 0.3, DIVE = 0.68;
/** Zoom relative to the framing of play: how far away a body is first seen, how close it is held, how deep the dive goes. */
const FAR = 0.2, NEAR = 2.1, DEEP = 24, HOME = 1.9;
const lerpLog = (a: number, b: number, k: number) => a * Math.pow(b / a, clamp(k, 0, 1));
const smooth = (k: number) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };

export class Descent {
  i = 0;
  t: number;
  /** colour of the body last passed through */
  tint = '#0a3a40';
  /** seconds spent with each body: brisk after a death, unhurried when a finished lineage looks back */
  readonly pace: number;

  constructor(readonly stops: Stop[], readonly full: boolean) {
    this.pace = full ? 3.8 : 1.35;
    // after a death the body has already been looked at: go straight in
    this.t = full ? 0 : this.pace * DIVE;
  }

  get stop() { return this.stops[this.i]; }
  get last() { return this.i === this.stops.length - 1; }
  /** progress through the current stop */
  get k() { return this.t / this.pace; }
  /** home: the first cell is in view and the lineage can be summed up */
  get settled() { return this.last && this.t > (this.full ? 3.6 : 1.6); }

  /** 0..1 how far the first cell has moved aside for the summary of the life it follows. */
  get aside() { return this.last ? smooth((this.t - (this.full ? 3 : 1.1)) / 1.1) : 0; }

  /** Advance the clock; true when the next body has to be put in place. */
  advance(dt: number): boolean {
    this.t += dt;
    if (this.last || this.t < this.pace) return false;
    this.i++; this.t = 0;
    return true;
  }
  /** Go straight home. True when that needs a new body. */
  skip(): boolean {
    if (this.last) { this.t = Math.max(this.t, this.pace * 4); return false; }
    this.i = this.stops.length - 1; this.t = 0;
    return true;
  }

  /** Camera zoom relative to play. */
  get zoom(): number {
    const k = this.k;
    if (this.last) return lerpLog(FAR, HOME, 1 - Math.pow(1 - clamp(this.t / (this.full ? 2.6 : 1.1), 0, 1), 3));
    // the first body starts from wherever play left it
    const near = this.i ? NEAR : this.full ? NEAR * 0.8 : 1;
    if (k < ARRIVE) return this.i ? lerpLog(FAR, near, 1 - Math.pow(1 - k / ARRIVE, 3)) : lerpLog(1, near, smooth(k / ARRIVE));
    if (k < DIVE) return near * (1 + 0.12 * (k - ARRIVE) / (DIVE - ARRIVE));
    return lerpLog(near * (this.i || this.full ? 1.12 : 1), DEEP, Math.pow((k - DIVE) / (1 - DIVE), 2));
  }
  /** 0..1 how much of the view is inside a body (1 at the moment one becomes the next). */
  get inside(): number {
    if (!this.last && this.k > DIVE) return smooth(((this.k - DIVE) / (1 - DIVE) - 0.55) / 0.42);
    const out = this.last ? this.t / 0.9 : this.k / ARRIVE;
    return this.i ? 1 - smooth(out / 0.75) : 0;
  }
  /** 0..1 visibility of the caption (after a death the first one is the epitaph, gone as the body is entered). */
  get caption(): number {
    if (!this.i && !this.full) return 1 - smooth((this.k - DIVE) / 0.16);
    const k = this.k, inK = smooth((k - 0.1) / 0.14);
    return this.last ? inK : inK * (1 - smooth((k - DIVE) / 0.12));
  }
  /** Millions of years ago, running backwards as a body is entered. */
  get mya(): number {
    const at = (i: number) => MYA[this.stops[clamp(i, 0, this.stops.length - 1)].era - 1];
    const here = at(this.i), mid = (j: number) => Math.sqrt(here * at(j));
    if (!this.last && this.k > DIVE) return lerpLog(here, mid(this.i + 1), (this.k - DIVE) / (1 - DIVE));
    return this.i ? lerpLog(mid(this.i - 1), here, smooth(this.k / ARRIVE)) : here;
  }
}
