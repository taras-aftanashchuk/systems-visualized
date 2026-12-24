import { useState } from 'react';
import { murmur2, toPositive } from '@/lib/kafka/partitioner';
import { KEYS } from '@/lib/sim/kafkaSim';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/input';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/components/ui/cn';
import { VizCard } from '../PlaybackBar';

const encoder = new TextEncoder();

/** Type a key and watch Kafka's default partitioner pick its partition, step by step. */
export default function KeyPartitioner() {
  const [key, setKey] = useState('user-42');
  const [partitions, setPartitions] = useState(6);

  const bytes = encoder.encode(key);
  const hash = murmur2(bytes);
  const positive = toPositive(hash);
  const partition = positive % partitions;

  const steps = [
    { label: 'UTF-8 bytes', value: [...bytes].map((b) => b.toString(16).padStart(2, '0')).join(' ') || '(empty)' },
    { label: 'murmur2', value: hash.toLocaleString('en-US') },
    {
      label: 'toPositive',
      value: `${positive.toLocaleString('en-US')}  ${hash < 0 ? '(sign bit cleared)' : '(already positive)'}`,
    },
    { label: `% ${partitions}`, value: String(partition) },
  ];

  return (
    <VizCard label="Key to partition">
      <div className="grid gap-x-6 gap-y-4 px-5 py-4 @xl:grid-cols-2">
        <TextField
          label="Record key"
          value={key}
          onChange={(e) => setKey(e.target.value)}
          spellCheck={false}
          autoComplete="off"
        />
        <Slider label="Partitions" value={partitions} min={1} max={12} onChange={setPartitions} />
      </div>

      <div className="flex flex-wrap gap-1.5 px-5 pb-4">
        {KEYS.map((k) => (
          <Button key={k} size="sm" variant="ghost" className="font-mono text-xs" onClick={() => setKey(k)}>
            {k}
          </Button>
        ))}
      </div>

      <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-y-2 border-t border-rule px-5 py-4 font-mono text-xs">
        {steps.map((s) => (
          <div key={s.label} className="contents">
            <dt className="text-ink-3">{s.label}</dt>
            <dd className="truncate text-ink">{s.value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-wrap gap-1.5 border-t border-rule px-5 py-4" aria-live="polite">
        {Array.from({ length: partitions }, (_, p) => (
          <div
            key={p}
            className={cn(
              'grid h-10 min-w-12 place-items-center rounded-lg border font-mono text-xs transition-colors',
              p === partition ? 'border-accent bg-accent-soft text-accent' : 'border-rule text-ink-3',
            )}
            aria-current={p === partition ? 'true' : undefined}
          >
            P{p}
          </div>
        ))}
      </div>
    </VizCard>
  );
}
