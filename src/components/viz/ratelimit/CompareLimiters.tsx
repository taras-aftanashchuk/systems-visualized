import { useRef, useState } from 'react';
import { ALGORITHMS } from '@/lib/ratelimit';
import { RateLimitSim } from '@/lib/sim/rateLimitSim';
import { applyScenario, SCENARIOS, type Scenario } from '@/lib/sim/scenarios';
import { SegmentedControl } from '@/components/ui/toggle-group';
import { Legend, PlaybackBar, VizCard } from '../PlaybackBar';
import { usePlayback, useSimulation } from '../useSimulation';
import { Timeline } from './Timeline';

const LANES = ALGORITHMS.map((a, index) => ({ index, algorithm: a.id, label: a.name }));

function createSim(scenario: Scenario) {
  const sim = new RateLimitSim({ algorithms: ALGORITHMS.map((a) => a.id), config: scenario.config });
  applyScenario(sim, scenario);
  return sim;
}

/** One stream of requests, four limiters, side by side. */
export default function CompareLimiters({ initialScenario = 'boundary' }: { initialScenario?: string }) {
  const [scenario, setScenario] = useState(() => SCENARIOS.find((s) => s.id === initialScenario) ?? SCENARIOS[0]);
  const sim = useSimulation(() => createSim(scenario));
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(0.5);
  const card = useRef<HTMLElement>(null);

  const finished = scenario.durationMs !== undefined && sim.t >= scenario.durationMs;
  usePlayback(sim, card, { playing: playing && !finished, speed });

  const start = (next: Scenario) => {
    setScenario(next);
    applyScenario(sim, next);
    setPlaying(true);
  };

  return (
    <VizCard ref={card} label="Algorithm comparison">
      <div className="flex flex-col gap-3 border-b border-rule px-5 py-4">
        <SegmentedControl
          label="Scenario"
          options={SCENARIOS.map((s) => ({ value: s.id, label: s.name }))}
          value={scenario.id}
          onChange={(id) => start(SCENARIOS.find((s) => s.id === id)!)}
          className="self-start"
        />
        <p className="text-sm leading-relaxed text-ink-2">
          {scenario.description}{' '}
          <span className="font-mono text-xs text-ink-3">
            limit {scenario.config.limit} per {scenario.config.windowMs / 1000}s
          </span>
        </p>
      </div>

      <div className="px-3 pt-3 pb-1">
        <Timeline sim={sim} showLabels laneHeight={70} lanes={LANES} />
      </div>

      <PlaybackBar
        playing={playing}
        onPlayingChange={setPlaying}
        speed={speed}
        onSpeedChange={setSpeed}
        onRestart={() => start(scenario)}
        restartLabel="Restart"
        finished={finished}
      >
        <Legend />
      </PlaybackBar>
    </VizCard>
  );
}
