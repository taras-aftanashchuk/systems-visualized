import { useMemo, useRef, useState } from 'react';
import { describe, simulateTcp, type Segment } from '@/lib/net/tcp';
import { Replay } from '@/lib/sim/replay';
import { FieldLabel } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { SegmentedControl } from '@/components/ui/toggle-group';
import { cn } from '@/components/ui/cn';
import { PlaybackBar, VizCard } from '../PlaybackBar';
import { useParentWidth } from '../useParentWidth';
import { usePlayback, useSimulation } from '../useSimulation';

const LOSS = [
  { value: 'none', label: 'No loss' },
  { value: 'early', label: 'Lose 2nd segment' },
  { value: 'last', label: 'Lose last segment' },
] as const;
type Loss = (typeof LOSS)[number]['value'];

const MSS = 1000;
const GAP_MS = 18;
const END_PAD_MS = 60;

function trace(segments: number, window: number, loss: Loss) {
  const lose = loss === 'none' ? null : loss === 'early' ? Math.min(1, segments - 1) : segments - 1;
  return simulateTcp({ bytes: segments * MSS, mss: MSS, window, lose, gapMs: GAP_MS });
}

interface Props {
  segments?: number;
  window?: number;
  loss?: Loss;
}

/** A TCP connection as a sequence diagram: handshake, data, loss recovery, close. */
export default function TcpSequence({
  segments: initialSegments = 5,
  window: initialWindow = 4,
  loss: initialLoss = 'none',
}: Props) {
  const [segments, setSegments] = useState(initialSegments);
  const [windowSize, setWindowSize] = useState(initialWindow);
  const [loss, setLoss] = useState<Loss>(initialLoss);
  const segs = useMemo(() => trace(segments, windowSize, loss), [segments, windowSize, loss]);
  const duration = Math.max(...segs.map((s) => s.arrivesAt)) + END_PAD_MS;

  const clock = useSimulation(() => new Replay(duration));
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(0.25);
  const card = useRef<HTMLElement>(null);
  usePlayback(clock, card, { playing: playing && !clock.done, speed });

  const update = (next: { segments?: number; window?: number; loss?: Loss }) => {
    const s = next.segments ?? segments;
    const w = next.window ?? windowSize;
    const l = next.loss ?? loss;
    setSegments(s);
    setWindowSize(w);
    setLoss(l);
    const t = trace(s, w, l);
    clock.restart(Math.max(...t.map((x) => x.arrivesAt)) + END_PAD_MS);
    setPlaying(true);
  };

  const visible = segs.filter((s) => s.sentAt <= clock.t);

  return (
    <VizCard ref={card} label="TCP connection">
      <div className="grid gap-x-6 gap-y-4 border-b border-rule px-5 py-4 @xl:grid-cols-3">
        <Slider
          label="Data"
          value={segments}
          min={1}
          max={6}
          format={(v) => `${v} × ${MSS} B`}
          onChange={(v) => update({ segments: v })}
        />
        <Slider
          label="Window"
          value={windowSize}
          min={1}
          max={4}
          format={(v) => `${v} segment${v > 1 ? 's' : ''}`}
          onChange={(v) => update({ window: v })}
        />
        <div className="flex flex-col gap-2">
          <FieldLabel>Packet loss</FieldLabel>
          <SegmentedControl
            size="sm"
            label="Packet loss"
            options={LOSS}
            value={loss}
            onChange={(l) => update({ loss: l })}
          />
        </div>
      </div>

      <div className="px-3 pt-3 pb-1">
        <SequenceDiagram segs={segs} now={clock.t} duration={duration} />
      </div>

      <SegmentTable segs={visible} />

      <PlaybackBar
        playing={playing}
        onPlayingChange={setPlaying}
        speed={speed}
        onSpeedChange={setSpeed}
        onRestart={() => {
          clock.restart();
          setPlaying(true);
        }}
        finished={clock.done}
        restartLabel="Restart"
      >
        <span className="text-ink-3">{Math.round(Math.min(clock.t, duration))} ms</span>
      </PlaybackBar>
    </VizCard>
  );
}

const PX_PER_MS = 0.95;
const TOP = 40;

