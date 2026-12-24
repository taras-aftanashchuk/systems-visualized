import { useId, type ComponentProps } from 'react';
import { cn } from './cn';

interface Props extends Omit<ComponentProps<'input'>, 'id'> {
  label: string;
}

/** Text input with a small uppercase label above it. */
export function TextField({ label, className, ...props }: Props) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-xs font-medium tracking-wide text-ink-3 uppercase">
        {label}
      </label>
      <input
        id={id}
        className={cn(
          'h-9 rounded-lg border border-rule-strong bg-card px-3 font-mono text-sm text-ink',
          'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent',
          className,
        )}
        {...props}
      />
    </div>
  );
}
