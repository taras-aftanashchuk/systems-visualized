import { useEffect, useRef, useState } from 'react';
import type { Algorithm, LimiterState } from '@/lib/ratelimit';
import type { RateLimitSim } from '@/lib/sim/rateLimitSim';
import {
  FixedWindowOverlay,
  RequestTicks,
  SlidingCounterOverlay,
  SlidingLogOverlay,
  TokenBucketOverlay,
  type LaneFrame,
} from './timelineOverlays';

export interface TimelineLane {
  /** Index of the lane inside the simulation. */
  index: number;
  algorithm: Algorithm;
  label?: string;
}

interface Props {
  sim: RateLimitSim;
  lanes: TimelineLane[];
  /** Visible time span in ms (shortened automatically on narrow screens). */
  viewMs?: number;
  laneHeight?: number;
  showLabels?: boolean;
}

const AXIS_H = 26;
const RIGHT_PAD = 16;
const LABEL_GUTTER = 150;
const NARROW_PX = 560;

/** Width of the parent element in CSS px, so the SVG draws 1:1 and text keeps its real size. */
function useParentWidth(fallback: number) {
  const ref = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const parent = ref.current?.parentElement;
    if (!parent) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(300, Math.round(entry.contentRect.width))));
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/**
 * Scrolling raster of requests over time, one lane per limiter. The shaded
 * region is what each algorithm is "looking at" right now.
 */
export function Timeline({ sim, lanes, viewMs = 12_000, laneHeight = 76, showLabels = false }: Props) {
  const [svgRef, width] = useParentWidth(720);
  const narrow = width < NARROW_PX;
  const spanMs = narrow ? Math.min(viewMs, 8000) : viewMs;
  // On narrow screens lane labels move from a left gutter to a band above each lane.
  const labelBand = showLabels && narrow ? 20 : 0;
  const left = showLabels && !narrow ? LABEL_GUTTER : 10;
  const laneTotal = laneHeight + labelBand;
  const height = lanes.length * laneTotal + AXIS_H;

  const now = sim.t;
  const tStart = Math.max(0, now - spanMs);
  const tEnd = tStart + spanMs;
  const x = (t: number) => left + ((t - tStart) / spanMs) * (width - left - RIGHT_PAD);
  const visible = sim.events.filter((e) => e.t >= tStart - 50 && e.t <= now);
  const config = sim.limiterConfig;

  const ticks: number[] = [];
  for (let t = Math.ceil(tStart / 1000) * 1000; t <= tEnd; t += 1000) ticks.push(t);

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      className="block h-auto select-none"
      role="img"
      aria-label={`Requests over the last ${Math.round(spanMs / 1000)} seconds`}
    >
      {lanes.map((lane, i) => {
        const laneTop = i * laneTotal;
        const frame: LaneFrame = { x, top: laneTop + labelBand, height: laneHeight, left, tStart, tEnd, now };
        const state = sim.peek(lane.index);
        const stats = sim.stats[lane.index];
        return (
          <g key={lane.index}>
            {i > 0 && <line x1={0} x2={width} y1={laneTop} y2={laneTop} className="stroke-rule" />}
            <Overlay frame={frame} state={state} sim={sim} lane={lane.index} />
            <RequestTicks frame={frame} events={visible} lane={lane.index} />
            {showLabels && narrow && (
              <text x={left} y={laneTop + 15} className="text-xs">
                <tspan className="fill-ink font-semibold">{lane.label}</tspan>
                <tspan className="fill-ok font-mono">{`   ✓ ${stats.allowed}`}</tspan>
                <tspan className="fill-deny font-mono">{`  ✕ ${stats.denied}`}</tspan>
              </text>
            )}
            {showLabels && !narrow && (
              <g>
                <text x={0} y={laneTop + laneHeight / 2 - 4} className="fill-ink text-sm font-semibold">
                  {lane.label}
                </text>
                <text x={0} y={laneTop + laneHeight / 2 + 15} className="font-mono text-xs">
                  <tspan className="fill-ok">✓ {stats.allowed}</tspan>
                  <tspan className="fill-deny">{`  ✕ ${stats.denied}`}</tspan>
                </text>
              </g>
            )}
          </g>
        );
      })}

      {/* Now marker */}
      <line
        x1={x(now)}
        x2={x(now)}
        y1={0}
        y2={height - AXIS_H + 4}
        strokeWidth={1.25}
        className="stroke-ink opacity-55"
      />

      {/* Time axis */}
      <g transform={`translate(0 ${height - AXIS_H})`}>
        <line x1={left} x2={x(tEnd)} y1={0} y2={0} className="stroke-rule" />
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={0} y2={5} className="stroke-ink-3" />
            <text x={x(t)} y={18} textAnchor="middle" className="fill-ink-3 font-mono text-[10.5px]">
              {t / 1000}s
            </text>
          </g>
        ))}
      </g>
      <title>{`Timeline, limit ${config.limit} per ${config.windowMs / 1000}s`}</title>
    </svg>
  );
}

function Overlay({
  frame,
  state,
  sim,
  lane,
}: {
  frame: LaneFrame;
  state: LimiterState;
  sim: RateLimitSim;
  lane: number;
}) {
  const common = { frame, config: sim.limiterConfig, events: sim.events, lane };
  switch (state.algorithm) {
    case 'token-bucket':
      return <TokenBucketOverlay frame={frame} state={state} />;
    case 'fixed-window':
      return <FixedWindowOverlay {...common} state={state} />;
    case 'sliding-log':
      return <SlidingLogOverlay {...common} state={state} />;
    case 'sliding-counter':
      return <SlidingCounterOverlay {...common} state={state} />;
  }
}
