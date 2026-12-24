import { useRef, useState } from 'react';
import { mm1MeanMs, mm1P99Ms } from '@/lib/loadbalancing/stats';
import { QueueSim, SERVICE_MS } from '@/lib/sim/queueSim';
import { Slider } from '@/components/ui/slider';
import { PlaybackBar, VizCard } from '../PlaybackBar';
import { useParentWidth } from '../useParentWidth';
import { usePlayback, useSimulation } from '../useSimulation';
import { formatMs } from './ServerRows';

/** Highest latency on the chart's y axis. */
const Y_MAX_MS = 4000;
const SETTLED_AFTER = 300;

/** One server and its queue, next to the latency-vs-utilization curve it lives on. */
export default function LatencyCurve({ utilization = 50 }: { utilization?: number }) {
  const sim = useSimulation(() => new QueueSim(utilization));
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(2);
  const card = useRef<HTMLElement>(null);
  usePlayback(sim, card, { playing, speed });

  const u = sim.utilization / 100;
  const theoryMean = mm1MeanMs(SERVICE_MS, u);
  const theoryP99 = mm1P99Ms(SERVICE_MS, u);
  const measuredL = sim.meanInSystem();
  const littleL = (sim.measuredRate() / 1000) * sim.meanMs();
  // Until a few hundred requests have finished, the measured numbers are mostly noise.
  const settling = sim.latencies.length < SETTLED_AFTER;

  return (
    <VizCard ref={card} label="Latency and utilization">
      <div className="border-b border-rule px-5 py-4">
        <Slider
          label="Server utilization"
          value={sim.utilization}
          min={10}
          max={95}
          step={5}
          format={(v) => `${v}% busy · ${((v / 100) * (1000 / SERVICE_MS)).toFixed(1)} req/s`}
          onChange={(v) => sim.setUtilization(v)}
        />
      </div>

      <div className="px-3 pt-3">
        <QueueStrip sim={sim} />
      </div>
      <div className="px-3 pt-1 pb-2">
        <Curve sim={sim} />
      </div>

      <div className="overflow-x-auto border-t border-rule px-5 py-3">
        <table className="w-full font-mono text-xs whitespace-nowrap">
          <thead className="text-left text-ink-3">
            <tr>
              <th className="py-1 font-normal" />
              <th className="font-normal">theory</th>
              <th className="font-normal">
                measured{settling && <span className="text-ink-3 normal-case"> (settling…)</span>}
              </th>
            </tr>
          </thead>
          <tbody className="text-ink [&_td:last-child]:transition-colors">
            <tr className="border-t border-rule/60">
              <td className="py-1 text-ink-2">average time (wait + work)</td>
              <td>{formatMs(Math.round(theoryMean))}</td>
              <td className={settling ? 'text-ink-3' : undefined} aria-label="measured average">
                {formatMs(Math.round(sim.meanMs()))}
              </td>
            </tr>
            <tr className="border-t border-rule/60">
              <td className="py-1 text-ink-2">p99</td>
              <td>{formatMs(Math.round(theoryP99))}</td>
              <td className={settling ? 'text-ink-3' : undefined}>{formatMs(sim.p99Ms())}</td>
            </tr>
            <tr className="border-t border-rule/60">
              <td className="py-1 text-ink-2">requests in the system</td>
              <td>
                {littleL.toFixed(1)} <span className="text-ink-3">(rate × time)</span>
              </td>
              <td className={settling ? 'text-ink-3' : undefined}>{measuredL.toFixed(1)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <PlaybackBar
        playing={playing}
        onPlayingChange={setPlaying}
        speed={speed}
        onSpeedChange={setSpeed}
        onRestart={() => sim.reset()}
      >
        <span className="text-ink-3">{sim.latencies.length} requests measured</span>
      </PlaybackBar>
    </VizCard>
  );
}

/** Arrivals → waiting requests → the server, with a progress bar on the one being served. */
function QueueStrip({ sim }: { sim: QueueSim }) {
  const [svgRef, width] = useParentWidth(720);
  const h = 48;
  const serverW = 70;
  const serverX = width - serverW - 1;
  const maxDots = Math.max(1, Math.floor((serverX - 70) / 11));
  const waiting = sim.queue.length;
  const shown = Math.min(waiting, maxDots);
  const job = sim.current;
  const progress = job ? Math.min(1, (sim.t - (job.finishAt - job.workMs)) / job.workMs) : 0;

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${h}`}
      width="100%"
      className="block h-auto select-none"
      role="img"
      aria-label={`${waiting} requests waiting`}
    >
      <text x={0} y={h / 2 + 4} className="fill-ink-3 font-mono text-[11px]">
        queue
      </text>
      <line x1={46} x2={serverX} y1={h / 2} y2={h / 2} className="stroke-rule" />
      {Array.from({ length: shown }, (_, k) => (
        <circle
          key={k}
          cx={serverX - 12 - k * 11}
          cy={h / 2}
          r={4}
          className={waiting > 10 ? 'fill-deny' : 'fill-ink-3'}
        />
      ))}
      {waiting > shown && (
        <text x={serverX - 16 - shown * 11} y={h / 2 + 4} textAnchor="end" className="fill-deny font-mono text-[11px]">
          +{waiting - shown}
        </text>
      )}
      <rect x={serverX} y={4} width={serverW} height={h - 8} rx={8} className="fill-card stroke-rule-strong" />
      {job && <rect x={serverX + 1} y={h - 6} width={(serverW - 2) * progress} height={2} className="fill-accent" />}
      <text x={serverX + serverW / 2} y={h / 2 + 4} textAnchor="middle" className="fill-ink text-[12px] font-semibold">
        {job ? 'busy' : 'idle'}
      </text>
    </svg>
  );
}

/** Theory curves for the average and p99, with the measured values as dots. */
function Curve({ sim }: { sim: QueueSim }) {
  const [svgRef, width] = useParentWidth(720);
  const h = 220;
  const pad = { l: 44, r: 12, t: 10, b: 28 };
  const x = (u: number) => pad.l + (u / 100) * (width - pad.l - pad.r);
  const y = (ms: number) => pad.t + (1 - Math.min(ms, Y_MAX_MS) / Y_MAX_MS) * (h - pad.t - pad.b);

  const curve = (f: (u: number) => number) => {
    const points: string[] = [];
    for (let u = 0; u <= 97; u++) {
      const ms = f(u / 100);
      points.push(`${x(u).toFixed(1)},${y(ms).toFixed(1)}`);
      if (ms > Y_MAX_MS) break;
    }
    return points.join(' ');
  };
  const u = sim.utilization;
  const measuredMean = sim.meanMs();
  const measuredP99 = sim.p99Ms();

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${h}`}
      width="100%"
      className="block h-auto select-none"
      role="img"
      aria-label="Latency against utilization"
    >
      {[0, 1000, 2000, 3000, 4000].map((ms) => (
        <g key={ms}>
          <line
            x1={pad.l}
            x2={width - pad.r}
            y1={y(ms)}
            y2={y(ms)}
            className="stroke-rule"
            strokeDasharray={ms ? '2 4' : undefined}
          />
          <text x={pad.l - 6} y={y(ms) + 4} textAnchor="end" className="fill-ink-3 font-mono text-[10px]">
            {ms === 0 ? '0' : `${ms / 1000}s`}
          </text>
        </g>
      ))}
      {[0, 25, 50, 75, 100].map((v) => (
        <text key={v} x={x(v)} y={h - 8} textAnchor="middle" className="fill-ink-3 font-mono text-[10px]">
          {v}%
        </text>
      ))}

      <polyline
        points={curve((v) => mm1P99Ms(SERVICE_MS, v))}
        fill="none"
        strokeWidth={1.5}
        strokeDasharray="5 4"
        className="stroke-deny"
      />
      <polyline points={curve((v) => mm1MeanMs(SERVICE_MS, v))} fill="none" strokeWidth={2} className="stroke-accent" />

      <line x1={x(u)} x2={x(u)} y1={pad.t} y2={h - pad.b} className="stroke-ink-3" strokeDasharray="2 3" />
      {sim.latencies.length > 0 && (
        <>
          <circle cx={x(u)} cy={y(measuredP99)} r={5} className="fill-card stroke-deny" strokeWidth={2} />
          <circle cx={x(u)} cy={y(measuredMean)} r={5} className="fill-card stroke-accent" strokeWidth={2} />
        </>
      )}

      <g className="font-mono text-[10px]">
        <line x1={pad.l + 8} x2={pad.l + 26} y1={pad.t + 8} y2={pad.t + 8} strokeWidth={2} className="stroke-accent" />
        <text x={pad.l + 30} y={pad.t + 11} className="fill-ink-2">
          average
        </text>
        <line
          x1={pad.l + 90}
          x2={pad.l + 108}
          y1={pad.t + 8}
          y2={pad.t + 8}
          strokeWidth={1.5}
          strokeDasharray="5 4"
          className="stroke-deny"
        />
        <text x={pad.l + 112} y={pad.t + 11} className="fill-ink-2">
          p99
        </text>
        <circle cx={pad.l + 150} cy={pad.t + 8} r={4} className="fill-card stroke-ink-2" strokeWidth={1.5} />
        <text x={pad.l + 158} y={pad.t + 11} className="fill-ink-2">
          measured
        </text>
      </g>
    </svg>
  );
}
