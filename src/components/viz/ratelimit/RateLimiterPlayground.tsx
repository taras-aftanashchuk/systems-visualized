import { useRef, useState } from 'react';
import { SendHorizontal, Zap } from 'lucide-react';
import { ALGORITHMS, type Algorithm } from '@/lib/ratelimit';
import { RateLimitSim, type TrafficMode } from '@/lib/sim/rateLimitSim';
import { Button } from '@/components/ui/button';
import { FieldLabel } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { SegmentedControl } from '@/components/ui/toggle-group';
import { Legend, PlaybackBar, Tally, VizCard } from '../PlaybackBar';
import { usePlayback, useSimulation } from '../useSimulation';
import { ResponseBadge } from './ResponseBadge';
import { StateView } from './StateViews';
import { Timeline } from './Timeline';

const TRAFFIC_MODES = [
  { value: 'off', label: 'Off' },
  { value: 'steady', label: 'Steady' },
  { value: 'random', label: 'Random' },
] as const satisfies readonly { value: TrafficMode; label: string }[];

function createSim(algorithm: Algorithm) {
  const sim = new RateLimitSim({ algorithms: [algorithm], config: { limit: 10, windowMs: 5000 } });
  sim.setTraffic('steady', 1);
  return sim;
}

/** One limiter you can poke at: send requests, change the limits, watch the state. */
interface Props {
  initialAlgorithm?: Algorithm;
  /** Hide the algorithm picker, e.g. when the playground sits in that algorithm's own section. */
  lockAlgorithm?: boolean;
}

export default function RateLimiterPlayground({ initialAlgorithm = 'token-bucket', lockAlgorithm = false }: Props) {
  // The simulation is the single source of truth for algorithm, limits and traffic.
  const sim = useSimulation(() => createSim(initialAlgorithm));
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const card = useRef<HTMLElement>(null);
  usePlayback(sim, card, { playing, speed });

  const algorithm = sim.algorithmIds[0];
  const info = ALGORITHMS.find((a) => a.id === algorithm)!;
  const { limit, windowMs } = sim.limiterConfig;
  const last = sim.last;

  const sendOne = () => {
    sim.burst(1);
    if (!playing) sim.advance(1); // process it right away while paused
  };
  const sendBurst = () => {
    sim.burst(limit);
    setPlaying(true);
  };

  return (
    <VizCard ref={card} label={`${info.name} playground`}>
      <div className="flex flex-col gap-3 border-b border-rule px-5 py-4">
        {lockAlgorithm ? (
          <p className="font-serif text-lg font-semibold">{info.name}</p>
        ) : (
          <SegmentedControl
            label="Algorithm"
            options={ALGORITHMS.map((a) => ({ value: a.id, label: a.name }))}
            value={algorithm}
            onChange={(a) => sim.setAlgorithms([a])}
            className="self-start"
          />
        )}
        <p className="text-sm leading-relaxed text-ink-2">{info.summary}</p>
      </div>

      <div className="grid gap-6 px-5 py-5 @2xl:grid-cols-[15rem_minmax(0,1fr)]">
        <StateView state={sim.peek(0)} now={sim.t} config={sim.limiterConfig} />

        <div className="@container flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="solid" onClick={sendOne}>
              <SendHorizontal aria-hidden /> Send request
            </Button>
            <Button onClick={sendBurst}>
              <Zap aria-hidden /> Burst ×{limit}
            </Button>
          </div>
          <ResponseBadge id={last?.id} decision={last?.decisions[0]} />

          <div className="grid gap-x-6 gap-y-4 @sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <FieldLabel>Background traffic</FieldLabel>
              <SegmentedControl
                size="sm"
                label="Background traffic"
                options={TRAFFIC_MODES}
                value={sim.mode}
                onChange={(mode) => sim.setTraffic(mode, sim.ratePerSec)}
                className="self-start"
              />
            </div>
            <Slider
              label="Rate"
              value={sim.ratePerSec}
              min={0.5}
              max={8}
              step={0.5}
              disabled={sim.mode === 'off'}
              format={(v) => `${v} req/s`}
              onChange={(rate) => sim.setTraffic(sim.mode, rate)}
            />
            <Slider
              label="Limit"
              value={limit}
              min={1}
              max={20}
              format={(v) => `${v} requests`}
              onChange={(l) => sim.setConfig({ limit: l, windowMs })}
            />
            <Slider
              label="Window"
              value={windowMs / 1000}
              min={1}
              max={10}
              format={(v) => `${v} s`}
              onChange={(s) => sim.setConfig({ limit, windowMs: s * 1000 })}
            />
          </div>
        </div>
      </div>

      <div className="border-t border-rule px-3 pt-3 pb-1">
        <Timeline sim={sim} lanes={[{ index: 0, algorithm }]} />
      </div>

      <PlaybackBar
        playing={playing}
        onPlayingChange={setPlaying}
        speed={speed}
        onSpeedChange={setSpeed}
        onRestart={() => sim.reset()}
      >
        <Legend />
        <Tally {...sim.stats[0]} />
      </PlaybackBar>
    </VizCard>
  );
}
