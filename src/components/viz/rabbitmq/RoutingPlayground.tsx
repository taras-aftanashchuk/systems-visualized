import { useRef, useState, type FormEvent } from 'react';
import { Send } from 'lucide-react';
import type { ExchangeType } from '@/lib/rabbitmq/routing';
import { HOP_MS, PRESETS, RabbitRoutingSim } from '@/lib/sim/rabbitRoutingSim';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/input';
import { CAT_FILL, CAT_STROKE, cat } from '@/components/ui/palette';
import { SegmentedControl } from '@/components/ui/toggle-group';
import { cn } from '@/components/ui/cn';
import { PlaybackBar, VizCard } from '../PlaybackBar';
import { useParentWidth } from '../useParentWidth';
import { usePlayback, useSimulation } from '../useSimulation';

const TYPES = [
  { value: 'direct', label: 'Direct' },
  { value: 'fanout', label: 'Fanout' },
  { value: 'topic', label: 'Topic' },
] as const satisfies readonly { value: ExchangeType; label: string }[];

const SUMMARY: Record<ExchangeType, string> = {
  direct: 'Delivers to every queue whose binding key equals the routing key exactly.',
  fanout: 'Delivers a copy to every bound queue. The routing key is ignored.',
  topic: 'Matches dotted routing keys against patterns: * is exactly one word, # is zero or more words.',
};

interface Props {
  type?: ExchangeType;
  /** Hide the exchange-type picker (when the playground sits in that type's own section). */
  lockType?: boolean;
}

/** Publish a message with a routing key and watch which queues receive it. */
export default function RoutingPlayground({ type = 'direct', lockType = false }: Props) {
  const sim = useSimulation(() => new RabbitRoutingSim(type));
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [routingKey, setRoutingKey] = useState(PRESETS[type].sampleKeys[0]);
  const card = useRef<HTMLElement>(null);
  usePlayback(sim, card, { playing, speed });

  const publish = (key: string) => {
    setRoutingKey(key);
    sim.publish(key);
    setPlaying(true);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    publish(routingKey.trim());
  };
  const changeType = (t: ExchangeType) => {
    sim.setType(t);
    setRoutingKey(PRESETS[t].sampleKeys[0]);
  };

  return (
    <VizCard ref={card} label={`${capitalize(sim.type)} exchange playground`}>
      <div className="flex flex-col gap-3 border-b border-rule px-5 py-4">
        {lockType ? (
          <p className="font-serif text-lg font-semibold">{capitalize(sim.type)} exchange</p>
        ) : (
          <SegmentedControl
            label="Exchange type"
            options={TYPES}
            value={sim.type}
            onChange={changeType}
            className="self-start"
          />
        )}
        <p className="text-sm leading-relaxed text-ink-2">{SUMMARY[sim.type]}</p>
      </div>

      <div className="px-3 pt-4 pb-2">
        <RoutingDiagram sim={sim} />
      </div>

      <div className="flex flex-col gap-4 border-t border-rule px-5 py-4">
        <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <TextField
              label="Routing key"
              value={routingKey}
              onChange={(e) => setRoutingKey(e.target.value)}
              spellCheck={false}
              autoComplete="off"
            />
          </div>
          <Button type="submit" variant="solid">
            <Send aria-hidden /> Publish
          </Button>
        </form>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS[sim.type].sampleKeys.map((k) => (
            <Button key={k} size="sm" variant="ghost" className="font-mono text-xs" onClick={() => publish(k)}>
              {k}
            </Button>
          ))}
        </div>
        <div className="grid gap-3 @lg:grid-cols-2">
          {sim.queueNames.map((q) => (
            <BindingField key={`${sim.type}-${q}`} sim={sim} queue={q} />
          ))}
        </div>
      </div>

      <PlaybackBar
        playing={playing}
        onPlayingChange={setPlaying}
        speed={speed}
        onSpeedChange={setSpeed}
        onRestart={() => sim.setType(sim.type)}
      >
        <span className="text-ok">delivered {sim.delivered}</span>
        <span className="text-deny">dropped {sim.dropped}</span>
      </PlaybackBar>
    </VizCard>
  );
}

