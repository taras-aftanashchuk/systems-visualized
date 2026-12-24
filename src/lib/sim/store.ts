/**
 * Base classes for simulations. A simulation is an external store that React
 * reads with useSyncExternalStore: `subscribe` + `getVersion`, and the UI
 * calls `advance(dtMs)` every animation frame.
 */
export abstract class SimStore {
  private version = 0;
  private readonly listeners = new Set<() => void>();

  /** Arrow functions so React can pass them around without binding. */
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getVersion = (): number => this.version;

  /** Call after every change that should re-render the UI. */
  protected changed(): void {
    this.version++;
    for (const listener of this.listeners) listener();
  }

  abstract advance(dtMs: number): void;
}

/**
 * A simulation that runs in whole-millisecond steps. Leftover fractions of a
 * frame carry over to the next one, so the result is identical whether the
 * clock is advanced in one big jump or sixty small frames.
 */
export abstract class SteppedSim extends SimStore {
  /** Current virtual time in whole ms. */
  t = 0;
  private carry = 0;

  advance(dtMs: number): void {
    this.carry += dtMs;
    const steps = Math.floor(this.carry);
    if (steps === 0) return;
    this.carry -= steps;
    for (let i = 0; i < steps; i++) {
      this.step(this.t);
      this.t++;
    }
    this.changed();
  }

  /** Back to t = 0; subclasses reset their own state and call `changed()`. */
  protected restartClock(): void {
    this.t = 0;
    this.carry = 0;
  }

  /** Everything that happens at time `t`. */
  protected abstract step(t: number): void;
}
