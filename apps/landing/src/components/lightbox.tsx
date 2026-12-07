'use client';

import Image from 'next/image';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import type { Copy, ShotKey } from '@/app/[lang]/messages';
import { SHOT_MODEL, SHOTS } from '@/lib/shots';

type Detail = { key: ShotKey; from: HTMLElement };

/** Where the plate has to sit to cover `from`, as a transform from its resting place. */
function flipTo(plate: HTMLElement, from: HTMLElement) {
  const r = from.getBoundingClientRect();
  const p = plate.getBoundingClientRect();
  if (!r.width || !p.width) return 'scale(0.9)';
  const dx = r.left + r.width / 2 - (p.left + p.width / 2);
  const dy = r.top + r.height / 2 - (p.top + p.height / 2);
  const s = Math.max(0.04, r.width / p.width);
  return `translate(${dx}px, ${dy}px) scale(${s})`;
}

/**
 * One large view for every generated picture on the page. It grows out of the picture that was
 * clicked and shrinks back into it, and says which model made it and what it was told — the same
 * glass box the product gives every result. Without a scrim, so the page stays visible around it.
 */
export function Lightbox({ t }: { t: Copy['shots'] }) {
  const [shown, setShown] = useState<ShotKey | null>(null);
  const [open, setOpen] = useState(false);
  const from = useRef<HTMLElement | null>(null);
  const plate = useRef<HTMLDivElement>(null);
  const closeBtn = useRef<HTMLButtonElement>(null);
  const timer = useRef<number>(0);

  useEffect(() => {
    const onShot = (e: Event) => {
      const { key, from: el } = (e as CustomEvent<Detail>).detail;
      window.clearTimeout(timer.current);
      from.current = el;
      setShown(key);
      setOpen(true);
    };
    window.addEventListener('lumex:shot', onShot);
    return () => window.removeEventListener('lumex:shot', onShot);
  }, []);

  // Grow out of the clicked picture: jump to its rectangle with no transition, then let go.
  useLayoutEffect(() => {
    const el = plate.current;
    if (!open || !el) return;
    const root = document.documentElement;
    root.dataset.lit = '';
    root.style.overflow = 'hidden';
    if (from.current) {
      el.style.transition = 'none';
      el.style.transform = flipTo(el, from.current);
      el.style.opacity = '0';
      void el.offsetWidth;
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
    }
    closeBtn.current?.focus({ preventScroll: true });
  }, [open, shown]);

  const close = useCallback(() => {
    const el = plate.current;
    const source = from.current;
    const root = document.documentElement;
    delete root.dataset.lit;
    root.style.overflow = '';
    if (el && source?.isConnected) {
      el.style.transform = flipTo(el, source);
      el.style.opacity = '0';
    }
    setOpen(false);
    source?.focus({ preventScroll: true });
    timer.current = window.setTimeout(() => {
      if (!el) return;
      el.style.transition = 'none';
      el.style.transform = '';
      el.style.opacity = '';
      void el.offsetWidth;
      el.style.transition = '';
    }, 640);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  const shot = shown ? SHOTS[shown] : null;
  const copy = shown ? t.items[shown] : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="lit-title"
      aria-hidden={!open}
      inert={!open}
      className="lit fixed inset-0 z-[60]"
      data-open={open ? '' : undefined}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        className="absolute inset-0 cursor-zoom-out"
        onClick={close}
      />
      {shot && copy && shown && (
        <div
          ref={plate}
          className="lit-plate relative"
          style={{ '--ar': shot.w / shot.h } as CSSProperties}
        >
          <div
            className="img-ring relative overflow-hidden rounded-2xl bg-raised shadow-[0_30px_90px_rgba(0,0,0,0.75)]"
            style={{ aspectRatio: `${shot.w} / ${shot.h}` }}
          >
            <Image
              src={`/img/${shown}.webp`}
              alt={copy.title}
              fill
              sizes="(min-width: 900px) 860px, 92vw"
              className="object-cover"
            />
            <button
              ref={closeBtn}
              type="button"
              onClick={close}
              className="absolute top-3 right-3 inline-flex min-h-11 items-center rounded-lg border border-white/70 bg-black/35 px-3.5 text-sm text-ink backdrop-blur transition-colors hover:border-white hover:bg-black/55 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {t.close}
            </button>
          </div>
          <div className="lit-meta mt-4 grid gap-x-10 gap-y-3">
            <div>
              <h2 id="lit-title" className="font-display text-2xl font-semibold text-ink">
                {copy.title}
              </h2>
              <p className="mt-1.5 font-mono text-xs text-muted">
                {t.model} · {SHOT_MODEL}
              </p>
            </div>
            <div>
              <p className="text-xs text-faint">{t.told}</p>
              <p className="mt-1 text-sm leading-relaxed text-ink/90">{copy.told}</p>
              {shot.matched && <p className="mt-2 text-xs text-accent">{t.matched}</p>}
            </div>
          </div>
          <p className="mt-4 hidden text-xs leading-relaxed text-faint sm:block">{t.brief}</p>
        </div>
      )}
    </div>
  );
}
