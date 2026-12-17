import type { ReactNode } from 'react';

/** Small uppercase caption above a control. */
export function FieldLabel({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <span id={id} className="text-xs font-medium tracking-wide text-ink-3 uppercase">
      {children}
    </span>
  );
}