/** Edit a queue's binding keys as a comma-separated list. */
function BindingField({ sim, queue }: { sim: RabbitRoutingSim; queue: string }) {
  const [text, setText] = useState(() => sim.bindingKeysOf(queue).join(', '));
  if (sim.type === 'fanout') {
    return <p className="font-mono text-xs text-ink-3">{queue}: bound, no key needed</p>;
  }
  return (
    <TextField
      label={`Bindings: ${queue}`}
      value={text}
      spellCheck={false}
      autoComplete="off"
      onChange={(e) => {
        setText(e.target.value);
        sim.setBindingKeys(
          queue,
          e.target.value
            .split(',')
            .map((k) => k.trim())
            .filter(Boolean),
        );
      }}
    />
  );
}

const QUEUE_H = 54;
const QUEUE_GAP = 14;
const LABEL_PX = 11;

/** Shorten `text` to at most `max` characters, ending in "…" when cut. */
function fitText(text: string, max: number) {
  return text.length <= max ? text : `${text.slice(0, Math.max(1, max - 1))}…`;
}

function RoutingDiagram({ sim }: { sim: RabbitRoutingSim }) {
  const [svgRef, width] = useParentWidth(720);
  const narrow = width < 560;

  const n = sim.queueNames.length;
  const height = Math.max(n * QUEUE_H + (n - 1) * QUEUE_GAP, 120) + 16;
  const midY = height / 2;
  const producer = { x: 0, w: narrow ? 64 : 92 };
  const exchange = { x: narrow ? 84 : 150, w: narrow ? 78 : 120 };
  const queueX = width - (narrow ? 124 : 220);
  const queueW = width - queueX;
  const queuesTop = (height - (n * QUEUE_H + (n - 1) * QUEUE_GAP)) / 2;
  const queueY = (i: number) => queuesTop + i * (QUEUE_H + QUEUE_GAP);

  const exOut = exchange.x + exchange.w;
  // Monospace glyphs are 0.6em wide: this many characters fit between the exchange and the queues.
  const labelChars = Math.floor((queueX - 10 - (exOut + 12)) / (LABEL_PX * 0.6));
  const bindingPath = (i: number) => {
    const y = queueY(i) + QUEUE_H / 2;
    return { d: `M ${exOut} ${midY} C ${exOut + 50} ${midY}, ${queueX - 50} ${y}, ${queueX} ${y}`, y };
  };
  const lerp = (a: number, b: number, f: number) => a + (b - a) * f;

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      className="block h-auto select-none"
      role="img"
      aria-label={`${sim.type} exchange routing to ${n} queues`}
    >
      {/* Producer → exchange */}
      <line x1={producer.w} x2={exchange.x} y1={midY} y2={midY} className="stroke-rule-strong" />
      <rect x={0} y={midY - 24} width={producer.w} height={48} rx={8} className="fill-card stroke-rule-strong" />
      <text x={producer.w / 2} y={midY + 4} textAnchor="middle" className="fill-ink text-[13px] font-semibold">
        Producer
      </text>

      {/* Bindings */}
      {sim.queueNames.map((q, i) => {
        const { d } = bindingPath(i);
        return (
          <g key={q}>
            <path d={d} fill="none" strokeWidth={1.5} className={cat(CAT_STROKE, i)} opacity={0.55} />
          </g>
        );
      })}

      {/* Exchange */}
      <rect
        x={exchange.x}
        y={midY - 28}
        width={exchange.w}
        height={56}
        rx={10}
        className="fill-accent-soft stroke-accent"
      />
      <text
        x={exchange.x + exchange.w / 2}
        y={midY - 4}
        textAnchor="middle"
        className="fill-accent text-[13px] font-semibold"
      >
        Exchange
      </text>
      <text
        x={exchange.x + exchange.w / 2}
        y={midY + 13}
        textAnchor="middle"
        className="fill-accent font-mono text-[11px]"
      >
        {sim.type}
      </text>

      {/* Binding keys, drawn after the exchange so a long one never hides under it. */}
      {sim.type !== 'fanout' &&
        !narrow &&
        sim.queueNames.map((q, i) => {
          const { y } = bindingPath(i);
          const label = fitText(sim.bindingKeysOf(q).join(' | ') || '(no bindings)', labelChars);
          const plateW = label.length * LABEL_PX * 0.6 + 8;
          return (
            <g key={q}>
              <rect
                x={queueX - 6 - plateW}
                y={y - 8 - LABEL_PX}
                width={plateW}
                height={LABEL_PX + 5}
                rx={3}
                className="fill-card"
                opacity={0.9}
              />
              <text x={queueX - 10} y={y - 8} textAnchor="end" fontSize={LABEL_PX} className="fill-ink-2 font-mono">
                <title>{sim.bindingKeysOf(q).join(' | ')}</title>
                {label}
              </text>
            </g>
          );
        })}

      {/* Queues */}
      {sim.queueNames.map((q, i) => {
        const messages = sim.queues.get(q) ?? [];
        const y = queueY(i);
        const slots = 3;
        const slotW = (queueW - 20) / slots;
        const maxChars = Math.max(3, Math.floor((slotW - 12) / 6));
        const shown = messages.slice(-slots);
        return (
          <g key={q}>
            <rect
              x={queueX}
              y={y}
              width={queueW}
              height={QUEUE_H}
              rx={8}
              className={cn('fill-card', cat(CAT_STROKE, i))}
            />
            <text x={queueX + 10} y={y + 17} className="fill-ink text-[12px] font-semibold">
              {q}
            </text>
            <text x={queueX + queueW - 10} y={y + 17} textAnchor="end" className="fill-ink-3 font-mono text-[11px]">
              {messages.length}
            </text>
            {shown.map((m, j) => (
              <g key={m.id}>
                <rect
                  x={queueX + 10 + j * slotW}
                  y={y + 25}
                  width={slotW - 4}
                  height={20}
                  rx={4}
                  className={cat(CAT_FILL, i)}
                  opacity={0.18}
                />
                {!narrow && (
                  <text x={queueX + 14 + j * slotW} y={y + 39} className="fill-ink font-mono text-[10px]">
                    {m.routingKey.length > maxChars ? `${m.routingKey.slice(0, maxChars - 1)}…` : m.routingKey}
                  </text>
                )}
              </g>
            ))}
          </g>
        );
      })}

      {/* Messages in flight */}
      {sim.inFlight.map((m) => {
        const age = sim.t - m.publishedAt;
        if (age < HOP_MS) {
          const f = age / HOP_MS;
          return <circle key={m.id} cx={lerp(producer.w, exchange.x, f)} cy={midY} r={6} className="fill-ink" />;
        }
        const f = (age - HOP_MS) / HOP_MS;
        if (m.queues.length === 0) {
          return (
            <text
              key={m.id}
              x={exchange.x + exchange.w / 2}
              y={midY + 46}
              textAnchor="middle"
              opacity={1 - f}
              className="fill-deny font-mono text-[11px]"
            >
              {narrow ? '✕ dropped' : '✕ no match: dropped'}
            </text>
          );
        }
        return m.queues.map((q) => {
          const i = sim.queueNames.indexOf(q);
          const { y } = bindingPath(i);
          // Cubic Bézier position at f (same control points as the binding path).
          const bx = bezier(exOut, exOut + 50, queueX - 50, queueX, f);
          const by = bezier(midY, midY, y, y, f);
          return <circle key={`${m.id}-${q}`} cx={bx} cy={by} r={6} className={cat(CAT_FILL, i)} />;
        });
      })}
    </svg>
  );
}

function bezier(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
