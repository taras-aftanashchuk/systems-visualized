import { rangeAssign } from '../kafka/assignor';
import { partitionForKey } from '../kafka/partitioner';
import { createRng } from './rng';
import { SteppedSim } from './store';

/**
 * One topic, one producer and one consumer group, on a virtual clock.
 *
 * Simplifications (named in the article): a single broker with no
 * replication, a consumer commits each record right after processing it, and
 * a rebalance is a fixed stop-the-world pause.
 */

export type KeyMode = 'none' | 'keys' | 'hot';

export interface KafkaRecord {
  offset: number;
  key: string | null;
  /** Index into KEYS for colouring, or -1 for keyless records. */
  keyIndex: number;
}

export interface PartitionState {
  /** The most recent records (older ones are dropped from memory, not from the log). */
  records: KafkaRecord[];
  /** Offset the next record will get. */
  logEndOffset: number;
  /** Next offset the group will read (everything before it is committed). */
  committed: number;
}

export interface ConsumerState {
  id: number;
  processed: number;
  /** Earliest time this consumer can start on its next record. */
  readyAt: number;
  /** Round-robin position over its assigned partitions. */
  cursor: number;
}

export interface Consumption {
  /** Increasing id, unique per consumption. */
  id: number;
  partition: number;
  offset: number;
  consumer: number;
  at: number;
}

export const KEYS = ['user-1', 'user-2', 'user-3', 'user-4', 'user-5', 'user-6'] as const;

const RECORDS_KEPT = 60;
/** Keyless records stick to one partition for this many records (sticky partitioner, simplified). */
const STICKY_BATCH = 8;
/** How long a rebalance stops the whole group. */
export const REBALANCE_MS = 1500;

export interface KafkaSimOptions {
  partitions?: number;
  consumers?: number;
  produceRate?: number;
  consumeRate?: number;
  keyMode?: KeyMode;
  seed?: number;
}

export class KafkaSim extends SteppedSim {
  partitions: PartitionState[] = [];
  consumers: ConsumerState[] = [];
  assignment = new Map<number, number[]>();
  /** Records per second from the producer. */
  produceRate: number;
  /** Records per second each consumer can process. */
  consumeRate: number;
  keyMode: KeyMode;
  /** Group is paused until this time while it rebalances. */
  rebalanceUntil = 0;
  rebalances = 0;
  recent: Consumption[] = [];

  private numPartitions: number;
  private initialConsumers: number;
  private readonly seed: number;
  private rng: () => number;
  private nextProduceAt = 0;
  private nextConsumerId = 1;
  private nextConsumptionId = 1;
  private stickyPartition = 0;
  private stickyLeft = 0;

  constructor(opts: KafkaSimOptions = {}) {
    super();
    this.numPartitions = opts.partitions ?? 4;
    this.initialConsumers = opts.consumers ?? 2;
    this.produceRate = opts.produceRate ?? 4;
    this.consumeRate = opts.consumeRate ?? 3;
    this.keyMode = opts.keyMode ?? 'keys';
    this.seed = opts.seed ?? 7;
    this.rng = createRng(this.seed);
    this.reset();
  }

  get partitionCount(): number {
    return this.numPartitions;
  }

  get rebalancing(): boolean {
    return this.t < this.rebalanceUntil;
  }

  lag(partition: number): number {
    const p = this.partitions[partition];
    return p.logEndOffset - p.committed;
  }

  get totalLag(): number {
    return this.partitions.reduce((sum, _, i) => sum + this.lag(i), 0);
  }

  /** Consumer currently assigned to a partition, if any. */
  ownerOf(partition: number): number | undefined {
    for (const [consumer, parts] of this.assignment) if (parts.includes(partition)) return consumer;
    return undefined;
  }