function SequenceDiagram({ segs, now, duration }: { segs: Segment[]; now: number; duration: number }) {
  const [svgRef, width] = useParentWidth(720);
  const narrow = width < 560;
  const clientX = narrow ? 46 : 90;
  const serverX = width - clientX;
  const y = (t: number) => TOP + t * PX_PER_MS;
  const height = y(duration) + 10;
  const fontSize = narrow ? 10 : 11;

  const lostAt = 0.55;
  const arrows = segs
    .filter((s) => s.sentAt <= now)
    .map((s) => {
      const fromX = s.from === 'client' ? clientX : serverX;
      const toX = s.from === 'client' ? serverX : clientX;
      const progress = Math.min(1, (now - s.sentAt) / (s.arrivesAt - s.sentAt));
      const f = s.lost ? Math.min(progress, lostAt) : progress;
      const tone = s.lost
        ? 'stroke-deny'
        : s.retransmit
          ? 'stroke-token'
          : s.dupAck
            ? 'stroke-deny'
            : s.len > 0
              ? 'stroke-accent'
              : 'stroke-ink-2';
      const label = s.lost
        ? `${describe(s)} lost`
        : describe(s) + (s.retransmit ? ` (${s.retransmit} retransmit)` : '') + (s.dupAck ? ` (dup ${s.dupAck})` : '');
      return {
        s,
        fromX,
        toX,
        y1: y(s.sentAt),
        x2: fromX + (toX - fromX) * f,
        y2: y(s.sentAt) + (y(s.arrivesAt) - y(s.sentAt)) * f,
        arrived: !s.lost && progress >= 1,
        lostShown: s.lost && progress >= lostAt,
        labelAtEnd: s.from === 'client',
        tone,
        fill: s.lost || s.dupAck ? 'fill-deny' : s.retransmit ? 'fill-token' : 'fill-ink-2',
        label,
      };
    });

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      className="block h-auto select-none"
      role="img"
      aria-label="TCP sequence diagram between client and server"
    >
      <defs>
        <marker
          id="tcp-arrow"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M1 1L9 5L1 9z" className="fill-ink-2" />
        </marker>
      </defs>

      {[
        { x: clientX, label: 'Client' },
        { x: serverX, label: 'Server' },
      ].map((side) => (
        <g key={side.label}>
          <text x={side.x} y={18} textAnchor="middle" className="fill-ink text-[13px] font-semibold">
            {side.label}
          </text>
          <line x1={side.x} x2={side.x} y1={TOP - 12} y2={height} strokeWidth={2} className="stroke-rule-strong" />
        </g>
      ))}

      {arrows.map((a) => (
        <line
          key={a.s.id}
          x1={a.fromX}
          y1={a.y1}
          x2={a.x2}
          y2={a.y2}
          strokeWidth={a.s.len > 0 ? 2 : 1.4}
          className={a.tone}
          markerEnd={a.arrived ? 'url(#tcp-arrow)' : undefined}
        />
      ))}

      {/* Labels go on top of every line, on a card-coloured plate so crossing lines don't strike through them. */}
      {arrows.map((a) => {
        const x = a.s.lost ? a.x2 + (a.labelAtEnd ? -12 : 12) : a.labelAtEnd ? a.toX - 10 : a.toX + 10;
        const baseline = (a.s.lost ? a.y2 : y(a.s.arrivesAt)) - 4;
        // Monospace glyphs are 0.6em wide, so the plate can be sized without measuring.
        const plateWidth = a.label.length * fontSize * 0.6 + 6;
        return (
          <g key={a.s.id}>
            {a.lostShown && (
              <text x={a.x2} y={a.y2 + 4} textAnchor="middle" className="fill-deny text-[14px] font-semibold">
                ✕
              </text>
            )}
            {(a.arrived || a.lostShown) && (
              <>
                <rect
                  x={a.labelAtEnd ? x - plateWidth + 3 : x - 3}
                  y={baseline - fontSize}
                  width={plateWidth}
                  height={fontSize + 4}
                  rx={3}
                  className="fill-card"
                  opacity={0.92}
                />
                <text
                  x={x}
                  y={baseline}
                  textAnchor={a.labelAtEnd ? 'end' : 'start'}
                  fontSize={fontSize}
                  className={cn('font-mono', a.fill)}
                >
                  {a.label}
                </text>
              </>
            )}
          </g>
        );
      })}

      {/* Now line */}
      <line
        x1={clientX}
        x2={serverX}
        y1={y(Math.min(now, duration))}
        y2={y(Math.min(now, duration))}
        className="stroke-rule"
        strokeDasharray="2 4"
      />
    </svg>
  );
}

function SegmentTable({ segs }: { segs: Segment[] }) {
  return (
    <div className="overflow-x-auto border-t border-rule px-5 py-3">
      <table className="w-full min-w-[30rem] font-mono text-[11px] whitespace-nowrap">
        <thead className="text-left text-ink-3">
          <tr>
            <th className="py-1 font-normal">ms</th>
            <th className="font-normal">dir</th>
            <th className="font-normal">flags</th>
            <th className="font-normal">seq</th>
            <th className="font-normal">ack</th>
            <th className="font-normal">len</th>
            <th className="font-normal">note</th>
          </tr>
        </thead>
        <tbody>
          {segs.map((s) => (
            <tr
              key={s.id}
              className={cn('border-t border-rule/60', s.lost && 'text-deny', s.retransmit && 'text-token')}
            >
              <td className="py-1 text-ink-3">{s.sentAt}</td>
              <td>{s.from === 'client' ? 'C → S' : 'S → C'}</td>
              <td>{s.flags.join(' ')}</td>
              <td>{s.seq}</td>
              <td>{s.flags.includes('ACK') ? s.ack : ''}</td>
              <td>{s.len || ''}</td>
              <td className="text-ink-3">
                {s.lost
                  ? 'lost'
                  : s.retransmit
                    ? `${s.retransmit} retransmit`
                    : s.dupAck
                      ? `duplicate ACK ${s.dupAck}`
                      : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
