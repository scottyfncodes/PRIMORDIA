import { writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Strategy } from './bot';
import { trace } from './trace';

// The driver GITCRAFT's testcraft_playthroughs runs once per strategy × seed (it sets PT_STRATEGY, PT_SEED, PT_SECONDS and
// PT_OUT): one autopilot life written as a playthrough trace v1. Skipped unless PT_OUT is set.
const out = process.env.PT_OUT;
describe.skipIf(!out)('playthrough trace (GITCRAFT trace v1)', () => {
  it('writes one life', () => {
    const lines = trace((process.env.PT_STRATEGY || 'predator') as Strategy, Number(process.env.PT_SECONDS || 3600), Number(process.env.PT_SEED || 1), Number(process.env.PT_ERA || 1));
    writeFileSync(out!, lines.join('\n') + '\n');
    expect(lines.length).toBeGreaterThan(2);
  }, 24 * 3600 * 1000);
});
