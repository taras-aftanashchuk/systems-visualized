import type { Balancer, ServerView } from './types';

/** Servers take turns: 0, 1, 2, 3, 0, 1, … It never looks at how busy they are. */
export class RoundRobin implements Balancer {
  readonly id = 'round-robin';
  private next = 0;

  pick(servers: readonly ServerView[]): number {
    const chosen = this.next % servers.length;
    this.next = chosen + 1;
    return chosen;
  }
}
