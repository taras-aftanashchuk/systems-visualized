import type { ReactNode } from 'react';
import { motion } from 'motion/react';
import type {
  FixedWindowState,
  LimiterConfig,
  LimiterState,
  SlidingCounterState,
  SlidingLogState,
  TokenBucketState,
} from '@/lib/ratelimit';
import { cn } from '@/components/ui/cn';

const spring = { type: 'spring', stiffness: 520, damping: 34 } as const;

/** The algorithm's internal state, drawn so you can watch it change. */
export function StateView({ state, now, config }: { state: LimiterState; now: number; config: LimiterConfig }) {
  switch (state.algorithm) {
    case 'token-bucket':
      return <TokenBucketView state={state} />;
    case 'fixed-window':
      return <FixedWindowView state={state} now={now} config={config} />;
    case 'sliding-log':
      return <SlidingLogView state={state} now={now} config={config} />;
    case 'sliding-counter':
      return <SlidingCounterView state={state} config={config} />;
  }
}

function Headline({ value, unit, full }: { value: string; unit: string; full?: boolean }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className={cn('font-mono text-3xl font-medium tabular-nums', full ? 'text-deny' : 'text-ink')}>
        {value}
      </span>
      <span className="text-sm text-ink-2">{unit}</span>
    </div>
  );
}

function Note({ children }: { children: ReactNode }) {
  return <p className="font-mono text-xs leading-relaxed text-ink-3">{children}</p>;
}

/* ---------------- Token bucket ---------------- */

function TokenBucketView({ state }: { state: TokenBucketState }) {
  const cols = 5;
  const rows = Math.ceil(state.capacity / cols);
  // Fill from the bottom row up, left to right, like tokens settling in a bucket.
  const cells = Array.from({ length: rows * cols }, (_, visual) => {
    const r = Math.floor(visual / cols);
    const c = visual % cols;
    const slot = (rows - 1 - r) * cols + c;
    return slot < state.capacity ? Math.max(0, Math.min(1, state.tokens - slot)) : null;
  });
  return (
    <div className="flex flex-col gap-3">
      <Headline value={state.tokens.toFixed(1)} unit={`/ ${state.capacity} tokens`} full={state.tokens < 1} />
      <div className="w-fit rounded-b-[20px] border-x-2 border-b-2 border-rule-strong px-3 pt-3 pb-3">
        <div className="grid grid-cols-5 gap-1.5">
          {cells.map((fill, i) =>
            fill === null ? (
              <span key={i} className="size-6" />
            ) : (
              <span key={i} className="relative size-6 rounded-full border border-dashed border-rule-strong">
                <motion.span
                  className="absolute inset-[-1px] rounded-full bg-token"
                  initial={false}
                  animate={{ scale: fill, opacity: fill >= 1 ? 1 : 0.45 + fill * 0.4 }}
                  transition={spring}
                />
              </span>
            ),
          )}
        </div>
      </div>
      <Note>refills {fmt(state.refillPerSec)} tokens/s · 1 per request</Note>
    </div>
  );
}

/* ---------------- Fixed window ---------------- */

function FixedWindowView({ state, now, config }: { state: FixedWindowState; now: number; config: LimiterConfig }) {
  const elapsed = Math.max(0, now - state.windowStart);
  const left = Math.max(0, config.windowMs - elapsed);
  const full = state.count >= config.limit;
  return (
    <div className="flex flex-col gap-3">
      <Headline value={String(state.count)} unit={`/ ${config.limit} used this window`} full={full} />
      <SlotGrid limit={config.limit} render={(i) => (i < state.count ? 1 : 0)} color="var(--ok)" />
      <div>
        <div className="h-1.5 overflow-hidden rounded-full bg-rule">
          <div className="h-full rounded-full bg-accent" style={{ width: `${(elapsed / config.windowMs) * 100}%` }} />
        </div>
        <Note>
          window #{Math.floor(state.windowStart / config.windowMs) + 1} · resets in {fmt(left / 1000)}s
        </Note>
      </div>
    </div>
  );
}

/* ---------------- Sliding log ---------------- */

