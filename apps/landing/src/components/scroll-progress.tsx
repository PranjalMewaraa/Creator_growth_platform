'use client';

import { useEffect, useRef, type HTMLAttributes } from 'react';

/**
 * A block that knows how far the page has scrolled through its first screen: it writes --p, from
 * 0 at the top to 1 after `distance` of a screen height, and its CSS moves things by it. Under
 * reduced motion --p stays 0, so nothing moves.
 */
export function ScrollProgress({
  distance = 0.6,
  ...props
}: { distance?: number } & HTMLAttributes<HTMLDivElement>) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    let last = -1;
    const update = () => {
      raf = 0;
      const p =
        Math.round(
          Math.min(1, Math.max(0, window.scrollY / (window.innerHeight * distance))) * 1000,
        ) / 1000;
      if (p !== last) el.style.setProperty('--p', String(p));
      last = p;
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(raf);
    };
  }, [distance]);
  return <div ref={ref} {...props} />;
}
