import { useId } from 'react';
import { Slider as Primitive } from 'radix-ui';
import { cn } from './cn';

interface Props {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  format?: (value: number) => string;
  disabled?: boolean;
}

export function Slider({ label, value, min, max, step = 1, onChange, format = String, disabled }: Props) {
  const id = useId();
  return (
    <div className={cn('flex flex-col gap-2', disabled && 'opacity-40')}>
      <div className="flex items-baseline justify-between text-xs">
        <span id={id} className="font-medium tracking-wide text-ink-3 uppercase">
          {label}
        </span>
        <output aria-hidden className="font-mono text-ink">
          {format(value)}
        </output>
      </div>
      <Primitive.Root
        value={[value]}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onValueChange={([next]) => onChange(next)}
        className="relative flex h-4 w-full touch-none items-center select-none"
      >
        <Primitive.Track className="relative h-1 grow overflow-hidden rounded-full bg-rule-strong">
          <Primitive.Range className="absolute h-full bg-ink" />
        </Primitive.Track>
        <Primitive.Thumb
          aria-labelledby={id}
          aria-valuetext={format(value)}
          className="block size-4 rounded-full border-2 border-ink bg-card transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />
      </Primitive.Root>
    </div>
  );
}
