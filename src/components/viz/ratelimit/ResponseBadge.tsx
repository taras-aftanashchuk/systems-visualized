import { motion } from 'motion/react';
import type { Decision } from '@/lib/ratelimit';
import { cn } from '@/components/ui/cn';

/** The HTTP response the last request would have received. */
export function ResponseBadge({ id, decision }: { id?: number; decision?: Decision }) {
  return (
    <div className="flex min-h-11 items-center gap-3" aria-live="polite">
      <span className="text-xs font-medium tracking-wide text-ink-3 uppercase">Last response</span>
      {decision && (
        <motion.div
          key={id}
          initial={{ y: -4, scale: 0.97 }}
          animate={{ y: 0, scale: 1 }}
          transition={{ duration: 0.16 }}
          className={cn(
            'rounded-lg px-3 py-1.5 font-mono text-xs leading-tight',
            decision.allowed ? 'bg-ok-soft text-ok' : 'bg-deny-soft text-deny',
          )}
        >
          <div className="font-medium">{decision.allowed ? '200 OK' : '429 Too Many Requests'}</div>
          <div className="opacity-80">
            {decision.allowed
              ? `RateLimit-Remaining: ${decision.remaining}`
              : `Retry-After: ${(decision.retryAfterMs / 1000).toFixed(1)}s`}
          </div>
        </motion.div>
      )}
      {!decision && <span className="font-mono text-xs text-ink-3">none yet</span>}
    </div>
  );
}
