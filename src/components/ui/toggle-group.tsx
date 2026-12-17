import type { ReactNode } from 'react';
import { ToggleGroup as Primitive } from 'radix-ui';
import { cn } from './cn';

export interface ToggleOption<T extends string> {
  value: T;
  label: ReactNode;
}

interface Props<T extends string> {
  /** Accessible name of the group. */
  label: string;
  options: readonly ToggleOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Segmented control: exactly one option is always selected.
 * Radix provides roving focus and arrow-key navigation.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onChange,
  size = 'md',
  className,
}: Props<T>) {
  return (
    <Primitive.Root
      type="single"
      aria-label={label}
      value={value}
      // Radix emits "" when the active item is clicked again; keep the current value.
      onValueChange={(next) => next && onChange(next as T)}
      className={cn('inline-flex flex-wrap rounded-lg border border-rule bg-paper p-0.5', className)}
    >
      {options.map((option) => (
        <Primitive.Item
          key={option.value}
          value={option.value}
          className={cn(
            'touch-manipulation rounded-md font-medium whitespace-nowrap text-ink-3 transition-colors duration-150 hover:text-ink',
            'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent',
            'data-[state=on]:bg-card data-[state=on]:text-ink data-[state=on]:shadow-[0_1px_2px_rgb(0_0_0/0.08),0_0_0_1px_var(--rule)]',
            size === 'md' ? 'h-8 px-3 text-sm' : 'h-7 px-2.5 text-xs',
          )}
        >
          {option.label}
        </Primitive.Item>
      ))}
    </Primitive.Root>
  );
}
