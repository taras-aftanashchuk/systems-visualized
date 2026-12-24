import type { Balancer, ServerView } from './types';

/** Any server, uniformly at random. Also blind to load. */
export class RandomChoice implements Balancer {
  readonly id = 'random';
  constructor(private readonly rng: () => number) {}

  pick(servers: readonly ServerView[]): number {
    return Math.floor(this.rng() * servers.length);
  }
}
