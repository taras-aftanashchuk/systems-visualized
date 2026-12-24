import { LeastConnections } from './leastConnections';
import { PowerOfTwoChoices } from './powerOfTwo';
import { RandomChoice } from './random';
import { RoundRobin } from './roundRobin';
import type { Balancer, BalancerId } from './types';

export type { Balancer, BalancerId, ServerView } from './types';
export { LeastConnections, PowerOfTwoChoices, RandomChoice, RoundRobin };

export const BALANCERS: readonly { id: BalancerId; name: string; summary: string }[] = [
  { id: 'round-robin', name: 'Round robin', summary: 'Servers take turns, whatever their load.' },
  { id: 'random', name: 'Random', summary: 'Any server, picked at random.' },
  {
    id: 'least-connections',
    name: 'Least connections',
    summary: 'The server with the fewest requests in flight.',
  },
  {
    id: 'power-of-two',
    name: 'Power of two choices',
    summary: 'Two random servers; the less busy one wins.',
  },
];

export function createBalancer(id: BalancerId, rng: () => number): Balancer {
  const make: Record<BalancerId, () => Balancer> = {
    'round-robin': () => new RoundRobin(),
    random: () => new RandomChoice(rng),
    'least-connections': () => new LeastConnections(),
    'power-of-two': () => new PowerOfTwoChoices(rng),
  };
  return make[id]();
}
