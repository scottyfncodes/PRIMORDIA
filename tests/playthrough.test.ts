import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { playthrough } from './playthrough';
import type { Strategy } from './bot';

// Long, instrumented playthroughs: PLAYTHROUGH=1 PT_STRATS=predator,defender PT_SEEDS=3 PT_SECONDS=10800 PT_ERA=1 PT_OUT=file.jsonl
const run = !!process.env.PLAYTHROUGH;
describe.skipIf(!run)('instrumented playthroughs', () => {
  const strats = (process.env.PT_STRATS || 'predator,defender,opportunist,phototroph').split(',') as Strategy[];
  const seeds = Number(process.env.PT_SEEDS || 2);
  for (const st of strats) {
    it(`${st}`, () => {
      for (let k = 0; k < seeds; k++) {
        const r = playthrough(st, Number(process.env.PT_SECONDS || 3600), 1009 * (k + 1) + st.length * 7919, Number(process.env.PT_ERA || 1));
        if (process.env.PT_OUT) appendFileSync(process.env.PT_OUT, JSON.stringify(r) + '\n');
        expect(r.eras.length).toBeGreaterThan(0);
      }
    }, 24 * 3600 * 1000);
  }
});
