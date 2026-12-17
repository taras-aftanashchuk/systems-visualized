/** Small seeded PRNG (mulberry32) so every scenario replays identically. */
export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Time until the next arrival of a Poisson process with `ratePerSec`. */
export function exponentialMs(rng: () => number, ratePerSec: number): number {
  return (-Math.log(1 - rng()) / ratePerSec) * 1000;
}
