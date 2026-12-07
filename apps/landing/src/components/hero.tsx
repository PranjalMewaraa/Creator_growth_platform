import Image from 'next/image';
import type { CSSProperties } from 'react';
import type { Copy } from '@/app/[lang]/messages';
import { signUpUrl } from '@/lib/links';
import { Icon } from './icons';
import { ScrollProgress } from './scroll-progress';
import { Shot } from './shot';

const delay = (ms: number) => ({ '--delay': `${ms}ms` }) as CSSProperties;

/**
 * Splits a headline into the pieces that rise in one after another: words where the language
 * spaces them, and Chinese by word, with punctuation kept on the word before it.
 */
function pieces(text: string): string[] {
  if (/\s/.test(text.trim())) return text.trim().split(/\s+/);
  const out: string[] = [];
  for (const seg of new Intl.Segmenter('zh', { granularity: 'word' }).segment(text)) {
    if (!seg.isWordLike && out.length) out[out.length - 1] += seg.segment;
    else out.push(seg.segment);
  }
  return out;
}

function Words({ text, from, className }: { text: string; from: number; className?: string }) {
  const spaced = /\s/.test(text.trim());
  return (
    <span className={className}>
      {pieces(text).map((w, i) => (
        <span key={i}>
          <span className="word" style={{ '--i': from + i } as CSSProperties}>
            {w}
          </span>
          {spaced ? ' ' : ''}
        </span>
      ))}
    </span>
  );
}

/**
 * The first screen: the promise on top, and under it one idea travelling through the product —
 * typed in, scripted and scored, given a thumbnail, filmed as a captioned reel, scheduled.
 * Everything is drawn in CSS so the page carries no video weight.
 */
export function Hero({ t, shot }: { t: Copy['hero']; shot: Copy['shots'] }) {
  return (
    <section className="relative isolate overflow-hidden pt-32 sm:pt-40">
      {/* One soft lime light behind the reel; the rest of the canvas stays quiet. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[38%] left-1/2 -z-10 size-[44rem] -translate-x-1/2 animate-breathe rounded-full bg-[radial-gradient(closest-side,rgba(184,245,0,0.16),transparent)]"
      />
      {/* Darker edges, so the light in the middle reads as the only light. */}
      <div
        aria-hidden="true"
        className="hero-vignette pointer-events-none absolute inset-0 -z-10"
      />
      <div className="mx-auto max-w-4xl px-6 text-center">
        <p className="lift text-sm text-muted" style={delay(0)}>
          {t.eyebrow}
        </p>
        <h1 className="mt-5 font-display text-hero font-semibold text-balance text-ink">
          <Words text={t.title} from={0} />{' '}
          <Words text={t.titleAccent} from={pieces(t.title).length} className="text-accent" />
        </h1>
        <p
          className="lift mx-auto mt-6 max-w-2xl text-lead text-pretty text-muted"
          style={delay(160)}
        >
          {t.body}
        </p>
        <div
          className="lift mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row"
          style={delay(240)}
        >
          <a
            href={signUpUrl}
            className="group inline-flex h-12 items-center gap-2 rounded-full bg-accent px-6 text-base font-medium text-accent-ink shadow-[0_8px_30px_-8px_rgba(184,245,0,0.5)] transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {t.cta}
            <Icon name="arrowRight" className="transition-transform group-hover:translate-x-0.5" />
          </a>
          <a
            href="#how"
            className="inline-flex h-12 items-center gap-2 rounded-full border border-white/10 px-6 text-base text-ink transition-colors hover:border-white/25 hover:bg-white/[0.03]"
          >
            <Icon name="play" width={16} height={16} />
            {t.secondary}
          </a>
        </div>
        <p className="lift mt-5 text-sm text-faint" style={delay(320)}>
          {t.note}
        </p>
      </div>

      <HeroStage t={t} shot={shot} />
    </section>
  );
}

