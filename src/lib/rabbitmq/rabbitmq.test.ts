import { describe, expect, it } from 'vitest';
import { RabbitRoutingSim, HOP_MS } from '../sim/rabbitRoutingSim';
import { WorkQueueSim } from '../sim/workQueueSim';
import { matchTopic, route, type Binding } from './routing';

describe('topic matching', () => {
  it.each([
    ['*.orange.*', 'quick.orange.rabbit', true],
    ['*.orange.*', 'quick.orange.fox', true],
    ['*.orange.*', 'lazy.brown.fox', false],
    ['*.orange.*', 'orange', false],
    ['*.*.rabbit', 'quick.orange.rabbit', true],
    ['*.*.rabbit', 'quick.orange.new.rabbit', false],
    ['lazy.#', 'lazy', true],
    ['lazy.#', 'lazy.orange.new.rabbit', true],
    ['lazy.#', 'quick.lazy', false],
    ['#', 'anything.at.all', true],
    ['#.fox', 'fox', true],
    ['#.fox', 'quick.brown.fox', true],
    ['a.#.z', 'a.z', true],
    ['a.#.z', 'a.b.c.z', true],
    ['a.*.z', 'a.z', false],
  ])('%s vs %s → %s', (pattern, key, expected) => {
    expect(matchTopic(pattern, key)).toBe(expected);
  });
});

describe('route', () => {
  // The bindings from the official "Topics" tutorial.
  const topic: Binding[] = [
    { queue: 'Q1', key: '*.orange.*' },
    { queue: 'Q2', key: '*.*.rabbit' },
    { queue: 'Q2', key: 'lazy.#' },
  ];

  it.each([
    ['quick.orange.rabbit', ['Q1', 'Q2']],
    ['lazy.orange.elephant', ['Q1', 'Q2']],
    ['quick.orange.fox', ['Q1']],
    ['lazy.brown.fox', ['Q2']],
    ['lazy.pink.rabbit', ['Q2']], // matches two bindings, delivered once
    ['quick.brown.fox', []],
    ['quick.orange.new.rabbit', []],
    ['lazy.orange.new.rabbit', ['Q2']],
  ])('topic: %s → %j', (key, queues) => {
    expect(route('topic', topic, key)).toEqual(queues);
  });

  it('direct: exact match only', () => {
    const bindings: Binding[] = [
      { queue: 'errors', key: 'error' },
      { queue: 'all', key: 'info' },
      { queue: 'all', key: 'error' },
    ];
    expect(route('direct', bindings, 'error')).toEqual(['errors', 'all']);
    expect(route('direct', bindings, 'info')).toEqual(['all']);
    expect(route('direct', bindings, 'err')).toEqual([]);
  });

  it('fanout: every bound queue, key ignored', () => {
    const bindings: Binding[] = [
      { queue: 'a', key: '' },
      { queue: 'b', key: 'whatever' },
    ];
    expect(route('fanout', bindings, 'x.y')).toEqual(['a', 'b']);
  });
});

describe('RabbitRoutingSim', () => {
  it('delivers to matching queues after two hops and counts unroutable messages', () => {
    const sim = new RabbitRoutingSim('direct');
    sim.publish('error');
    sim.publish('debug');
    sim.advance(2 * HOP_MS - 1);
    expect(sim.delivered).toBe(0);
    sim.advance(2);
    expect(sim.delivered).toBe(2); // errors + all-logs
    expect(sim.dropped).toBe(1);
  });

  it('uses edited binding keys', () => {
    const sim = new RabbitRoutingSim('topic');
    sim.setBindingKeys('orange', ['#.fox']);
    expect(sim.publish('quick.brown.fox').queues).toEqual(['orange']);
  });
});

describe('WorkQueueSim', () => {
  const runToEnd = (prefetch: number) => {
    const sim = new WorkQueueSim(prefetch);
    sim.publish(10);
    let maxUnacked = 0;
    for (let i = 0; i < 400 && sim.finishedAt === null; i++) {
      sim.advance(100);
      maxUnacked = Math.max(maxUnacked, ...sim.workers.map((w) => w.unacked.length));
    }
    return { sim, maxUnacked };
  };

  it('with unlimited prefetch, round-robin gives one worker all the heavy tasks', () => {
    const sim = new WorkQueueSim(0);
    sim.publish(10);
    expect(sim.workers[0].unacked.map((t) => t.id)).toEqual([1, 3, 5, 7, 9]);
    expect(sim.workers[1].unacked.map((t) => t.id)).toEqual([2, 4, 6, 8, 10]);
  });

  it('prefetch = 1 never gives a worker more than one unacked task, and finishes sooner', () => {
    const unlimited = runToEnd(0);
    const fair = runToEnd(1);
    expect(fair.maxUnacked).toBe(1);
    expect(fair.sim.finishedAt!).toBeLessThan(unlimited.sim.finishedAt!);
  });

  it('processes every task exactly once', () => {
    for (const prefetch of [0, 1, 3]) {
      const { sim } = runToEnd(prefetch);
      expect(sim.totalDone).toBe(10);
      expect(sim.queue).toHaveLength(0);
    }
  });
});
