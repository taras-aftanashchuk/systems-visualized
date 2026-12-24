/**
 * Nearest-rank percentile: the smallest value that at least `p` percent of
 * the values are less than or equal to. `p` is a whole number from 1 to 100.
 * Returns 0 for an empty list.
 */
export function percentile(values: readonly number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.ceil((p * sorted.length) / 100);
  return sorted[Math.max(0, rank - 1)];
}

/**
 * M/M/1 queue (random arrivals, random service times, one server): the
 * average time a request spends waiting plus being served, at a given
 * utilization (0 ≤ utilization < 1).
 */
export const mm1MeanMs = (serviceMs: number, utilization: number) => serviceMs / (1 - utilization);

/**
 * In an M/M/1 queue the time in the system is exponentially distributed,
 * so its 99th percentile is ln(100) ≈ 4.6 times the mean.
 */
export const mm1P99Ms = (serviceMs: number, utilization: number) => Math.log(100) * mm1MeanMs(serviceMs, utilization);