function SlidingLogView({ state, now, config }: { state: SlidingLogState; now: number; config: LimiterConfig }) {
  const full = state.timestamps.length >= config.limit;
  const oldest = state.timestamps[0];
  return (
    <div className="flex flex-col gap-3">
      <Headline
        value={String(state.timestamps.length)}
        unit={`/ ${config.limit} in the last ${fmt(config.windowMs / 1000)}s`}
        full={full}
      />
      <SlotGrid
        limit={config.limit}
        render={(i) => {
          const t = state.timestamps[i];
          return t === undefined ? 0 : Math.max(0, (t + config.windowMs - now) / config.windowMs);
        }}
        color="var(--ok)"
        drain
      />
      <Note>
        {oldest === undefined
          ? 'log is empty'
          : `oldest entry expires in ${fmt((oldest + config.windowMs - now) / 1000)}s`}
      </Note>
    </div>
  );
}

/* ---------------- Sliding counter ---------------- */

function SlidingCounterView({ state, config }: { state: SlidingCounterState; config: LimiterConfig }) {
  const scale = Math.max(config.limit, state.previous, state.current, 1);
  const pct = (v: number) => `${(v / scale) * 100}%`;
  const weighted = state.previous * state.previousWeight;
  const full = state.estimate + 1 > config.limit;
  return (
    <div className="flex flex-col gap-3">
      <Headline value={state.estimate.toFixed(1)} unit={`/ ${config.limit} estimated`} full={full} />
      <div className="flex flex-col gap-2 font-mono text-[11px] text-ink-3">
        <BarRow label={`prev ${state.previous}`}>
          <div className="absolute inset-y-0 left-0 rounded-sm bg-accent/25" style={{ width: pct(state.previous) }} />
          <div className="absolute inset-y-0 left-0 rounded-sm bg-accent" style={{ width: pct(weighted) }} />
        </BarRow>
        <BarRow label={`curr ${state.current}`}>
          <div className="absolute inset-y-0 left-0 rounded-sm bg-ok" style={{ width: pct(state.current) }} />
        </BarRow>
        <BarRow label="sum" limitAt={pct(config.limit)}>
          <div className="absolute inset-y-0 left-0 rounded-sm bg-accent" style={{ width: pct(weighted) }} />
          <div
            className="absolute inset-y-0 rounded-sm bg-ok"
            style={{ left: pct(weighted), width: pct(state.current) }}
          />
        </BarRow>
      </div>
      <Note>
        {state.previous} × {state.previousWeight.toFixed(2)} + {state.current} = {state.estimate.toFixed(2)}
      </Note>
    </div>
  );
}

function BarRow({ label, children, limitAt }: { label: string; children: ReactNode; limitAt?: string }) {
  return (
    <div className="grid grid-cols-[4.5rem_1fr] items-center gap-2">
      <span>{label}</span>
      <div className="relative h-3.5 rounded-sm bg-rule/70">
        {children}
        {limitAt && <div className="absolute -inset-y-1 w-0.5 bg-deny" style={{ left: limitAt }} />}
      </div>
    </div>
  );
}

/* ---------------- Shared ---------------- */

function SlotGrid({
  limit,
  render,
  color,
  drain = false,
}: {
  limit: number;
  /** 0..1 fill for slot i. */
  render: (i: number) => number;
  color: string;
  drain?: boolean;
}) {
  return (
    <div className="grid grid-cols-10 gap-1">
      {Array.from({ length: limit }, (_, i) => {
        const fill = render(i);
        return (
          <div key={i} className="relative h-6 overflow-hidden rounded-[4px] border border-rule-strong bg-card">
            {fill > 0 && (
              <motion.div
                className="absolute inset-x-0 bottom-0"
                style={{ background: color, opacity: drain ? 0.35 + fill * 0.65 : 1 }}
                initial={{ height: '0%' }}
                animate={{ height: `${fill * 100}%` }}
                transition={drain ? { duration: 0 } : spring}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function fmt(n: number): string {
  return n >= 10 || Number.isInteger(n) ? n.toFixed(0) : n.toFixed(1);
}