function HeroStage({ t, shot }: { t: Copy['hero']; shot: Copy['shots'] }) {
  return (
    <ScrollProgress className="hero-stage relative mx-auto mt-16 h-[34rem] max-w-6xl px-6 sm:mt-20 sm:h-[38rem]">
      {/* The reel; scrolling pushes it slightly towards the reader while the cards drift apart. */}
      <div
        className="lift absolute top-0 left-1/2 w-[15.5rem] -translate-x-1/2 sm:w-[17.5rem]"
        style={delay(400)}
      >
        <Shot
          id="hero-reel"
          label={`${shot.open}: ${shot.items['hero-reel'].title}`}
          className="dolly w-full rounded-[2.25rem]"
        >
          <Reel t={t} />
        </Shot>
      </div>

      {/* Idea, top left */}
      <div
        aria-hidden="true"
        className="lift spread-l absolute top-6 left-[2%] hidden w-[21rem] md:block lg:left-[5%]"
        style={delay(560)}
      >
        <div
          className="animate-float rounded-2xl border border-white/[0.08] bg-surface/90 p-4 shadow-2xl shadow-black/40 backdrop-blur"
          style={{ '--tilt': '-2deg' } as CSSProperties}
        >
          <p className="text-xs text-faint">{t.ideaLabel}</p>
          <p className="mt-2 text-[0.8125rem] text-ink">
            <span className="typing">{t.idea}</span>
            <span className="ml-0.5 inline-block h-4 w-px translate-y-0.5 animate-caret bg-accent" />
          </p>
          <div className="mt-4 h-1 overflow-hidden rounded-full bg-white/[0.06]">
            <div className="progress-run h-full w-full rounded-full bg-accent" />
          </div>
        </div>
      </div>

      {/* Script score, bottom left */}
      <div
        aria-hidden="true"
        className="lift spread-l2 absolute top-64 left-[4%] hidden w-64 md:block lg:left-[12%]"
        style={delay(700)}
      >
        <div
          className="animate-float-slow rounded-2xl border border-white/[0.08] bg-surface/90 p-4 shadow-2xl shadow-black/40 backdrop-blur"
          style={{ '--tilt': '1.5deg' } as CSSProperties}
        >
          <div className="flex items-center gap-2 text-sm text-ink">
            <Icon name="pen" width={16} height={16} className="text-muted" />
            {t.scriptCard}
          </div>
          <div className="mt-3 space-y-1.5">
            {[92, 78, 88].map((w, i) => (
              <div key={i} className="h-1.5 rounded-full bg-white/[0.08]">
                <div className="h-full rounded-full bg-white/30" style={{ width: `${w}%` }} />
              </div>
            ))}
          </div>
          <p className="mt-3 font-mono text-xs text-accent tabular-nums">{t.scriptScore}</p>
        </div>
      </div>

      {/* Thumbnail, top right */}
      <div
        aria-hidden="true"
        className="lift spread-r absolute top-2 right-[3%] hidden w-56 md:block lg:right-[9%]"
        style={delay(640)}
      >
        <div
          className="animate-float-slow rounded-2xl border border-white/[0.08] bg-surface/90 p-3 shadow-2xl shadow-black/40 backdrop-blur"
          style={{ '--tilt': '2.5deg' } as CSSProperties}
        >
          <div className="img-ring relative aspect-video overflow-hidden rounded-xl bg-raised">
            <Image
              src="/img/thumb-myth.webp"
              alt=""
              fill
              sizes="448px"
              className="object-cover"
              style={{ transform: 'scale(1.8)', transformOrigin: '28% 80%' }}
            />
            <div className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/20 to-transparent" />
            <p className="absolute top-3 left-3 max-w-[60%] font-display text-xl leading-tight font-bold text-white">
              {t.thumbText}
            </p>
          </div>
          <p className="mt-2.5 flex items-center gap-2 px-1 text-xs text-muted">
            <Icon name="image" width={14} height={14} />
            {t.thumbCard}
          </p>
        </div>
      </div>

      {/* Scheduled, bottom right */}
      <div
        aria-hidden="true"
        className="lift spread-r2 absolute top-60 right-[4%] hidden w-60 md:block lg:right-[13%]"
        style={delay(780)}
      >
        <div
          className="animate-float rounded-2xl border border-white/[0.08] bg-surface/90 p-4 shadow-2xl shadow-black/40 backdrop-blur"
          style={{ '--tilt': '-1.5deg' } as CSSProperties}
        >
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-sm text-ink">
              <Icon name="calendar" width={16} height={16} className="text-muted" />
              {t.scheduleCard}
            </span>
            <span className="flex size-5 items-center justify-center rounded-full bg-accent text-accent-ink">
              <Icon name="check" width={12} height={12} strokeWidth={2.4} />
            </span>
          </div>
          <p className="mt-2 font-mono text-xs text-muted tabular-nums">{t.scheduleWhen}</p>
          <div className="mt-3 flex gap-2">
            <span className="rounded-md bg-white/[0.06] px-2 py-1 text-xs text-ink">Instagram</span>
            <span className="rounded-md bg-white/[0.06] px-2 py-1 text-xs text-ink">LinkedIn</span>
          </div>
        </div>
      </div>

      {/* Fade the bottom of the stage into the page, so the reel reads as rising out of it. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-canvas to-transparent"
      />

      {/* Scroll hint, fading as soon as the page moves. */}
      <p
        aria-hidden="true"
        className="scroll-cue absolute inset-x-0 bottom-6 z-10 flex items-center justify-center gap-3 text-xs text-muted"
      >
        <span className="cue-line" />
        {t.scrollHint}
        <span className="cue-line" />
      </p>
    </ScrollProgress>
  );
}

