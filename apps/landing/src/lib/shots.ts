import type { ShotKey } from '@/app/[lang]/messages';

/** The page's generated pictures: their size on disk, and whether they were drawn from scene 1. */
export const SHOTS: Record<ShotKey, { w: number; h: number; matched?: boolean }> = {
  'hero-reel': { w: 720, h: 1290 },
  'story-1': { w: 640, h: 794 },
  'story-2': { w: 640, h: 794, matched: true },
  'story-3': { w: 640, h: 794, matched: true },
  'story-4': { w: 640, h: 794, matched: true },
  'thumb-myth': { w: 560, h: 560 },
  'thumb-new': { w: 560, h: 560 },
  'thumb-tips': { w: 560, h: 560 },
  creator: { w: 900, h: 1117 },
};

export const SHOT_MODEL = 'Gemini 3 Pro Image';

/** Asks the lightbox to open a picture, growing it out of the element that was clicked. */
export function openShot(key: ShotKey, from: HTMLElement) {
  window.dispatchEvent(new CustomEvent('lumex:shot', { detail: { key, from } }));
}
