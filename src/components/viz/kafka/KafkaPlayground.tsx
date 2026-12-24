import { useRef, useState } from 'react';
import { UserMinus, UserPlus } from 'lucide-react';
import { KafkaSim, KEYS, REBALANCE_MS, type KeyMode } from '@/lib/sim/kafkaSim';
import { Button } from '@/components/ui/button';
import { FieldLabel } from '@/components/ui/label';
import { CAT_BG, CAT_FILL, cat } from '@/components/ui/palette';
import { Slider } from '@/components/ui/slider';
import { SegmentedControl } from '@/components/ui/toggle-group';
import { cn } from '@/components/ui/cn';
import { PlaybackBar, VizCard } from '../PlaybackBar';
import { useParentWidth } from '../useParentWidth';
import { usePlayback, useSimulation } from '../useSimulation';

const KEY_MODES = [
  { value: 'none', label: 'No key' },
  { value: 'keys', label: '6 keys' },
  { value: 'hot', label: 'Hot key' },
] as const satisfies readonly { value: KeyMode; label: string }[];

const PARTITION_OPTIONS = ['1', '2', '3', '4', '5', '6'].map((v) => ({ value: v, label: v }));

interface Props {
  partitions?: number;
  consumers?: number;
  keyMode?: KeyMode;
  produceRate?: number;
  consumeRate?: number;
}

/** A producer, one topic with N partitions, and one consumer group you can grow and shrink. */
export default function KafkaPlayground({
  partitions = 4,
  consumers = 2,
  keyMode = 'keys',
  produceRate,
  consumeRate,
}: Props) {
  const sim = useSimulation(() => new KafkaSim({ partitions, consumers, keyMode, produceRate, consumeRate }));
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const card = useRef<HTMLElement>(null);
  usePlayback(sim, card, { playing, speed });

  const rebalanceLeft = Math.max(0, sim.rebalanceUntil - sim.t);

  return (
    <VizCard ref={card} label="Kafka consumer group">
      <div className="grid gap-x-6 gap-y-4 border-b border-rule px-5 py-4 @xl:grid-cols-2">
        <div className="flex flex-col gap-2">
          <FieldLabel>Partitions</FieldLabel>
          <SegmentedControl
            size="sm"
            label="Partitions"
            options={PARTITION_OPTIONS}
            value={String(sim.partitionCount)}
            onChange={(v) => sim.setPartitions(Number(v))}
            className="self-start"
          />
        </div>
        <div className="flex flex-col gap-2">
          <FieldLabel>Message keys</FieldLabel>
          <SegmentedControl
            size="sm"
            label="Message keys"
            options={KEY_MODES}
            value={sim.keyMode}
            onChange={(m) => sim.setKeyMode(m)}
            className="self-start"
          />
        </div>
      </div>

      <div className="relative px-3 pt-4 pb-2">
        <TopicDiagram sim={sim} />
        {rebalanceLeft > 0 && (
          <div
            role="status"
            className="absolute inset-x-5 top-2 rounded-lg bg-deny-soft px-3 py-1.5 text-center font-mono text-xs text-deny"
          >
            Rebalancing: the whole group is paused ({(rebalanceLeft / 1000).toFixed(1)}s)
          </div>
        )}
      </div>

      <div className="flex flex-col gap-4 border-t border-rule px-5 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => sim.addConsumer()} disabled={sim.consumers.length >= 8}>
            <UserPlus aria-hidden /> Add consumer
          </Button>
          <Button onClick={() => sim.removeConsumer()} disabled={sim.consumers.length === 0}>
            <UserMinus aria-hidden /> Remove consumer
          </Button>
          <div className="ml-auto flex gap-4 font-mono text-xs text-ink-2">
            <span aria-label={`total lag ${sim.totalLag}`}>
              lag <span className={cn('text-ink', sim.totalLag > 20 && 'text-deny')}>{sim.totalLag}</span>
            </span>
            <span>
              rebalances <span className="text-ink">{sim.rebalances}</span>
            </span>
          </div>
        </div>
        <div className="grid gap-x-6 gap-y-4 @xl:grid-cols-2">
          <Slider
            label="Producer"
            value={sim.produceRate}
            min={0}
            max={15}
            format={(v) => `${v} msg/s`}
            onChange={(v) => sim.setProduceRate(v)}
          />
          <Slider
            label="Each consumer"
            value={sim.consumeRate}
            min={1}
            max={10}
            format={(v) => `${v} msg/s`}
            onChange={(v) => sim.setConsumeRate(v)}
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
        <KeyLegend mode={sim.keyMode} />
      </PlaybackBar>
    </VizCard>
  );
}