  reset(): void {
    this.restartClock();
    this.rng = createRng(this.seed);
    this.partitions = Array.from({ length: this.numPartitions }, () => ({
      records: [],
      logEndOffset: 0,
      committed: 0,
    }));
    this.nextConsumerId = 1;
    this.consumers = [];
    for (let i = 0; i < this.initialConsumers; i++) this.consumers.push(this.newConsumer());
    this.assignment = rangeAssign(this.numPartitions, this.consumerIds());
    this.rebalanceUntil = 0;
    this.rebalances = 0;
    this.recent = [];
    this.nextProduceAt = 0;
    this.stickyLeft = 0;
    this.changed();
  }

  setPartitions(n: number): void {
    this.numPartitions = n;
    this.reset();
  }

  setProduceRate(rate: number): void {
    this.produceRate = rate;
    this.nextProduceAt = this.t;
    this.changed();
  }

  setConsumeRate(rate: number): void {
    this.consumeRate = rate;
    this.changed();
  }

  setKeyMode(mode: KeyMode): void {
    this.keyMode = mode;
    this.changed();
  }

  addConsumer(): void {
    this.consumers.push(this.newConsumer());
    this.rebalance();
  }

  removeConsumer(): void {
    if (this.consumers.length === 0) return;
    this.consumers.pop();
    this.rebalance();
  }

  protected step(t: number): void {
    while (this.produceRate > 0 && this.nextProduceAt <= t) {
      this.produce();
      this.nextProduceAt += 1000 / this.produceRate;
    }
    if (t < this.rebalanceUntil) return;

    for (const consumer of this.consumers) {
      if (t < consumer.readyAt) continue;
      const partition = this.nextPartitionWithWork(consumer);
      if (partition === undefined) continue;

      const p = this.partitions[partition];
      this.recent.push({ id: this.nextConsumptionId++, partition, offset: p.committed, consumer: consumer.id, at: t });
      p.committed += 1;
      consumer.processed += 1;
      consumer.readyAt = t + 1000 / this.consumeRate;
    }
    if (this.recent.length > 40) this.recent.splice(0, this.recent.length - 40);
  }

  private produce(): void {
    const key = this.pickKey();
    const partition = key === null ? this.stickyNext() : partitionForKey(key, this.numPartitions);
    const p = this.partitions[partition];
    p.records.push({
      offset: p.logEndOffset,
      key,
      keyIndex: key === null ? -1 : KEYS.indexOf(key as (typeof KEYS)[number]),
    });
    p.logEndOffset += 1;
    if (p.records.length > RECORDS_KEPT) p.records.shift();
  }

  private pickKey(): string | null {
    if (this.keyMode === 'none') return null;
    if (this.keyMode === 'hot' && this.rng() < 0.6) return KEYS[0];
    return KEYS[Math.floor(this.rng() * KEYS.length)];
  }

  /** Keyless records fill a batch on one partition, then move on to another one. */
  private stickyNext(): number {
    if (this.stickyLeft === 0) {
      const others = this.numPartitions > 1 ? this.numPartitions - 1 : 1;
      this.stickyPartition = (this.stickyPartition + 1 + Math.floor(this.rng() * others)) % this.numPartitions;
      this.stickyLeft = STICKY_BATCH;
    }
    this.stickyLeft -= 1;
    return this.stickyPartition;
  }

  private nextPartitionWithWork(consumer: ConsumerState): number | undefined {
    const owned = this.assignment.get(consumer.id) ?? [];
    for (let i = 0; i < owned.length; i++) {
      const partition = owned[(consumer.cursor + i) % owned.length];
      if (this.lag(partition) > 0) {
        consumer.cursor = (consumer.cursor + i + 1) % owned.length;
        return partition;
      }
    }
    return undefined;
  }

  private rebalance(): void {
    this.assignment = rangeAssign(this.numPartitions, this.consumerIds());
    for (const c of this.consumers) c.cursor = 0;
    this.rebalanceUntil = this.t + REBALANCE_MS;
    this.rebalances += 1;
    this.changed();
  }

  private newConsumer(): ConsumerState {
    return { id: this.nextConsumerId++, processed: 0, readyAt: 0, cursor: 0 };
  }

  private consumerIds(): number[] {
    return this.consumers.map((c) => c.id);
  }
}