/** A phone-shaped reel: a warm kitchen scene with captions lighting word by word. */
function Reel({ t }: { t: Copy['hero'] }) {
  return (
    <div className="relative aspect-[9/16] overflow-hidden rounded-[2.25rem] border border-white/10 bg-[#1a1210] p-1.5 shadow-[0_40px_120px_-20px_rgba(0,0,0,0.8),0_0_0_1px_rgba(184,245,0,0.25),0_0_60px_-10px_rgba(184,245,0,0.35)]">
      <div className="img-ring relative h-full overflow-hidden rounded-[1.85rem] bg-[#140c0a]">
        <Image
          src="/img/hero-reel.webp"
          alt=""
          fill
          priority
          sizes="280px"
          className="object-cover"
        />
        {/* Shade top and bottom so the handle and captions read on any frame. */}
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0.55)_0%,transparent_22%,transparent_55%,rgba(0,0,0,0.7)_100%)]" />
        {/* Story progress segments */}
        <div className="absolute inset-x-4 top-4 flex gap-1">
          <span className="h-0.5 flex-1 rounded-full bg-white/80" />
          <span className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/25">
            <span className="progress-run block h-full w-full bg-white/90" />
          </span>
          <span className="h-0.5 flex-1 rounded-full bg-white/25" />
        </div>
        {/* Creator handle */}
        <div className="absolute top-8 left-4 flex items-center gap-2">
          <span className="size-6 rounded-full bg-accent" />
          <span className="text-xs font-medium text-white/90">yourbrand</span>
        </div>
        {/* Burned-in captions */}
        <p className="absolute inset-x-4 bottom-[18%] text-center font-display text-[1.375rem] leading-tight font-bold text-white [text-shadow:0_2px_12px_rgba(0,0,0,0.6)]">
          {t.caption.map((word, i) => (
            <span
              key={i}
              className="caption-word inline-block px-[0.12em]"
              style={{ '--i': i } as CSSProperties}
            >
              {word}
            </span>
          ))}
        </p>
        {/* Bottom bar */}
        <div className="absolute inset-x-4 bottom-5 flex items-center justify-between text-white/70">
          <span className="h-1 w-16 rounded-full bg-white/25" />
          <span className="font-mono text-[0.6875rem] tabular-nums">0:04 / 0:32</span>
        </div>
      </div>
    </div>
  );
}
