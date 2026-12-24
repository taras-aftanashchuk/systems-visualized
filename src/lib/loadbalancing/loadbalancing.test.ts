import { describe, expect, it } from 'vitest';
import { createRng } from '../sim/rng';
import { LoadBalancerSim } from '../sim/loadBalancerSim';
import { QueueSim, SERVICE_MS } from '../sim/queueSim';
import { LeastConnections, PowerOfTwoChoices, RandomChoice, RoundRobin, type ServerView } from '.';
import { mm1MeanMs, mm1P99Ms, percentile } from './stats';

const views = (...inFlight: number[]): ServerView[] => inFlight.map((n) => ({ inFlight: n }));

describe('balancers', () => {
  it('round robin takes turns whatever the load', () => {
    const rr = new RoundRobin();
    const picks = Array.from({ length: 6 }, () => rr.pick(views(9, 0, 0)));
    expect(picks).toEqual([0, 1, 2, 0, 1, 2]);
  });

  it('random spreads picks roughly evenly', () => {
    const r = new RandomChoice(createRng(1));
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < 4000; i++) counts[r.pick(views(0, 0, 0, 0))]++;
    for (const c of counts) expect(c).toBeGreaterThan(900);
  });

  it('least connections picks the least busy server', () => {
    const lc = new LeastConnections();
    expect(lc.pick(views(3, 1, 2))).toBe(1);
    expect(lc.pick(views(0, 5, 5))).toBe(0);
  });

  it('least connections shares ties instead of always picking server 0', () => {
    const lc = new LeastConnections();
    const picks = Array.from({ length: 4 }, () => lc.pick(views(0, 0, 0, 0)));
    expect(new Set(picks).size).toBe(4);
  });

  it('power of two choices never picks the single busiest server', () => {
    const p2c = new PowerOfTwoChoices(createRng(3));
    for (let i = 0; i < 2000; i++) expect(p2c.pick(views(1, 9, 2, 0))).not.toBe(1);
  });

  it('power of two choices compares two different servers', () => {
    // With two servers it always sees both, so it always takes the idle one.
    const p2c = new PowerOfTwoChoices(createRng(4));
    for (let i = 0; i < 200; i++) expect(p2c.pick(views(5, 0))).toBe(1);
  });
});

describe('percentile', () => {
  it('uses the nearest rank', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(percentile(values, 50)).toBe(50);
    expect(percentile(values, 99)).toBe(99);
    expect(percentile([7], 99)).toBe(7);
    expect(percentile([], 99)).toBe(0);
  });
});

describe('load balancer simulation', () => {
  const ALL = ['round-robin', 'random', 'least-connections', 'power-of-two'] as const;

  it('every balancer sees exactly the same traffic', () => {
    const sim = new LoadBalancerSim([...ALL]);
    sim.advance(30_000);
    const arrived = sim.clusters.map((c) => c.servers.reduce((n, s) => n + s.done, 0) + c.inFlight());
    expect(new Set(arrived).size).toBe(1);
    expect(arrived[0]).toBeGreaterThan(300);
  });

  it('gives the same result for one big step or many frames', () => {
    const a = new LoadBalancerSim(['least-connections']);
    const b = new LoadBalancerSim(['least-connections']);
    a.advance(20_000);
    for (let i = 0; i < 1200; i++) b.advance(20_000 / 1200);
    expect(b.clusters[0].servers.map((s) => s.done)).toEqual(a.clusters[0].servers.map((s) => s.done));
  });

  it('round robin overloads a slow server that load-aware balancers avoid', () => {
    // Defaults: 14 req/s, server D four times slower. D can finish 2 / 0.8 s = 2.5 req/s,
    // but round robin sends it a quarter of the traffic: 3.5 req/s.
    const sim = new LoadBalancerSim([...ALL]);
    sim.advance(60_000);
    const [rr, random, lc, p2c] = sim.clusters;
    const slowBacklog = (c: (typeof sim.clusters)[number]) => c.servers[3].waiting.length;
    expect(slowBacklog(rr)).toBeGreaterThan(30);
    expect(slowBacklog(random)).toBeGreaterThan(10);
    expect(slowBacklog(lc)).toBeLessThan(3);
    expect(slowBacklog(p2c)).toBeLessThan(5);
    expect(lc.p99()).toBeLessThan(rr.p99() / 5);
    expect(p2c.p99()).toBeLessThan(rr.p99() / 5);
  });

  it('with healthy servers and light load, every balancer does fine', () => {
    const sim = new LoadBalancerSim([...ALL], { rate: 10, slow: false });
    sim.advance(60_000);
    for (const c of sim.clusters) expect(c.p99()).toBeLessThan(2000);
  });

  it('turning traffic off lets every queue drain', () => {
    const sim = new LoadBalancerSim(['round-robin']);
    sim.advance(20_000);
    sim.setRate(0);
    sim.advance(120_000);
    expect(sim.clusters[0].inFlight()).toBe(0);
  });
});

describe('queueing (M/M/1)', () => {
  it('matches the theory for the average time in the system', () => {
    for (const u of [30, 50, 70]) {
      const q = new QueueSim(u);
      q.advance(3_000_000); // 50 virtual minutes
      const theory = mm1MeanMs(SERVICE_MS, u / 100);
      expect(Math.abs(q.meanMs() - theory) / theory).toBeLessThan(0.15);
    }
  });

  it('p99 is about 4.6 × the mean and explodes near full utilization', () => {
    expect(mm1P99Ms(100, 0.5) / mm1MeanMs(100, 0.5)).toBeCloseTo(Math.log(100));
    expect(mm1MeanMs(100, 0.5)).toBe(200);
    expect(mm1MeanMs(100, 0.9)).toBeCloseTo(1000);
    expect(mm1MeanMs(100, 0.95)).toBeCloseTo(2000);
  });

  it("obeys Little's law: requests in the system = arrival rate × time in the system", () => {
    const q = new QueueSim(60);
    q.advance(3_000_000);
    const littlesL = (q.measuredRate() / 1000) * q.meanMs();
    expect(Math.abs(q.meanInSystem() - littlesL) / littlesL).toBeLessThan(0.1);
  });
});
