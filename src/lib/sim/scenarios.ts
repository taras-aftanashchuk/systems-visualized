import type { LimiterConfig } from '../ratelimit';
import type { RateLimitSim, TrafficMode } from './rateLimitSim';

export interface Scenario {
  id: string;
  name: string;
  description: string;
  config: LimiterConfig;
  traffic: { mode: TrafficMode; ratePerSec: number };
  /** Start the clock here so the reader doesn't wait for the action (ms). */
  startAtMs?: number;
  /** Pause automatically when the virtual clock reaches this time (ms). */
  durationMs?: number;
  /** Absolute request times (ms) to queue after reset. */
  schedule?: (config: LimiterConfig) => number[];
}

const burstAt = (start: number, n: number, spacing = 40) => Array.from({ length: n }, (_, i) => start + i * spacing);

export const SCENARIOS: Scenario[] = [
  {
    id: 'boundary',
    name: 'Boundary burst',
    description:
      'A full burst just before a window ends, then another right after it starts. Watch which algorithm lets twice the limit through.',
    config: { limit: 10, windowMs: 5000 },
    traffic: { mode: 'off', ratePerSec: 0 },
    startAtMs: 3000,
    durationMs: 9500,
    schedule: ({ limit, windowMs }) => [...burstAt(windowMs - 900, limit), ...burstAt(windowMs + 100, limit)],
  },
  {
    id: 'steady',
    name: 'Steady overload',
    description:
      'A constant 3 requests/s against a limit of 2/s. Same average, very different patterns of who gets through.',
    config: { limit: 10, windowMs: 5000 },
    traffic: { mode: 'steady', ratePerSec: 3 },
  },
  {
    id: 'random',
    name: 'Random traffic',
    description: 'Bursty, random arrivals averaging 2.5 requests/s, right around the limit.',
    config: { limit: 10, windowMs: 5000 },
    traffic: { mode: 'random', ratePerSec: 2.5 },
  },
];

export function applyScenario(sim: RateLimitSim, scenario: Scenario): void {
  sim.setConfig(scenario.config); // resets
  sim.setTraffic(scenario.traffic.mode, scenario.traffic.ratePerSec);
  if (scenario.schedule) sim.schedule(scenario.schedule(scenario.config));
  if (scenario.startAtMs) sim.advance(scenario.startAtMs);
}
