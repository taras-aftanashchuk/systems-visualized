import type { LbCluster } from '@/lib/sim/loadBalancerSim';
import { cn } from '@/components/ui/cn';
import { useParentWidth } from '../useParentWidth';

const ROW_H = 44;
const ROW_GAP = 10;
const SLOT = 24;
/** How long the line to a server stays lit after it gets a request. */
const FLASH_MS = 220;

/**
 * A load balancer on the left and its servers on the right. Each server shows
 * its workers (filled while busy, with progress) and the requests waiting for
 * a free worker.
 */
export function ServerRows({ cluster, now, compact = false }: { cluster: LbCluster; now: number; compact?: boolean }) {
  const [svgRef, width] = useParentWidth(720);
  const narrow = compact || width < 520;
  const n = cluster.servers.length;
  const height = n * ROW_H + (n - 1) * ROW_GAP + 8;
  const midY = height / 2;
  const lb = { w: narrow ? 58 : 104, h: 64 };
  const serverX = narrow ? lb.w + 26 : lb.w + 70;
  const rowY = (i: number) => 4 + i * (ROW_H + ROW_GAP);
  const slotsX = serverX + (narrow ? 30 : 40);
  const queueX = slotsX + cluster.servers[0].workers * (SLOT + 4) + 8;
  const doneW = narrow ? 0 : 66;
  const maxDots = Math.max(1, Math.floor((width - queueX - doneW - 30) / 10));

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      className="block h-auto select-none"
      role="img"
      aria-label={`Load balancer and ${n} servers`}
    >
      {cluster.servers.map((s, i) => {
        const y = rowY(i) + ROW_H / 2;
        const lit = now - s.lastPickedAt < FLASH_MS;
        return (
          <path
            key={s.name}
            d={`M ${lb.w} ${midY} C ${lb.w + 30} ${midY}, ${serverX - 30} ${y}, ${serverX} ${y}`}
            fill="none"
            strokeWidth={lit ? 2.2 : 1.2}
            className={lit ? 'stroke-accent' : 'stroke-rule-strong'}
          />
        );
      })}

      <rect x={0} y={midY - lb.h / 2} width={lb.w} height={lb.h} rx={10} className="fill-accent-soft stroke-accent" />
      <text
        x={lb.w / 2}
        y={midY + (narrow ? 4 : -3)}
        textAnchor="middle"
        className="fill-accent text-[12px] font-semibold"
      >
        {narrow ? 'LB' : 'Load balancer'}
      </text>
      {!narrow && (
        <text x={lb.w / 2} y={midY + 13} textAnchor="middle" className="fill-accent font-mono text-[10px]">
          {cluster.balancer.id}
        </text>
      )}

      {cluster.servers.map((s, i) => {
        const y = rowY(i);
        const factor = cluster.slowFactorOf(i);
        const slow = factor > 1;
        const shown = Math.min(s.waiting.length, maxDots);
        const overflow = s.waiting.length - shown;
        return (
          <g key={s.name}>
            <rect
              x={serverX}
              y={y}
              width={width - serverX - 1}
              height={ROW_H}
              rx={8}
              className={cn('fill-card', slow ? 'stroke-token' : 'stroke-rule-strong')}
            />
            <text x={serverX + 10} y={y + (slow ? 21 : 27)} className="fill-ink text-[14px] font-semibold">
              {s.name}
            </text>
            {slow && (
              <text x={serverX + 10} y={y + 35} className="fill-token font-mono text-[9px]">
                {factor}×
              </text>
            )}

            {Array.from({ length: s.workers }, (_, k) => {
              const job = s.running[k];
              const progress = job ? Math.min(1, (now - job.startedAt) / Math.max(1, job.finishAt - job.startedAt)) : 0;
              const x = slotsX + k * (SLOT + 4);
              const sy = y + (ROW_H - SLOT) / 2;
              return (
                <g key={k}>
                  <rect x={x} y={sy} width={SLOT} height={SLOT} rx={4} className="fill-paper stroke-rule" />
                  {job && (
                    <rect
                      x={x}
                      y={sy + SLOT * (1 - progress)}
                      width={SLOT}
                      height={SLOT * progress}
                      rx={4}
                      className={slow ? 'fill-token' : 'fill-accent'}
                      opacity={0.85}
                    />
                  )}
                </g>
              );
            })}

            {Array.from({ length: shown }, (_, k) => (
              <circle
                key={k}
                cx={queueX + 4 + k * 10}
                cy={y + ROW_H / 2}
                r={3.6}
                className={s.waiting.length > 8 ? 'fill-deny' : 'fill-ink-3'}
              />
            ))}
            {overflow > 0 && (
              <text x={queueX + shown * 10 + 4} y={y + ROW_H / 2 + 4} className="fill-deny font-mono text-[11px]">
                +{overflow}
              </text>
            )}

            {!narrow && (
              <text x={width - 10} y={y + ROW_H / 2 + 4} textAnchor="end" className="fill-ink-3 font-mono text-[11px]">
                {s.done} done
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** p50 / p99 / in-flight numbers for one cluster. */
export function LatencyStats({ cluster }: { cluster: LbCluster }) {
  const p99 = cluster.p99();
  const slowest = cluster.servers[cluster.servers.length - 1];
  return (
    <>
      <span aria-label={`median latency ${cluster.p50()} milliseconds`}>
        p50 <span className="text-ink">{formatMs(cluster.p50())}</span>
      </span>
      <span aria-label={`p99 latency ${p99} milliseconds`}>
        p99 <span className={cn('text-ink', p99 > 3000 && 'text-deny')}>{formatMs(p99)}</span>
      </span>
      <span aria-label={`${slowest.waiting.length} waiting on server ${slowest.name}`}>
        {slowest.name} waiting{' '}
        <span className={cn('text-ink', slowest.waiting.length > 8 && 'text-deny')}>{slowest.waiting.length}</span>
      </span>
    </>
  );
}

export function formatMs(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}
