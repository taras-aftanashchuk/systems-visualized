import { route, type Binding, type ExchangeType } from '../rabbitmq/routing';
import { SteppedSim } from './store';

/** Message travel time: producer → exchange, then exchange → queue. */
export const HOP_MS = 450;
/** Each queue's consumer takes one message this often. */
export const CONSUME_EVERY_MS = 2200;

export interface PublishedMessage {
  id: number;
  routingKey: string;
  publishedAt: number;
  /** Queues it was routed to; empty = unroutable. */
  queues: string[];
}

export interface QueuedMessage {
  id: number;
  routingKey: string;
  arrivedAt: number;
}

export interface ExchangePreset {
  type: ExchangeType;
  queues: { name: string; keys: string[] }[];
  sampleKeys: string[];
}

/** Example setups, after the official RabbitMQ tutorials. */
export const PRESETS: Record<ExchangeType, ExchangePreset> = {
  direct: {
    type: 'direct',
    queues: [
      { name: 'errors', keys: ['error'] },
      { name: 'all-logs', keys: ['info', 'warning', 'error'] },
    ],
    sampleKeys: ['info', 'warning', 'error', 'debug'],
  },
  fanout: {
    type: 'fanout',
    queues: [
      { name: 'email', keys: [] },
      { name: 'sms', keys: [] },
      { name: 'audit', keys: [] },
    ],
    sampleKeys: ['order.created', 'anything'],
  },
  topic: {
    type: 'topic',
    queues: [
      { name: 'orange', keys: ['*.orange.*'] },
      { name: 'rabbits-lazy', keys: ['*.*.rabbit', 'lazy.#'] },
    ],
    sampleKeys: [
      'quick.orange.rabbit',
      'lazy.orange.elephant',
      'quick.orange.fox',
      'lazy.brown.fox',
      'quick.brown.fox',
    ],
  },
};

/** One exchange, its bindings and queues; publish messages and watch where they go. */
export class RabbitRoutingSim extends SteppedSim {
  type: ExchangeType;
  queueNames: string[] = [];
  bindings: Binding[] = [];
  inFlight: PublishedMessage[] = [];
  queues = new Map<string, QueuedMessage[]>();
  dropped = 0;
  delivered = 0;

  private nextId = 1;
  private readonly nextConsumeAt = new Map<string, number>();

  constructor(type: ExchangeType) {
    super();
    this.type = type;
    this.load(PRESETS[type]);
  }

  load(preset: ExchangePreset): void {
    this.restartClock();
    this.type = preset.type;
    this.queueNames = preset.queues.map((q) => q.name);
    this.bindings = preset.queues.flatMap((q) =>
      (q.keys.length ? q.keys : ['']).map((key) => ({ queue: q.name, key })),
    );
    this.queues = new Map(this.queueNames.map((n) => [n, []]));
    this.nextConsumeAt.clear();
    this.inFlight = [];
    this.dropped = 0;
    this.delivered = 0;
    this.changed();
  }

  setType(type: ExchangeType): void {
    this.load(PRESETS[type]);
  }

  /** Replace a queue's binding keys (comma-separated in the UI). */
  setBindingKeys(queue: string, keys: string[]): void {
    this.bindings = [
      ...this.bindings.filter((b) => b.queue !== queue),
      ...(keys.length ? keys : ['']).map((key) => ({ queue, key })),
    ].sort((a, b) => this.queueNames.indexOf(a.queue) - this.queueNames.indexOf(b.queue));
    this.changed();
  }

  bindingKeysOf(queue: string): string[] {
    return this.bindings.filter((b) => b.queue === queue && b.key !== '').map((b) => b.key);
  }

  publish(routingKey: string): PublishedMessage {
    const message = {
      id: this.nextId++,
      routingKey,
      publishedAt: this.t,
      queues: route(this.type, this.bindings, routingKey),
    };
    this.inFlight.push(message);
    this.changed();
    return message;
  }

  protected step(t: number): void {
    // Messages arrive in their queues after two hops.
    for (let i = this.inFlight.length - 1; i >= 0; i--) {
      const m = this.inFlight[i];
      if (t - m.publishedAt < 2 * HOP_MS) continue;
      this.inFlight.splice(i, 1);
      if (m.queues.length === 0) this.dropped++;
      for (const q of m.queues) {
        this.queues.get(q)!.push({ id: m.id, routingKey: m.routingKey, arrivedAt: t });
        this.delivered++;
      }
    }
    // Each queue's consumer takes the oldest message now and then.
    for (const [name, messages] of this.queues) {
      if (messages.length === 0) {
        this.nextConsumeAt.delete(name);
        continue;
      }
      const at = this.nextConsumeAt.get(name) ?? t + CONSUME_EVERY_MS;
      if (t >= at) {
        messages.shift();
        this.nextConsumeAt.set(name, t + CONSUME_EVERY_MS);
      } else {
        this.nextConsumeAt.set(name, at);
      }
    }
  }
}
