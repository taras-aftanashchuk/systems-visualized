import type { ReactNode, Ref } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/toggle-group';

const SPEEDS = [
  { value: '0.25', label: '¼×' },
  { value: '0.5', label: '½×' },
  { value: '1', label: '1×' },
  { value: '2', label: '2×' },
] as const;

interface Props {
  playing: boolean;
  onPlayingChange: (playing: boolean) => void;
  speed: number;
  onSpeedChange: (speed: number) => void;
  onRestart: () => void;
  /** Show "Replay" instead of play/pause (e.g. a finished scenario). */
  finished?: boolean;
  restartLabel?: string;
  children?: ReactNode;
}

/** Footer shared by every visualization: play/pause, speed, restart, plus extra info on the right. */
export function PlaybackBar({
  playing,
  onPlayingChange,
  speed,
  onSpeedChange,
  onRestart,
  finished = false,
  restartLabel = 'Reset',
  children,
}: Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-rule bg-paper/60 px-5 py-3">
      <div className="flex flex-wrap items-center gap-2">
        {finished ? (
          <Button variant="ghost" size="sm" onClick={onRestart}>
            <RotateCcw aria-hidden /> Replay
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={() => onPlayingChange(!playing)}>
            {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
            {playing ? 'Pause' : 'Play'}
          </Button>
        )}
        <SegmentedControl
          size="sm"
          label="Playback speed"
          options={SPEEDS}
          value={String(speed) as (typeof SPEEDS)[number]['value']}
          onChange={(v) => onSpeedChange(Number(v))}
        />
        {!finished && (
          <Button variant="ghost" size="sm" onClick={onRestart}>
            <RotateCcw aria-hidden /> {restartLabel}
          </Button>
        )}
      </div>
      <div className="flex items-center gap-4 font-mono text-xs">{children}</div>
    </div>
  );
}

export function Legend() {
  return (
    <span className="hidden items-center gap-3 text-ink-3 @md:flex">
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-0.5 rounded bg-ok" /> allowed
      </span>
      <span className="flex items-center gap-1.5">
        <span className="h-3 w-0.5 rounded bg-deny" /> rejected
      </span>
    </span>
  );
}

export function Tally({ allowed, denied }: { allowed: number; denied: number }) {
  return (
    <>
      <span className="text-ok" aria-label={`${allowed} allowed`}>
        ✓ {allowed}
      </span>
      <span className="text-deny" aria-label={`${denied} rejected`}>
        ✕ {denied}
      </span>
    </>
  );
}

/**
 * Card frame used by all visualizations. It is a labelled region so screen
 * readers (and tests) can find it; `@container` lets the inside adapt to the
 * card's own width.
 */
export function VizCard({ label, children, ref }: { label: string; children: ReactNode; ref?: Ref<HTMLElement> }) {
  return (
    <section
      ref={ref}
      aria-label={label}
      className="@container overflow-hidden rounded-2xl border border-rule bg-card shadow-[0_1px_0_var(--rule),0_12px_40px_-24px_rgb(0_0_0/0.25)]"
    >
      {children}
    </section>
  );
}
