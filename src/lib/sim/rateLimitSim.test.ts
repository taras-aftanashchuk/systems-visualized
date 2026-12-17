import { describe, expect, it } from 'vitest';
import { RateLimitSim } from './rateLimitSim';
import { applyScenario, SCENARIOS } from './scenarios';

const ALL = ['token-bucket', 'fixed-window', 'sliding-log', 'sliding-counter'] as const;

describe('RateLimitSim', () => {
  it('generates steady traffic at the requested rate', () => {
    const sim = new RateLimitSim({ algorithms: ['sliding-log'], config: { limit: 100, windowMs: 1000 } });
    sim.setTraffic('steady', 4);
    sim.advance(10_000);
    expect(sim.events).toHaveLength(40);
  });

  it('is deterministic for a given seed, regardless of frame size', () => {
    const run = (step: number) => {
      const sim = new RateLimitSim({ algorithms: [...ALL], config: { limit: 5, windowMs: 2000 }, seed: 9 });
      sim.setTraffic('random', 6);
      for (let t = 0; t < 20_000; t += step) sim.advance(step);
      return sim.events.map((e) => [e.t, e.decisions.map((d) => d.allowed)]);
    };
    expect(run(16)).toEqual(run(250));
  });

  it('feeds the same request to every lane', () => {
    const sim = new RateLimitSim({ algorithms: [...ALL], config: { limit: 3, windowMs: 1000 } });
    sim.burst(6, 10);
    sim.advance(1000);
    expect(sim.events).toHaveLength(6);
    for (const e of sim.events) expect(e.decisions).toHaveLength(4);
    expect(sim.stats.map((s) => s.allowed + s.denied)).toEqual([6, 6, 6, 6]);
  });

  it('drops history older than historyMs', () => {
    const sim = new RateLimitSim({
      algorithms: ['fixed-window'],
      config: { limit: 5, windowMs: 1000 },
      historyMs: 5000,
    });
    sim.setTraffic('steady', 2);
    sim.advance(20_000);
    expect(sim.events[0].t).toBeGreaterThanOrEqual(15_000);
  });

  it('boundary scenario: fixed window lets 2× limit through, sliding log does not', () => {
    const sim = new RateLimitSim({ algorithms: [...ALL], config: { limit: 10, windowMs: 5000 } });
    applyScenario(
      sim,
      SCENARIOS.find((s) => s.id === 'boundary')!,
    );
    sim.advance(8000);
    const allowed = Object.fromEntries(ALL.map((a, i) => [a, sim.stats[i].allowed]));
    expect(allowed['fixed-window']).toBe(20);
    expect(allowed['sliding-log']).toBe(10);
    expect(allowed['token-bucket']).toBeLessThan(15);
    expect(allowed['sliding-counter']).toBeLessThan(13);
  });
});
