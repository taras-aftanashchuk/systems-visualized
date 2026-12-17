import type { ComponentProps } from 'react';
import { cn } from './cn';

const variants = {
  solid: 'bg-ink text-paper hover:bg-ink/85',
  outline: 'border border-rule-strong bg-card text-ink hover:border-ink-3',
  ghost: 'text-ink-2 hover:bg-rule/60 hover:text-ink',
} as const;

const sizes = {
  md: 'h-9 px-3.5 text-sm',
  sm: 'h-8 px-2.5 text-sm',
} as const;

export interface ButtonProps extends ComponentProps<'button'> {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
}

export function Button({ variant = 'outline', size = 'md', className, type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex touch-manipulation items-center justify-center gap-2 rounded-lg font-medium whitespace-nowrap',
        'transition-[background-color,border-color,transform] duration-150 active:scale-[0.97]',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        'disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  );
}