function KeyLegend({ mode }: { mode: KeyMode }) {
  if (mode === 'none') return <span className="hidden text-ink-3 @md:inline">grey = no key</span>;
  return (
    <span className="hidden items-center gap-2 text-ink-3 @md:flex">
      {KEYS.map((k, i) => (
        <span key={k} className="flex items-center gap-1">
          <span className={cn('size-2.5 rounded-sm', cat(CAT_BG, i))} />
          {k.replace('user-', 'u')}
        </span>
      ))}
    </span>
  );
}

const ROW_H = 40;
const BOX_H = 38;
const BOX_GAP = 8;
const CELL = 10;
const CELL_GAP = 2;

/** Producer → partitions (logs) → consumers, drawn at 1:1 pixel scale. */
function TopicDiagram({ sim }: { sim: KafkaSim }) {
  const [svgRef, width] = useParentWidth(720);
  const narrow = width < 560;

  const producerW = narrow ? 0 : 84;
  const consumerW = narrow ? 92 : 138;
  const gap = narrow ? 18 : 30;
  const laneX0 = producerW ? producerW + gap : 4;
  const laneX1 = width - consumerW - gap;
  const cellsX0 = laneX0 + 30;
  const cellsX1 = laneX1 - 48;
  const capacity = Math.max(4, Math.floor((cellsX1 - cellsX0) / (CELL + CELL_GAP)));

  const P = sim.partitionCount;
  const C = sim.consumers.length;
  const consumersH = C * BOX_H + Math.max(0, C - 1) * BOX_GAP;
  const height = Math.max(P * ROW_H, consumersH, 2 * ROW_H) + 24;
  const laneTop = (height - P * ROW_H) / 2;
  const boxTop = (height - consumersH) / 2;
  const rowY = (p: number) => laneTop + p * ROW_H + ROW_H / 2;
  const boxY = (i: number) => boxTop + i * (BOX_H + BOX_GAP);
  const consumerX = width - consumerW;
  const now = sim.t;

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      className="block h-auto select-none"
      role="img"
      aria-label={`Topic with ${P} partitions and ${C} consumers`}
    >
      {/* Producer */}
      {producerW > 0 && (
        <g>
          {Array.from({ length: P }, (_, p) => (
            <path
              key={p}
              d={`M ${producerW} ${height / 2} C ${producerW + gap / 2} ${height / 2}, ${laneX0 - gap / 2} ${rowY(p)}, ${laneX0} ${rowY(p)}`}
              fill="none"
              className="stroke-rule-strong"
            />
          ))}
          <rect
            x={0}
            y={height / 2 - 26}
            width={producerW}
            height={52}
            rx={8}
            className="fill-card stroke-rule-strong"
          />
          <text x={producerW / 2} y={height / 2 - 4} textAnchor="middle" className="fill-ink text-[13px] font-semibold">
            Producer
          </text>
          <text x={producerW / 2} y={height / 2 + 14} textAnchor="middle" className="fill-ink-3 font-mono text-[11px]">
            {sim.produceRate}/s
          </text>
        </g>
      )}

      {/* Assignment lines: partition → consumer */}
      {sim.consumers.map((c, i) =>
        (sim.assignment.get(c.id) ?? []).map((p) => (
          <path
            key={`${c.id}-${p}`}
            d={`M ${laneX1} ${rowY(p)} C ${laneX1 + gap / 2} ${rowY(p)}, ${consumerX - gap / 2} ${boxY(i) + BOX_H / 2}, ${consumerX} ${boxY(i) + BOX_H / 2}`}
            fill="none"
            strokeWidth={1.5}
            strokeDasharray={sim.rebalancing ? '4 4' : undefined}
            className={sim.rebalancing ? 'stroke-deny' : 'stroke-ink-3'}
          />
        )),
      )}

      {/* Partitions */}
      {sim.partitions.map((partition, p) => {
        const y = rowY(p);
        const shown = partition.records.slice(-capacity);
        const startX = cellsX1 - shown.length * (CELL + CELL_GAP);
        const lag = sim.lag(p);
        const firstUnread = shown.findIndex((r) => r.offset >= partition.committed);
        const fresh = sim.recent.some((r) => r.partition === p && now - r.at < 250);
        return (
          <g key={p}>
            <rect
              x={laneX0}
              y={y - 15}
              width={laneX1 - laneX0}
              height={30}
              rx={6}
              className={cn('fill-paper stroke-rule', fresh && 'stroke-accent')}
            />
            <text x={laneX0 + 8} y={y + 4} className="fill-ink-2 font-mono text-[11px]">
              P{p}
            </text>
            {shown.map((r, i) => (
              <rect
                key={r.offset}
                x={startX + i * (CELL + CELL_GAP)}
                y={y - CELL / 2 - 3}
                width={CELL}
                height={CELL + 6}
                rx={2}
                className={r.keyIndex < 0 ? 'fill-ink-3' : cat(CAT_FILL, r.keyIndex)}
                opacity={r.offset < partition.committed ? 0.22 : 1}
              >
                <title>{`offset ${r.offset}${r.key ? `, key ${r.key}` : ', no key'}`}</title>
              </rect>
            ))}
            {firstUnread > 0 && (
              <line
                x1={startX + firstUnread * (CELL + CELL_GAP) - 1}
                x2={startX + firstUnread * (CELL + CELL_GAP) - 1}
                y1={y - 13}
                y2={y + 13}
                strokeWidth={1.5}
                className="stroke-ink"
              />
            )}
            <text
              x={laneX1 - 6}
              y={y + 4}
              textAnchor="end"
              className={cn('font-mono text-[11px]', lag > 10 ? 'fill-deny' : 'fill-ink-3')}
            >
              {lag > 0 ? `lag ${lag}` : 'ok'}
            </text>
          </g>
        );
      })}

      {/* Consumers */}
      {sim.consumers.map((c, i) => {
        const owned = sim.assignment.get(c.id) ?? [];
        const busy = sim.recent.some((r) => r.consumer === c.id && now - r.at < 250);
        return (
          <g key={c.id}>
            <rect
              x={consumerX}
              y={boxY(i)}
              width={consumerW}
              height={BOX_H}
              rx={8}
              strokeWidth={busy ? 1.5 : 1}
              className={cn(
                'fill-card',
                busy ? 'stroke-accent' : 'stroke-rule-strong',
                owned.length === 0 && 'opacity-60',
              )}
            />
            <text x={consumerX + 10} y={boxY(i) + 16} className="fill-ink text-[12px] font-semibold">
              C{c.id}
            </text>
            <text x={consumerX + 10} y={boxY(i) + 30} className="fill-ink-3 font-mono text-[10.5px]">
              {owned.length === 0 ? 'idle' : narrow ? `P${owned.join(',P')}` : `P${owned.join(', P')} · ${c.processed}`}
            </text>
          </g>
        );
      })}
      {C === 0 && (
        <text x={consumerX + consumerW / 2} y={height / 2 + 4} textAnchor="middle" className="fill-ink-3 text-[12px]">
          no consumers
        </text>
      )}
      <title>{`Rebalance pause ${REBALANCE_MS / 1000}s`}</title>
    </svg>
  );
}
