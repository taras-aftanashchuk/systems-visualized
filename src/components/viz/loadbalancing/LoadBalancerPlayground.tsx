import { useRef, useState } from 'react';
import { BALANCERS, type BalancerId } from '@/lib/loadbalancing';
import { LoadBalancerSim, MEAN_WORK_MS, SLOW_FACTOR, WORKERS } from '@/lib/sim/loadBalancerSim';
import { FieldLabel } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { SegmentedControl } from '@/components/ui/toggle-group';
import { PlaybackBar, VizCard } from '../PlaybackBar';
import { usePlayback, useSimulation } from '../useSimulation';
import { LatencyStats, ServerRows } from './ServerRows';

const SHORT_NAMES: Record<BalancerId, string> = {
  'round-robin': 'Round robin',
  random: 'Random',
  'least-connections': 'Least conn.',
  'power-of-two': 'Two choices',
};

const HEALTH = [
  { value: 'healthy', label: 'Healthy' },
  { value: 'slow', label: `${SLOW_FACTOR}× slower` },
] as const;

interface Props {
  balancer?: BalancerId;
  /** Hide the algorithm picker (used in each algorithm's own section). */
  lockBalancer?: boolean;
  rate?: number;
  slow?: boolean;
}

/** One balancer, four servers, adjustable traffic, and a server that can turn slow. */
export default function LoadBalancerPlayground({ balancer = 'round-robin', lockBalancer = false, rate, slow }: Props) {
  const sim = useSimulation(() => new LoadBalancerSim([balancer], { rate, slow }));
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const card = useRef<HTMLElement>(null);
  usePlayback(sim, card, { playing, speed });

  const cluster = sim.clusters[0];
  const info = BALANCERS.find((b) => b.id === cluster.balancer.id)!;
  const label = lockBalancer ? `${info.name} playground` : 'Load balancer playground';

  return (
    <VizCard ref={card} label={label}>
      <div className="flex flex-col gap-3 border-b border-rule px-5 py-4">
        {lockBalancer ? (
          <p className="font-serif text-lg font-semibold">{info.name}</p>
        ) : (
          <SegmentedControl
            label="Algorithm"
            options={BALANCERS.map((b) => ({ value: b.id, label: SHORT_NAMES[b.id] }))}
            value={cluster.balancer.id}
            onChange={(id) => sim.setBalancer(id)}
            className="self-start"
          />
        )}
        <p className="text-sm text-ink-2">
          {info.summary}{' '}
          <span className="font-mono text-xs text-ink-3">
            {WORKERS} workers per server · {MEAN_WORK_MS} ms per request on average
          </span>
        </p>
      </div>

      <div className="px-3 pt-4 pb-3">
        <ServerRows cluster={cluster} now={sim.t} />
      </div>

      <div className="grid gap-x-6 gap-y-4 border-t border-rule px-5 py-4 @xl:grid-cols-2">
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

      <PlaybackBar
        playing={playing}
        onPlayingChange={setPlaying}
        speed={speed}
        onSpeedChange={setSpeed}
        onRestart={() => sim.reset()}
      >
        <span className="flex flex-wrap gap-3 text-ink-2">
          <LatencyStats cluster={cluster} />
        </span>
      </PlaybackBar>
    </VizCard>
  );
}
