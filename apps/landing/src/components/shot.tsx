'use client';

import type { ReactNode } from 'react';
import type { ShotKey } from '@/app/[lang]/messages';
import { openShot } from '@/lib/shots';

/** A picture on the page that opens large in the lightbox when clicked. */
export function Shot({
  id,
  label,
  className,
  children,
}: {
  id: ShotKey;
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-haspopup="dialog"
      className={`block cursor-zoom-in text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${className ?? ''}`}
      onClick={(e) => openShot(id, e.currentTarget)}
    >
      {children}
    </button>
  );
}
