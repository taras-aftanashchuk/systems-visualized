import type { Balancer, ServerView } from './types';

/**
 * The server with the fewest requests in flight. Ties are broken by starting
 * the scan after the last pick, so equally idle servers share the work instead
 * of server 0 getting every tie.
 */
export class LeastConnections implements Balancer {
  readonly id = 'least-connections';
  private start = 0;

  pick(servers: readonly ServerView[]): number {
    const n = servers.length;
    let best = this.start % n;
    for (let k = 1; k < n; k++) {
      const i = (this.start + k) % n;
      if (servers[i].inFlight < servers[best].inFlight) best = i;
    }
    this.start = best + 1;
    return best;
  }
}
