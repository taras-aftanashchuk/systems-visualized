/** What a load balancer may look at when it picks a server. */
export interface ServerView {
  /** Requests sent to this server that haven't finished yet: running plus waiting. */
  inFlight: number;
}

export type BalancerId = 'round-robin' | 'random' | 'least-connections' | 'power-of-two';

export interface Balancer {
  readonly id: BalancerId;
  /** Index of the server that gets the next request. */
  pick(servers: readonly ServerView[]): number;
}
