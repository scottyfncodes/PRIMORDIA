import { ERAS, MAX_PLAYABLE_ERA } from '../src/game/eras';
import type { Game } from '../src/game/game';
import { runBot, type Strategy } from './bot';
import { patchDnaSources } from './playthrough';

/**
 * One autopilot life as a GITCRAFT playthrough trace (v1, JSONL; see GITCRAFT docs/studio.md, testcraft_playthroughs).
 * Stages are eras. A life is complete when it is fully grown in the last playable era (the game's own `frontier`
 * milestone); the trace ends there. `progress` is PRIMORDIA's own measure of how far through an era the life is: half growth, half the
 * mutations still needed to leap. The autopilot (tests/bot.ts) and its strategies stay here; GITCRAFT only reads the trace.
 * Simulated evidence: the bot is a probe, not the player the game is tuned for.
 */
const EVERY = 5; // simulated seconds between samples (gains are batched over the same window)

export function trace(strategy: Strategy, seconds: number, seed: number, startEra = 1): string[] {
  patchDnaSources();
  const out: Record<string, unknown>[] = [{ type: 'run', game: 'primordia', strategy, seed, limit_s: seconds, start_era: startEra }];
  const r1 = (x: number) => Math.round(x * 10) / 10, r3 = (x: number) => Math.round(x * 1000) / 1000;
  let era = -1, m0 = 0, next = 0, traits = -1, eggs = 0, frontier = -1;
  let dna: Record<string, number> = {};
  const flush = (t: number) => { for (const [source, amount] of Object.entries(dna)) if (amount > 0) out.push({ type: 'gain', t: r1(t), resource: 'dna', amount: r3(amount), source }); dna = {}; };
  const res = runBot(strategy, seconds, seed, startEra, (g: Game) => {
    const p = g.player, t = g.run.time;
    const gg = g as unknown as { __onDna?: (s: string, d: number) => void };
    if (!gg.__onDna) gg.__onDna = (s, d) => { dna[s] = (dna[s] || 0) + d; };
    if (p.eraIndex !== era) {
      flush(t);
      era = p.eraIndex; m0 = p.mutationCount;
      out.push({ type: 'stage', t: r1(t), stage: `Era ${ERAS[era - 1].numeral}`, index: era, form: p.form.name });
      if (traits >= 0) out.push({ type: 'event', t: r1(t), kind: 'leap', id: String(era) });
    }
    const n = p.mutationCount;
    if (traits >= 0 && n > traits) for (const id of p.history[p.history.length - 1].traits.slice(-(n - traits))) out.push({ type: 'event', t: r1(t), kind: 'mutation', id });
    traits = n;
    if (p.eggsUsed > eggs) { out.push({ type: 'event', t: r1(t), kind: 'revive' }); eggs = p.eggsUsed; }
    if (t >= next) {
      next = t + EVERY;
      flush(t);
      const need = Math.max(1, p.era.mutationsToLeap - m0);
      const progress = era >= MAX_PLAYABLE_ERA ? Math.min(1, p.growthFrac) : 0.5 * Math.min(1, p.growthFrac) + 0.5 * Math.min(1, Math.max(0, n - m0) / need);
      out.push({ type: 'sample', t: r1(t), progress: r3(progress), alive: g.state !== 'dead',
                 resources: { energy: r3(p.energy / p.maxEnergy), hp: r3(p.hp / p.maxHp), dna: r1(p.dna) } });
    }
    if (g.run.milestones.includes('frontier')) { frontier = t; return true; }
  });
  const t = Math.max(frontier >= 0 ? frontier : res.time, ...out.map((o) => (typeof o.t === 'number' ? o.t : 0)));
  flush(t);
  const died = res.cause !== 'alive';
  out.push({ type: 'end', t: r1(t), outcome: died ? 'died' : frontier >= 0 ? 'completed' : 'timeout', ...(died ? { cause: res.cause } : {}) });
  return out.map((o) => JSON.stringify(o));
}
