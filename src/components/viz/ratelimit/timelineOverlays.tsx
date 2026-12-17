import type {
  FixedWindowState,
  LimiterConfig,
  LimiterState,
  SlidingCounterState,
  SlidingLogState,
} from '@/lib/ratelimit';
import type { RequestEvent } from '@/lib/sim/rateLimitSim';
import { cn } from '@/components/ui/cn';

/** Geometry of one lane, shared by everything drawn inside it. */
export interface LaneFrame {
  /** Map a virtual time (ms) to an x coordinate. */
  x: (t: number) => number;
  top: number;
  height: number;
  /** Left edge of the plot area. */
  left: number;
  tStart: number;
  tEnd: number;
  now: number;
}

interface OverlayProps<S extends LimiterState> {
  frame: LaneFrame;
  state: S;
  config: LimiterConfig;
  events: RequestEvent[];
  lane: number;
}

const shade = 'fill-accent-soft';
const boundary = 'stroke-accent opacity-70';

function Caption({ x, y, full, children }: { x: number; y: number; full: boolean; children: string }) {
  return (
    <text x={x} y={y} className={cn('font-mono text-[11px]', full ? 'fill-deny' : 'fill-accent')}>
      {children}
    </text>
  );
}

function Region({ frame, from, to, opacity }: { frame: LaneFrame; from: number; to: number; opacity: number }) {
  return (
    <rect
      x={from}
      y={frame.top + 6}
      width={Math.max(0, to - from)}
      height={frame.height - 12}
      rx={4}
      className={shade}
      opacity={opacity}
    />
  );
}

function Boundary({ frame, x }: { frame: LaneFrame; x: number }) {
  return (
    <line
      x1={x}
      x2={x}
      y1={frame.top + 4}
      y2={frame.top + frame.height - 4}
      strokeDasharray="3 3"
      className={boundary}
    />
  );
}

/** Clock-aligned windows with a per-window count. */
export function FixedWindowOverlay({ frame, config, events, lane }: OverlayProps<FixedWindowState>) {
  const { x, left, tStart, tEnd, now } = frame;
  const { windowMs, limit } = config;
  const windows = [];
  for (let start = Math.floor(tStart / windowMs) * windowMs; start <= now && start < tEnd; start += windowMs) {
    const end = Math.min(start + windowMs, now);
    const from = Math.max(x(start), left);
    const to = Math.min(x(end), x(tEnd));
    const count = events.filter((e) => e.t >= start && e.t < start + windowMs && e.decisions[lane].allowed).length;
    windows.push(
      <g key={start}>
        {now < start + windowMs && <Region frame={frame} from={from} to={to} opacity={0.75} />}
        {start >= tStart && <Boundary frame={frame} x={x(start)} />}
        {to - from > 44 && (
          <Caption x={from + 6} y={frame.top + 19} full={count >= limit}>
            {`${count}/${limit}`}
          </Caption>
        )}
      </g>,
    );
  }
  return <g>{windows}</g>;
}

/** The exact sliding window: everything in (now − window, now]. */
export function SlidingLogOverlay({ frame, state, config }: OverlayProps<SlidingLogState>) {
  const from = Math.max(frame.left, frame.x(frame.now - config.windowMs));
  const to = frame.x(frame.now);
  return (
    <g>
      <Region frame={frame} from={from} to={to} opacity={0.75} />
      <line x1={from} x2={to} y1={frame.top + 6} y2={frame.top + 6} strokeWidth={2} className="stroke-accent" />
      <Caption x={from + 6} y={frame.top + 19} full={state.timestamps.length >= config.limit}>
        {`last ${config.windowMs / 1000}s · ${state.timestamps.length}/${config.limit}`}
      </Caption>
    </g>
  );
}

/** Current window (solid) plus the weighted part of the previous one (faint). */
export function SlidingCounterOverlay({ frame, state, config }: OverlayProps<SlidingCounterState>) {
  const { x, left, now, tStart } = frame;
  const prevFrom = Math.max(left, x(now - config.windowMs));
  const curFrom = Math.max(left, x(state.windowStart));
  return (
    <g>
      {now - config.windowMs < state.windowStart && <Region frame={frame} from={prevFrom} to={curFrom} opacity={0.4} />}
      <Region frame={frame} from={curFrom} to={x(now)} opacity={0.85} />
      {state.windowStart >= tStart && <Boundary frame={frame} x={x(state.windowStart)} />}
      <Caption x={prevFrom + 6} y={frame.top + 19} full={state.estimate + 1 > config.limit}>
        {`est. ${state.estimate.toFixed(1)}/${config.limit}`}
      </Caption>
    </g>
  );
}

/** Token bucket has no window to shade; show the token count. */
export function TokenBucketOverlay({ frame, state }: { frame: LaneFrame; state: { tokens: number } }) {
  return (
    <Caption x={frame.left + 6} y={frame.top + 19} full={state.tokens < 1}>
      {`${state.tokens.toFixed(1)} tokens`}
    </Caption>
  );
}

/** Accepted requests are ticks above the baseline, rejected ones below it. */
export function RequestTicks({ frame, events, lane }: { frame: LaneFrame; events: RequestEvent[]; lane: number }) {
  const baseline = frame.top + frame.height * 0.6;
  return (
    <g>
      <line x1={frame.left} x2={frame.x(frame.tEnd)} y1={baseline} y2={baseline} className="stroke-rule-strong" />
      {events.map((e) => {
        const { allowed } = e.decisions[lane];
        const ex = frame.x(e.t);
        const fresh = frame.now - e.t < 700;
        return (
          <g key={e.id} className={allowed ? 'stroke-ok' : 'stroke-deny'}>
            <line
              x1={ex}
              x2={ex}
              y1={allowed ? baseline - 2 : baseline + 4}
              y2={allowed ? baseline - 24 : baseline + 16}
              strokeWidth={2.2}
              strokeLinecap="round"
            />
            {fresh && (
              <circle
                className="viz-ping"
                cx={ex}
                cy={allowed ? baseline - 13 : baseline + 10}
                r={6}
                fill="none"
                strokeWidth={1.5}
              />
            )}
          </g>
        );
      })}
    </g>
  );
}
