import { SteppedSim } from './store';

/**
 * A RabbitMQ work queue with competing consumers, after the official
 * "Work queues" tutorial. Tasks alternate heavy and light, and the broker
 * pushes messages round-robin to consumers that still have room under their
 * prefetch limit. A consumer acks a task when it finishes, freeing a slot.
 */

export interface Task {
  id: number;
  /** How long the task takes to process, ms. */
  workMs: number;
}

export interface Worker {
  name: string;
  /** Delivered but not yet acked, in delivery order. The first one is in progress. */
  unacked: Task[];
  /** When the current task finishes, if one is in progress. */
  busyUntil: number | null;
  done: number;
}

export const HEAVY_MS = 2400;
export const LIGHT_MS = 400;

export class WorkQueueSim extends SteppedSim {
  queue: Task[] = [];
  workers: Worker[] = [];
  /** Max unacked messages per consumer; 0 means unlimited. */
  prefetch: number;
  /** Time the last task was acked, once everything is done. */
  finishedAt: number | null = null;

  private nextId = 1;
  private rr = 0;

  constructor(prefetch = 0) {
    super();
    this.prefetch = prefetch;
    this.reset();
  }

  reset(): void {
    this.restartClock();
    this.queue = [];
    this.workers = ['Worker A', 'Worker B'].map((name) => ({ name, unacked: [], busyUntil: null, done: 0 }));
    this.nextId = 1;
    this.rr = 0;
    this.finishedAt = null;
    this.changed();
  }

  setPrefetch(prefetch: number): void {
    this.prefetch = prefetch;
    this.reset();
  }

  /** Publish `n` tasks: heavy, light, heavy, light… */
  publish(n: number): void {
    for (let i = 0; i < n; i++) {
      const id = this.nextId++;
      this.queue.push({ id, workMs: id % 2 === 1 ? HEAVY_MS : LIGHT_MS });
    }
    this.finishedAt = null;
    this.dispatch();
    this.changed();
  }

  get totalDone(): number {
    return this.workers.reduce((sum, w) => sum + w.done, 0);
  }

  protected step(t: number): void {
    for (const w of this.workers) {
      if (w.busyUntil !== null && t >= w.busyUntil) {
        w.unacked.shift(); // ack
        w.done++;
        w.busyUntil = null;
      }
    }
    this.dispatch();
    for (const w of this.workers) {
      if (w.busyUntil === null && w.unacked.length > 0) w.busyUntil = t + w.unacked[0].workMs;
    }
    const idle = this.queue.length === 0 && this.workers.every((w) => w.unacked.length === 0);
    if (idle && this.finishedAt === null && this.totalDone > 0) this.finishedAt = t;
  }

  private hasRoom(w: Worker): boolean {
    return this.prefetch === 0 || w.unacked.length < this.prefetch;
  }

  /** Push queued messages round-robin to workers with room. */
  private dispatch(): void {
    while (this.queue.length > 0) {
      let given = false;
      for (let i = 0; i < this.workers.length; i++) {
        const w = this.workers[(this.rr + i) % this.workers.length];
        if (!this.hasRoom(w)) continue;
        w.unacked.push(this.queue.shift()!);
        this.rr = (this.rr + i + 1) % this.workers.length;
        given = true;
        break;
      }
      if (!given) return;
    }
  }
}
