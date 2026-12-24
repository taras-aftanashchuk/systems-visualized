import { describe, expect, it } from 'vitest';
import { KafkaSim, KEYS } from '../sim/kafkaSim';
import { rangeAssign } from './assignor';
import { murmur2, partitionForKey } from './partitioner';

const bytes = (s: string) => new TextEncoder().encode(s);

describe('murmur2 (port of the Kafka Java client)', () => {
  // Expected values from Kafka's own UtilsTest.testMurmur2.
  it.each([
    ['21', -973932308],
    ['foobar', -790332482],
    ['a-little-bit-long-string', -985981536],
    ['a-little-bit-longer-string', -1486304829],
    ['lkjh234lh9fiuh90y23oiuhsafujhadof229phr9h19h89h8', -58897971],
    ['abc', 479470107],
  ])('murmur2(%j) = %i', (input, expected) => {
    expect(murmur2(bytes(input))).toBe(expected);
  });

  it('maps a key to the same partition every time, within range', () => {
    for (const key of KEYS) {
      const p = partitionForKey(key, 6);
      expect(p).toBeGreaterThanOrEqual(0);
      expect(p).toBeLessThan(6);
      expect(partitionForKey(key, 6)).toBe(p);
    }
  });
});

describe('range assignor', () => {
  it('splits partitions into contiguous ranges, extras to the first consumers', () => {
    expect([...rangeAssign(6, [1, 2, 3, 4]).values()]).toEqual([[0, 1], [2, 3], [4], [5]]);
  });

  it('gives every partition to exactly one consumer', () => {
    for (let p = 1; p <= 8; p++) {
      for (let c = 1; c <= 10; c++) {
        const owned = [
          ...rangeAssign(
            p,
            Array.from({ length: c }, (_, i) => i + 1),
          ).values(),
        ].flat();
        expect(owned.sort((a, b) => a - b)).toEqual(Array.from({ length: p }, (_, i) => i));
      }
    }
  });

  it('leaves consumers beyond the partition count idle', () => {
    const idle = [...rangeAssign(3, [1, 2, 3, 4, 5]).values()].filter((parts) => parts.length === 0);
    expect(idle).toHaveLength(2);
  });
});

describe('KafkaSim', () => {
  it('sends every record with the same key to the same partition', () => {
    const sim = new KafkaSim({ partitions: 5, consumers: 0, produceRate: 50, keyMode: 'keys' });
    sim.advance(10_000);
    const partitionsByKey = new Map<string, Set<number>>();
    sim.partitions.forEach((p, i) => {
      for (const r of p.records) {
        if (!partitionsByKey.has(r.key!)) partitionsByKey.set(r.key!, new Set());
        partitionsByKey.get(r.key!)!.add(i);
      }
    });
    for (const parts of partitionsByKey.values()) expect(parts.size).toBe(1);
  });

  it('assigns offsets 0, 1, 2… per partition and consumes them in order', () => {
    const sim = new KafkaSim({ partitions: 3, consumers: 2, produceRate: 6, consumeRate: 10 });
    const seen = new Map<number, number[]>();
    let lastId = 0;
    for (let i = 0; i < 200; i++) {
      sim.advance(50);
      for (const c of sim.recent.filter((c) => c.id > lastId)) {
        seen.set(c.partition, [...(seen.get(c.partition) ?? []), c.offset]);
        lastId = c.id;
      }
    }
    for (const offsets of seen.values()) expect(offsets).toEqual(offsets.map((_, i) => offsets[0] + i));
    sim.partitions.forEach((p) =>
      expect(p.records.map((r) => r.offset)).toEqual(p.records.map((_, i) => p.records[0].offset + i)),
    );
  });

  it('never lets two consumers of the group read the same partition', () => {
    const sim = new KafkaSim({ partitions: 4, consumers: 3 });
    sim.advance(5000);
    const owners = new Map<number, number>();
    for (const c of sim.recent) {
      if (sim.t - c.at > 1000) continue;
      expect(owners.get(c.partition) ?? c.consumer).toBe(c.consumer);
      owners.set(c.partition, c.consumer);
    }
  });

  it('pauses consumption during a rebalance', () => {
    const sim = new KafkaSim({ partitions: 4, consumers: 2, produceRate: 10, consumeRate: 10 });
    sim.advance(2000);
    sim.addConsumer();
    const committedBefore = sim.partitions.map((p) => p.committed);
    sim.advance(1000);
    expect(sim.rebalancing).toBe(true);
    expect(sim.partitions.map((p) => p.committed)).toEqual(committedBefore);
  });

  it('more consumers cut lag, but only up to the partition count', () => {
    const lagAfter = (consumers: number) => {
      const sim = new KafkaSim({ partitions: 3, consumers, produceRate: 9, consumeRate: 2 });
      sim.advance(30_000);
      return sim.totalLag;
    };
    expect(lagAfter(3)).toBeLessThan(lagAfter(1));
    expect(lagAfter(6)).toBe(lagAfter(3));
  });

  it('gives the same result regardless of frame size', () => {
    const run = (frames: number) => {
      const sim = new KafkaSim({ partitions: 4, consumers: 3, keyMode: 'hot' });
      for (let i = 0; i < frames; i++) sim.advance(12_000 / frames);
      return sim.partitions.map((p) => [p.logEndOffset, p.committed]);
    };
    expect(run(960)).toEqual(run(24)); // 12.5 ms frames vs 500 ms frames
  });
});
