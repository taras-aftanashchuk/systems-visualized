import { useRef, useState, type ReactNode } from 'react';
import { ListPlus } from 'lucide-react';
import { HEAVY_MS, WorkQueueSim, type Task, type Worker } from '@/lib/sim/workQueueSim';
import { Button } from '@/components/ui/button';
import { FieldLabel } from '@/components/ui/label';
import { SegmentedControl } from '@/components/ui/toggle-group';
import { cn } from '@/components/ui/cn';
import { PlaybackBar, VizCard } from '../PlaybackBar';
import { usePlayback, useSimulation } from '../useSimulation';

const PREFETCH = [
  { value: '0', label: 'Unlimited' },
  { value: '1', label: 'prefetch = 1' },
] as const;

/** Two workers compete for tasks; compare round-robin push with prefetch = 1. */
export default function WorkQueue({ prefetch = 0 }: { prefetch?: number }) {
  const sim = useSimulation(() => new WorkQueueSim(prefetch));
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const card = useRef<HTMLElement>(null);
  usePlayback(sim, card, { playing, speed });

  const running = sim.totalDone > 0 || sim.workers.some((w) => w.unacked.length > 0);
  const elapsed = (sim.finishedAt ?? sim.t) / 1000;

  return (
    <VizCard ref={card} label="Work queue">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-rule px-5 py-4">
        <div className="flex flex-col gap-2">
          <FieldLabel>Consumer prefetch</FieldLabel>
          <SegmentedControl
            size="sm"
            label="Consumer prefetch"
            options={PREFETCH}
            value={String(sim.prefetch) as (typeof PREFETCH)[number]['value']}
            onChange={(v) => sim.setPrefetch(Number(v))}
          />
        </div>
        <Button
          variant="solid"
          onClick={() => {
            sim.publish(10);
            setPlaying(true);
          }}
        >
          <ListPlus aria-hidden /> Publish 10 tasks
        </Button>
      </div>

      <div className="flex flex-col gap-4 px-5 py-5">
        <Row label="Queue" hint={`${sim.queue.length} waiting`}>
          {sim.queue.map((t) => (
            <TaskBlock key={t.id} task={t} />
          ))}
        </Row>
        {sim.workers.map((w) => (
          <WorkerRow key={w.name} worker={w} now={sim.t} />
        ))}
      </div>

      <PlaybackBar
        playing={playing}
        onPlayingChange={setPlaying}
        speed={speed}
        onSpeedChange={setSpeed}
        onRestart={() => sim.reset()}
      >
        <span className="text-ink-2" aria-live="polite">
          {sim.finishedAt !== null
            ? `all done in ${elapsed.toFixed(1)}s`
            : running
              ? `${elapsed.toFixed(1)}s`
              : 'publish some tasks'}
        </span>
      </PlaybackBar>
    </VizCard>
  );
}

function Row({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-3">
      <div>
        <p className="text-sm font-semibold">{label}</p>
        <p className="font-mono text-[11px] text-ink-3">{hint}</p>
      </div>
      <div className="flex min-h-9 flex-wrap items-center gap-1 rounded-lg border border-dashed border-rule p-1.5">
        {children}
      </div>
    </div>
  );
}

function TaskBlock({ task, progress }: { task: Task; progress?: number }) {
  const heavy = task.workMs === HEAVY_MS;
  return (
    <span
      className={cn(
        'relative h-6 overflow-hidden rounded-[4px] border font-mono text-[10px] leading-6',
        heavy ? 'w-14 border-token bg-token-soft text-token' : 'w-6 border-accent bg-accent-soft text-accent',
      )}
      title={`task ${task.id}: ${heavy ? 'heavy' : 'light'} (${task.workMs / 1000}s)`}
    >
      {progress !== undefined && (
        <span
          className={cn('absolute inset-y-0 left-0', heavy ? 'bg-token/40' : 'bg-accent/40')}
          style={{ width: `${progress * 100}%` }}
        />
      )}
      <span className="relative px-1">{task.id}</span>
    </span>
  );
}

function WorkerRow({ worker, now }: { worker: Worker; now: number }) {
  const [current, ...rest] = worker.unacked;
  const progress = current && worker.busyUntil !== null ? 1 - (worker.busyUntil - now) / current.workMs : 0;
  return (
    <Row label={worker.name} hint={`${worker.unacked.length} unacked · ${worker.done} done`}>
      {current && <TaskBlock task={current} progress={Math.max(0, Math.min(1, progress))} />}
      {rest.map((t) => (
        <TaskBlock key={t.id} task={t} />
      ))}
    </Row>
  );
}
