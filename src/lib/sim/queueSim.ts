import { percentile } from '../loadbalancing/stats';
import { createRng, exponentialMs } from './rng';
import { SteppedSim } from './store';

export const SERVICE_MS = 100;
/** How many recent completions the measured p99 is based on. */
const SAMPLE = 2000;

interface Request {
  arrivedAt: number;
  workMs: number;
}

/**
 * One server, one queue, random arrivals and random request sizes (an M/M/1
 * queue). Utilization is a whole percentage: the share of time the server
 * would be busy, which is arrival rate × average service time.
 */
export class QueueSim extends SteppedSim {
  utilization: number;
  queue: Request[] = [];
  current: (Request & { finishAt: number }) | null = null;
  latencies: number[] = [];
  /** Sum over every ms of how many requests were in the system, for Little's law. */
  private inSystemMs = 0;
  private latencySum = 0;
  private completed = 0;
  private statsSince = 0;
  private arrivals = 0;
  private arrivalRng = createRng(5);
  private workRng = createRng(6);
  private nextArrivalAt = 0;

  constructor(utilization = 50) {
    super();
    this.utilization = utilization;
    this.nextArrivalAt = this.gap(0);
  }

  /** Arrivals per second for the current utilization. */
  get rate(): number {
    return ((this.utilization / 100) * 1000) / SERVICE_MS;
  }

  get inSystem(): number {
    return this.queue.length + (this.current ? 1 : 0);
  }

  setUtilization(utilization: number): void {
    this.utilization = utilization;
    this.nextArrivalAt = this.gap(this.t);
    this.resetStats();
    this.changed();
  }

  reset(): void {
    this.restartClock();
    this.queue = [];
    this.current = null;
    this.arrivalRng = createRng(5);
    this.workRng = createRng(6);
    this.nextArrivalAt = this.gap(0);
    this.resetStats();
    this.changed();
  }

  /** Measured average time in the system (waiting + service) since the stats were reset. */
  meanMs(): number {
    return this.completed === 0 ? 0 : this.latencySum / this.completed;
  }

  p99Ms(): number {
    return percentile(this.latencies, 99);
  }

  /** Time-averaged number of requests in the system since the stats were reset. */
  meanInSystem(): number {
    const elapsed = this.t - this.statsSince;
    return elapsed === 0 ? 0 : this.inSystemMs / elapsed;
  }

  /** Measured arrivals per second since the stats were reset. */
  measuredRate(): number {
    const elapsed = this.t - this.statsSince;
    return elapsed === 0 ? 0 : (this.arrivals * 1000) / elapsed;
  }

  protected step(t: number): void {
    if (this.current && this.current.finishAt <= t) {
      this.record(t - this.current.arrivedAt);
      this.current = null;
    }
    while (this.nextArrivalAt <= t) {
      this.queue.push({
        arrivedAt: t,
        workMs: Math.max(1, Math.round(exponentialMs(this.workRng, 1000 / SERVICE_MS))),
      });
      this.arrivals++;
      this.nextArrivalAt = this.gap(this.nextArrivalAt);
    }
    if (!this.current && this.queue.length > 0) {
      const next = this.queue.shift()!;
      this.current = { ...next, finishAt: t + next.workMs };
    }
    this.inSystemMs += this.inSystem;
  }

  private record(latencyMs: number): void {
    this.latencySum += latencyMs;
    this.completed++;
    this.latencies.push(latencyMs);
    if (this.latencies.length > SAMPLE) this.latencies.shift();
  }

  private resetStats(): void {
    this.latencies = [];
    this.latencySum = 0;
    this.completed = 0;
    this.inSystemMs = 0;
    this.arrivals = 0;
    this.statsSince = this.t;
  }

  private gap(from: number): number {
    return from + Math.max(1, Math.round(exponentialMs(this.arrivalRng, this.rate)));
  }
}
