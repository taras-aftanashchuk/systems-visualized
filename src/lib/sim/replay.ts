import { SteppedSim } from './store';

/**
 * A clock for replaying something precomputed (like a TCP trace): it only
 * moves time forward and stops at `duration`.
 */
export class Replay extends SteppedSim {
  constructor(public duration: number) {
    super();
  }

  get done(): boolean {
    return this.t >= this.duration;
  }

  restart(duration = this.duration): void {
    this.duration = duration;
    this.restartClock();
    this.changed();
  }

  protected step(): void {}
}
