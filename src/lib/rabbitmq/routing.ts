/**
 * How a RabbitMQ exchange decides which queues get a message.
 *
 * A queue is connected to an exchange by one or more bindings, each with a
 * binding key. The exchange type decides how the message's routing key is
 * compared with those binding keys.
 */

export type ExchangeType = 'direct' | 'fanout' | 'topic';

export interface Binding {
  queue: string;
  /** Binding key (ignored by fanout exchanges). */
  key: string;
}

/**
 * Topic matching. Keys are words separated by dots; in a binding key,
 * `*` matches exactly one word and `#` matches zero or more words.
 *
 *   "*.orange.*" matches "quick.orange.rabbit"
 *   "lazy.#"     matches "lazy", "lazy.fox" and "lazy.brown.fox"
 */
export function matchTopic(bindingKey: string, routingKey: string): boolean {
  const pattern = bindingKey.split('.');
  const words = routingKey.split('.');

  const match = (p: number, w: number): boolean => {
    if (p === pattern.length) return w === words.length;
    if (pattern[p] === '#') {
      // Let # swallow 0, 1, 2… words and see if the rest still matches.
      for (let skip = w; skip <= words.length; skip++) if (match(p + 1, skip)) return true;
      return false;
    }
    if (w === words.length) return false;
    return (pattern[p] === '*' || pattern[p] === words[w]) && match(p + 1, w + 1);
  };

  return match(0, 0);
}

function bindingMatches(type: ExchangeType, bindingKey: string, routingKey: string): boolean {
  switch (type) {
    case 'fanout':
      return true;
    case 'direct':
      return bindingKey === routingKey;
    case 'topic':
      return matchTopic(bindingKey, routingKey);
  }
}

/**
 * Queues that receive a message published with `routingKey`, in binding
 * order. A queue gets one copy even if several of its bindings match.
 * An empty result means the message is unroutable (dropped by default).
 */
export function route(type: ExchangeType, bindings: readonly Binding[], routingKey: string): string[] {
  const queues: string[] = [];
  for (const b of bindings) {
    if (!queues.includes(b.queue) && bindingMatches(type, b.key, routingKey)) queues.push(b.queue);
  }
  return queues;
}
