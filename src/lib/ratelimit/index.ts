import { FixedWindow } from './fixedWindow';
import { SlidingCounter } from './slidingCounter';
import { SlidingLog } from './slidingLog';
import { TokenBucket } from './tokenBucket';
import type { Algorithm, LimiterConfig, RateLimiter } from './types';

export * from './types';
export { FixedWindow, SlidingCounter, SlidingLog, TokenBucket };

export function createLimiter(algorithm: Algorithm, config: LimiterConfig): RateLimiter {
  switch (algorithm) {
    case 'token-bucket':
      return new TokenBucket(config);
    case 'fixed-window':
      return new FixedWindow(config);
    case 'sliding-log':
      return new SlidingLog(config);
    case 'sliding-counter':
      return new SlidingCounter(config);
  }
}

export interface AlgorithmInfo {
  id: Algorithm;
  name: string;
  summary: string;
}

export const ALGORITHMS: readonly AlgorithmInfo[] = [
  {
    id: 'token-bucket',
    name: 'Token bucket',
    summary: 'A bucket of tokens refills at a steady rate. Each request spends one; an empty bucket means 429.',
  },
  {
    id: 'fixed-window',
    name: 'Fixed window',
    summary: 'Count requests per clock-aligned window. The counter resets to zero when the next window starts.',
  },
  {
    id: 'sliding-log',
    name: 'Sliding log',
    summary:
      'Remember when every accepted request happened. Allow a new one only if fewer than the limit fall inside the last window.',
  },
  {
    id: 'sliding-counter',
    name: 'Sliding counter',
    summary:
      'Keep just two counters and estimate the sliding window by weighting the previous window by how much of it still overlaps.',
  },
];
