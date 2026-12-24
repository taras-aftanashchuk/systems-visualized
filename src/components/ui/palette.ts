/**
 * Categorical colour classes, written out in full so Tailwind can see them.
 * Index with `i % CAT_FILL.length`.
 */
export const CAT_FILL = ['fill-cat-1', 'fill-cat-2', 'fill-cat-3', 'fill-cat-4', 'fill-cat-5', 'fill-cat-6'] as const;
export const CAT_STROKE = [
  'stroke-cat-1',
  'stroke-cat-2',
  'stroke-cat-3',
  'stroke-cat-4',
  'stroke-cat-5',
  'stroke-cat-6',
] as const;
export const CAT_BG = ['bg-cat-1', 'bg-cat-2', 'bg-cat-3', 'bg-cat-4', 'bg-cat-5', 'bg-cat-6'] as const;
export const CAT_TEXT = ['text-cat-1', 'text-cat-2', 'text-cat-3', 'text-cat-4', 'text-cat-5', 'text-cat-6'] as const;

export const cat = <T extends readonly string[]>(list: T, i: number): T[number] => list[i % list.length];
