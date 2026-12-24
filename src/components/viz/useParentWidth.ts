import { useEffect, useRef, useState } from 'react';

/**
 * Width of an SVG's parent element in CSS px. Drawing with a viewBox of the
 * same width keeps the SVG at 1:1 scale, so text stays readable on phones.
 */
export function useParentWidth(fallback: number) {
  const ref = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const parent = ref.current?.parentElement;
    if (!parent) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(300, Math.round(entry.contentRect.width))));
    observer.observe(parent);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}
