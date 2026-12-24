import { useRef, useState } from 'react';
import { BALANCERS } from '@/lib/loadbalancing';
import { LoadBalancerSim, SLOW_FACTOR, type LbCluster } from '@/lib/sim/loadBalancerSim';
import { cn } from '@/components/ui/cn';
import { FieldLabel } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { SegmentedControl } from '@/components/ui/toggle-group';
import { PlaybackBar, VizCard } from '../PlaybackBar';
import { usePlayback, useSimulation } from '../useSimulation';
import { formatMs } from './ServerRows';

const HEALTH = [
  { value: 'healthy', label: 'Healthy' },
  { value: 'slow', label: `${SLOW_FACTOR}× slower` },
] as const;

/** Bars are capped at this many requests so a runaway queue doesn't push the layout around. */
const BAR_CAP = 24;

/** The same traffic, four balancers, side by side. */
export default function CompareBalancers({ rate = 14, slow = true }: { rate?: number; slow?: boolean }) {
  const sim = useSimulation(
    () =>
      new LoadBalancerSim(
        BALANCERS.map((b) => b.id),
        { rate, slow },
      ),
  );
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(2);
  const card = useRef<HTMLElement>(null);
  usePlayback(sim, card, { playing, speed });

  return (
    <VizCard ref={card} label="Balancer comparison">
      <div className="grid gap-x-6 gap-y-4 border-b border-rule px-5 py-4 @xl:grid-cols-2">
        <Slider
          label="Traffic"
          value={sim.settings.rate}
          min={0}
          max={30}
          format={(v) => `${v} req/s`}
          onChange={(v) => sim.setRate(v)}
        />
        <div className="flex flex-col gap-2">
          <FieldLabel>Server D</FieldLabel>
          <SegmentedControl
            size="sm"
            label="Server D"
            options={HEALTH}
            value={sim.slow ? 'slow' : 'healthy'}
            onChange={(v) => sim.setSlow(v === 'slow')}
            className="self-start"
          />
        </div>
      </div>

      <div className="grid gap-px bg-rule @xl:grid-cols-2">
        {sim.clusters.map((c, i) => (
          <Panel key={c.balancer.id} cluster={c} name={BALANCERS[i].name} />
        ))}
      </div>

      <PlaybackBar
        playing={playing}
        onPlayingChange={setPlaying}
        speed={speed}
        onSpeedChange={setSpeed}
        onRestart={() => sim.reset()}
        restartLabel="Restart"
      >
        <span className="text-ink-3">{(sim.t / 1000).toFixed(0)} s</span>
      </PlaybackBar>
    </VizCard>
  );
}

function Panel({ cluster, name }: { cluster: LbCluster; name: string }) {
  const p99 = cluster.p99();
  return (
    <section aria-label={name} className="flex flex-col gap-2 bg-card px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-semibold text-ink">{name}</p>
        <span className="font-mono text-xs whitespace-nowrap text-ink-3">
          p50 <span className="text-ink">{formatMs(cluster.p50())}</span> · p99{' '}
          <span className={cn('text-ink', p99 > 3000 && 'text-deny')} data-testid="p99">
            {formatMs(p99)}
          </span>
        </span>
      </div>
      <ul className="flex flex-col gap-1">
        {cluster.servers.map((s, i) => {
          const slow = cluster.slowFactorOf(i) > 1;
          const queued = s.running.length + s.waiting.length;
          const running = Math.min(s.running.length, BAR_CAP);
          const waiting = Math.min(s.waiting.length, BAR_CAP - running);
          return (
            <li key={s.name} className="flex items-center gap-2 font-mono text-[11px]">
              <span className={cn('w-3 font-semibold', slow ? 'text-token' : 'text-ink')}>{s.name}</span>
              <span className="flex h-3 flex-1 gap-px overflow-hidden" aria-hidden>
                {Array.from({ length: running }, (_, k) => (
                  <span key={`r${k}`} className={cn('w-2 shrink-0 rounded-[2px]', slow ? 'bg-token' : 'bg-accent')} />
                ))}
                {Array.from({ length: waiting }, (_, k) => (
                  <span
                    key={`w${k}`}
                    className={cn('w-2 shrink-0 rounded-[2px]', s.waiting.length > 8 ? 'bg-deny' : 'bg-rule-strong')}
                  />
                ))}
              </span>
              <span className={cn('w-8 text-right', s.waiting.length > 8 ? 'text-deny' : 'text-ink-3')}>{queued}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
