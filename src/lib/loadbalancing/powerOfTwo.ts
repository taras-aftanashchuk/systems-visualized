import type { Balancer, ServerView } from './types';

/**
 * Pick two different servers at random and send the request to the less busy
 * one. It needs to know the load of only two servers, which matters when there
 * are many balancers and thousands of servers.
 */
export class PowerOfTwoChoices implements Balancer {
  readonly id = 'power-of-two';
  constructor(private readonly rng: () => number) {}

  pick(servers: readonly ServerView[]): number {
    const n = servers.length;
    const a = Math.floor(this.rng() * n);
    // A second, different server: shift by 1..n-1 places.
    const b = n === 1 ? a : (a + 1 + Math.floor(this.rng() * (n - 1))) % n;
    return servers[b].inFlight < servers[a].inFlight ? b : a;
  }
}
