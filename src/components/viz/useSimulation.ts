import { useEffect, useEffectEvent, useState, useSyncExternalStore, type RefObject } from 'react';

export interface SimulationStore {
  subscribe(listener: () => void): () => void;
  getVersion(): number;
  advance(dtMs: number): void;
}

/**
 * Create a simulation once per component and re-render whenever it changes.
 * The simulation is an external, mutable store, so React reads it through
 * useSyncExternalStore instead of copying its state into useState.
 */
export function useSimulation<T extends SimulationStore>(create: () => T): T {
  const [sim] = useState(create);
  useSyncExternalStore(sim.subscribe, sim.getVersion, sim.getVersion);
  return sim;
}

/** Longest step per frame, so a background tab doesn't fast-forward minutes at once. */
const MAX_FRAME_MS = 100;

/**
 * Advance the simulation every animation frame while `playing`, scaled by
 * `speed`. Frames are skipped while `target` is off screen.
 */
export function usePlayback(
  sim: SimulationStore,
  target: RefObject<Element | null>,
  { playing, speed }: { playing: boolean; speed: number },
) {
  const step = useEffectEvent((dtMs: number) => {
    if (playing) sim.advance(dtMs * speed);
  });

  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let onScreen = true;

    const observer = new IntersectionObserver(([entry]) => (onScreen = entry.isIntersecting), { threshold: 0.05 });
    if (target.current) observer.observe(target.current);

    const tick = (now: number) => {
      const dt = Math.min(MAX_FRAME_MS, now - last);
      last = now;
      if (onScreen) step(dt);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [target]);
}
