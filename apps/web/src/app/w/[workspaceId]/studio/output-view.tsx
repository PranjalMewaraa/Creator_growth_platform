'use client';

import {
  spokenSeconds,
  type ScriptOutput,
  countHashtags,
  PLATFORM_HASHTAG_LIMITS,
  PLATFORM_TEXT_LIMITS,
  type TargetPlatform,
  type TextLayerSpec,
} from '@cgp/contracts';
import { Button, cx } from '@cgp/ui';
import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { useLanguageTag, useT } from '@/i18n/client';
import { outputViewMessages } from './output-view.messages';
import { TextLayerEditor } from './text-layer-editor';

// A finished output, shaped by what the generator makes: a script reads as paragraphs, hooks
// and titles as lists, captions as one card per platform. Copy stays locked while checking.

/** Words a person speaks in a second, the same rate the compiler budgets scripts at. */
const WORDS_PER_SECOND = 2.5;

/** A scene or frame number as a two-digit slate: 3 becomes 03. */
function slate(index: number): string {
  return String(index + 1).padStart(2, '0');
}

function words(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

/** Amber from nine tenths of the limit, red past it: the counter warns before it refuses. */
function tone(used: number, limit: number): string {
  if (used > limit) return 'text-bad';
  return used >= limit * 0.9 ? 'text-hot' : 'text-muted';
}

function Count({ used, limit, unit }: { used: number; limit: number; unit: string }) {
  const tag = useLanguageTag();
  return (
    <span className={cx('font-mono tabular-nums', tone(used, limit))}>
      {used.toLocaleString(tag)}/{limit.toLocaleString(tag)} {unit}
    </span>
  );
}

/**
 * What a caption costs against the platform it is for (S-11): characters against the
 * published limit and, where the platform counts them, hashtags. Both update as the text does.
 */
function CaptionMeter({ platform, text }: { platform: TargetPlatform; text: string }) {
  const t = useT(outputViewMessages);
  const limit = PLATFORM_TEXT_LIMITS[platform];
  const tags = PLATFORM_HASHTAG_LIMITS[platform];
  const tagsUsed = countHashtags(text);
  const over = text.length > limit || (tags !== undefined && tagsUsed > tags);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption">
      <Count used={text.length} limit={limit} unit={t('characters')} />
      {tags === undefined ? null : <Count used={tagsUsed} limit={tags} unit={t('hashtags')} />}
      {over ? (
        <span className="text-bad">{t('tooLong')}</span>
      ) : null}
    </div>
  );
}

/**
 * Copying is how an output leaves the Studio, so it is also where it counts as accepted
 * (WP20): what was copied is compared with what the engine wrote, and the difference recorded.
 * Best effort, and never in the way of the copy itself.
 */
function recordAcceptance(accept: Accept | undefined, accepted: string): void {
  if (!accept) return;
  void fetch(`/api/w/${accept.workspaceId}/outputs/${accept.outputId}/accept`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ accepted, generated: accept.generated }),
  }).catch(() => undefined);
}

export interface Accept {
  workspaceId: string;
  outputId: string;
  /** The text the engine wrote, when the output holds several pieces. */
  generated?: string;
}

function CopyButton({ text, locked, accept }: { text: string; locked: boolean; accept?: Accept }) {
  const t = useT(outputViewMessages);
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      disabled={locked}
      title={locked ? t('lockedCopy') : t('copy')}
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          recordAcceptance(accept, text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="shrink-0 rounded-lg border border-line px-2.5 py-1 text-label text-muted transition-colors hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
    >
      {copied ? t('copied') : t('copy')}
    </button>
  );
}

function Block({
  title,
  text,
  locked,
  meter,
  accept,
  children,
}: {
  title?: string;
  text: string;
  locked: boolean;
  /** A length indicator under the text, for the outputs that have a limit to meet. */
  meter?: ReactNode;
  accept?: Accept;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-line bg-raised px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        {title ? (
          <p className="text-label font-medium text-muted">{title}</p>
        ) : (
          <span />
        )}
        <CopyButton text={text} locked={locked} accept={accept} />
      </div>
      <div
        className={cx(
          'mt-2 whitespace-pre-wrap text-body text-ink',
          locked && 'opacity-80',
        )}
      >
        {children ?? text}
      </div>
      {meter}
    </div>
  );
}

/**
 * The scenes as stills, before anything is filmed (WP26). A frame costs about a rupee of
 * provider time and a clip about twenty one, so this is the cheap place to find out the reel
 * is wrong.
 */
/** Every scene is this long (plan section 4.6), which is what makes the price countable. */
export const SECONDS_PER_SCENE = 8;

export function Storyboard({
  frames,
  committed,
  videoSeconds,
  onCommit,
  onRedraw,
  redrawCredits,
  redrawing,
}: {
  frames: Array<{ index: number; url: string; prompt: string }>;
  committed: boolean;
  /**
   * What filming these would spend, so the decision carries its price (WP46). Absent when a
   * past storyboard is reopened and no estimate has been fetched, which is why the fallback
   * below counts it instead: a scene is eight seconds, and the price must not disappear just
   * because the page was arrived at a different way.
   */
  videoSeconds?: number;
  onCommit: () => void;
  /** Draws one frame again, optionally told what is wrong with it (WP50). */
  onRedraw: (index: number, note: string) => void;
  /** What one costs, from the server, so the correction carries its price like everything. */
  redrawCredits: number | null;
  /** The frame being redrawn now, so the strip says which one is working. */
  redrawing: number | null;
}) {
  // One at a time: a note belongs to a frame, and two open boxes would not say which.
  const t = useT(outputViewMessages);
  const [noting, setNoting] = useState<number | null>(null);
  const [note, setNote] = useState('');

  return (
    <div className="flex flex-col gap-3">
      <p className="text-body text-muted">
        {t('storyboardIntro')}
      </p>

      {/*
        A filmstrip rather than a grid (WP46): a reel is a sequence, and three pictures in a
        row read as one after another where a grid reads as three alternatives. It scrolls
        rather than shrinking, so a fourth scene would not make the first three unreadable.
      */}
      <ol className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
        {frames.map((frame) => (
          <li key={frame.index} className="w-40 shrink-0 snap-start">
            <figure className="flex flex-col gap-2">
              <span className="relative block overflow-hidden rounded-xl border border-line">
                {/* A still from our bucket: next/image would need the host configured. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={frame.url}
                  alt={t('sceneN', { n: frame.index + 1 })}
                  className="aspect-[9/16] w-full bg-black object-cover"
                />
                <span className="absolute left-2 top-2 rounded-md bg-canvas/80 px-1.5 py-0.5 font-mono text-caption tabular-nums text-ink">
                  {t('slate', { n: slate(frame.index) })}
                </span>
              </span>
              {/* What this shot is of. Clamped to three lines, with the whole of it on hover:
                  the scene text is a paragraph and the strip is not the place to read it all. */}
              <figcaption
                title={frame.prompt}
                className="line-clamp-3 text-caption leading-5 text-muted"
              >
                {frame.prompt || t('sceneN', { n: frame.index + 1 })}
              </figcaption>

              {/*
                One frame can be wrong without the storyboard being wrong (WP50). Redrawing it
                costs a picture and keeps the other two exactly as they are, which is the whole
                reason the storyboard is drawn before anything is filmed.
              */}
              {noting === frame.index ? (
                <div className="flex flex-col gap-1.5">
                  <input
                    autoFocus
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Escape') setNoting(null);
                      if (event.key === 'Enter') {
                        onRedraw(frame.index, note.trim());
                        setNoting(null);
                      }
                    }}
                    maxLength={200}
                    aria-label={t('whatIsWrongWith', { n: frame.index + 1 })}
                    placeholder={t('whatIsWrong')}
                    className="h-9 w-full rounded-lg border border-line bg-raised px-2.5 text-caption text-ink outline-none transition-colors placeholder:text-faint focus:border-accent/70"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onRedraw(frame.index, note.trim());
                        setNoting(null);
                      }}
                      className="tap-target h-9 flex-1 cursor-pointer rounded-lg bg-ink px-2 text-caption font-medium text-canvas transition-opacity duration-base ease-standard hover:opacity-90"
                    >
                      {t('drawAgain')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setNoting(null)}
                      className="tap-target h-9 cursor-pointer rounded-lg px-2 text-caption text-muted transition-colors duration-base ease-standard hover:text-ink"
                    >
                      {t('cancel')}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={redrawing !== null || committed}
                  onClick={() => {
                    setNote('');
                    setNoting(frame.index);
                  }}
                  className="tap-target h-9 cursor-pointer rounded-lg border border-line text-caption text-muted transition-colors duration-base ease-standard hover:border-faint hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {redrawing === frame.index
                    ? t('drawing')
                    : redrawCredits === null
                      ? t('redraw')
                      : t('redrawCost', { n: redrawCredits })}
                </button>
              )}
            </figure>
          </li>
        ))}
      </ol>

      {/*
        The film bar: the decision and its price in one place, so nobody commits to video
        seconds without seeing how many.
      */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-raised px-4 py-3">
        <span className="text-body text-muted">
          {t(frames.length === 1 ? 'sceneCount' : 'scenesCount', { n: frames.length })}
          {' · '}
          <span className="font-medium font-mono tabular-nums text-ink">
            {t('secondsOfVideo', { n: videoSeconds ?? frames.length * SECONDS_PER_SCENE })}
          </span>
        </span>
        <Button onClick={onCommit} disabled={committed}>
          {committed
            ? t('filming')
            : t(frames.length === 1 ? 'filmThisScene' : 'filmTheseScenes')}
        </Button>
      </div>
    </div>
  );
}

/** A finished reel: watchable in place, at the shape it was rendered. */
export interface ReelScene {
  id: string;
  index: number;
  clipUrl: string | null;
  prompt: string;
  regeneratedCount: number;
}

export function VideoOutput({
  url,
  width,
  height,
  scenes = [],
  onRefilm,
  refilmSeconds,
  refilming,
}: {
  url: string;
  width: number;
  height: number;
  /** The shots the reel was cut from, so one can be filmed again (WP50). */
  scenes?: ReelScene[];
  onRefilm?: (sceneId: string) => void;
  /** What one scene spends, in video seconds, because that is what it is paid in. */
  refilmSeconds?: number | null;
  refilming?: string | null;
}) {
  const t = useT(outputViewMessages);
  return (
    <div className="flex flex-col gap-3">
      <figure className="overflow-hidden rounded-xl border border-line bg-raised">
        <video
          src={url}
          controls
          playsInline
          preload="metadata"
          className="mx-auto max-h-[70vh] w-full bg-black object-contain"
        />
        <figcaption className="flex items-center justify-between px-3 py-2 text-caption text-muted">
          <span className="font-mono tabular-nums">
            {width > 0 ? `${width} x ${height}` : t('reel')} · {t('noVoiceover')}
          </span>
          <span className="flex items-center gap-3">
            {/* No "Use in a post" here: the Instagram and LinkedIn adapters post images, so a
              reel cannot be published from the product yet (WP29, WP30). Saying so is better
              than a button that refuses. */}
            <span title={t('videoPublishNote')}>
              {t('downloadToPost')}
            </span>
            <a href={url} target="_blank" rel="noreferrer" className="hover:text-ink">
              {t('open')}
            </a>
          </span>
        </figcaption>
      </figure>

      {/*
        One shot of three can be the wrong shot (WP50). Filming it again spends one scene's
        seconds rather than the reel's, and the clip is replaced in place, so the reel keeps
        its order and the other two are not paid for twice.
      */}
      {scenes.length > 0 && onRefilm ? (
        <section className="flex flex-col gap-2 rounded-xl border border-line bg-surface p-4">
          <header className="flex items-baseline justify-between gap-3">
            <h3 className="text-label font-medium text-muted">{t('scenes')}</h3>
            <span className="text-caption text-faint">
              {refilmSeconds ? t('refilmCost', { n: refilmSeconds }) : t('oneAtATime')}
            </span>
          </header>
          <ol className="flex flex-col gap-2">
            {scenes.map((scene) => (
              <li key={scene.id} className="flex items-start gap-3">
                <span className="mt-0.5 w-12 shrink-0 font-mono text-caption tabular-nums text-faint">
                  {t('slate', { n: slate(scene.index) })}
                </span>
                <p
                  title={scene.prompt}
                  className="line-clamp-2 min-w-0 flex-1 text-caption leading-5 text-muted"
                >
                  {scene.prompt}
                  {scene.regeneratedCount > 0 ? (
                    <span className="text-faint">
                      {' · '}
                      {t(scene.regeneratedCount === 1 ? 'filmedAgainOnce' : 'filmedAgainTimes', {
                        n: scene.regeneratedCount,
                      })}
                    </span>
                  ) : null}
                </p>
                <button
                  type="button"
                  disabled={refilming !== null && refilming !== undefined}
                  onClick={() => onRefilm(scene.id)}
                  className="tap-target h-9 shrink-0 cursor-pointer rounded-lg border border-line px-2.5 text-caption text-muted transition-colors duration-base ease-standard hover:border-faint hover:text-ink disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {refilming === scene.id ? t('filming') : t('filmAgain')}
                </button>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
    </div>
  );
}

export interface Rendition {
  id: string;
  url: string;
  spec: TextLayerSpec;
}

/**
 * A generated picture, with the text layer over it when one has been saved (S-12). The picture
 * underneath never changes: the layer is a rendition beside it, so it can be redone or dropped.
 */
export function ImageOutput({
  workspaceId,
  outputId,
  url,
  width,
  height,
  brandColours,
  rendition,
}: {
  workspaceId: string;
  outputId: string;
  url: string;
  width: number;
  height: number;
  brandColours: string[];
  rendition: Rendition | null;
}) {
  const t = useT(outputViewMessages);
  const [layer, setLayer] = useState(rendition);
  const [editing, setEditing] = useState(false);
  const shown = layer?.url ?? url;

  return (
    <figure className="overflow-hidden rounded-xl border border-line bg-raised">
      {editing ? (
        <TextLayerEditor
          workspaceId={workspaceId}
          outputId={outputId}
          imageUrl={url}
          width={width}
          height={height}
          brandColours={brandColours}
          initial={layer?.spec ?? null}
          onSaved={(saved) => {
            setLayer(saved);
            setEditing(false);
          }}
          onClose={() => setEditing(false)}
        />
      ) : (
        <a href={shown} target="_blank" rel="noreferrer" className="block">
          {/* A picture from our bucket: next/image would need the host configured, and the
              model already drew it at the size the platform wants. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            // The key makes the browser fetch the new layer rather than the cached one.
            key={shown}
            src={shown}
            alt=""
            className="w-full bg-black object-contain"
          />
        </a>
      )}
      <figcaption className="flex items-center justify-between gap-3 px-3 py-2 text-caption text-muted">
        <span className="font-mono tabular-nums">
          {width > 0 ? `${width} x ${height}` : t('image')}
        </span>
        <span className="flex items-center gap-3">
          {editing ? null : (
            <button type="button" onClick={() => setEditing(true)} className="hover:text-ink">
              {layer ? t('editText') : t('addText')}
            </button>
          )}
          <a href={shown} target="_blank" rel="noreferrer" className="hover:text-ink">
            {t('open')}
          </a>
          {/* The way out of the Studio (WP33): the picture is copied into a post with its
              platform frames, so nothing has to be downloaded and uploaded again. */}
          <Link
            href={`/w/${workspaceId}/compose?output=${outputId}`}
            className="font-medium text-ink hover:underline"
          >
            {t('useInPost')}
          </Link>
        </span>
      </figcaption>
    </figure>
  );
}

/**
 * One platform's caption (S-11). Editable in place so the indicators are live: a caption that
 * is too long can be trimmed here and watched come back under the limit. The edit is local to
 * this screen, not stored: what is kept is the output the generator made, and the way out is
 * Copy or the Composer.
 */
function CaptionCard({
  platform,
  label,
  initial,
  locked,
  accept,
}: {
  platform: TargetPlatform | null;
  label: string;
  initial: string;
  locked: boolean;
  accept?: Accept;
}) {
  const t = useT(outputViewMessages);
  const [text, setText] = useState(initial);
  return (
    <div className="rounded-xl border border-line bg-raised px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-label font-medium text-muted">{label}</p>
        <div className="flex shrink-0 items-center gap-2">
          {text === initial ? null : (
            <button
              type="button"
              onClick={() => setText(initial)}
              className="rounded-lg border border-line px-2.5 py-1 text-label text-muted transition-colors hover:text-ink"
            >
              {t('reset')}
            </button>
          )}
          <CopyButton text={text} locked={locked} accept={accept} />
        </div>
      </div>
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={Math.min(12, Math.max(3, Math.ceil(text.length / 60)))}
        aria-label={t('captionAria', { label })}
        className={cx(
          'mt-2 w-full resize-y rounded-lg border border-transparent bg-transparent text-body text-ink outline-none transition-colors focus:border-line focus:bg-surface focus:px-3 focus:py-2',
          locked && 'opacity-80',
        )}
      />
      {platform ? <CaptionMeter platform={platform} text={text} /> : null}
    </div>
  );
}

/**
 * How long a script takes to say (S-10), at the rate the compiler budgets words by. Against
 * the length that was asked for, when one was, so a script that overruns is visible before it
 * is ever recorded.
 */
function ScriptMeter({ text, targetSeconds }: { text: string; targetSeconds?: number | null }) {
  const t = useT(outputViewMessages);
  const tag = useLanguageTag();
  const spoken = words(text);
  const seconds = Math.round(spoken / WORDS_PER_SECOND);
  // A tenth either way of the requested length still reads as the length asked for.
  const over = targetSeconds ? seconds > targetSeconds * 1.1 : false;
  const under = targetSeconds ? seconds < targetSeconds * 0.9 : false;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-muted">
      <span className="font-mono tabular-nums">
        {t('spoken', { words: spoken.toLocaleString(tag), n: seconds })}
      </span>
      {targetSeconds ? (
        <span
          className={cx('font-mono tabular-nums', over || under ? 'text-hot' : 'text-muted')}
        >
          {t(over ? 'longerThan' : under ? 'shorterThan' : 'asAsked', { n: targetSeconds })}
        </span>
      ) : null}
    </p>
  );
}


/**
 * A script from the writers' room (Phase 4): hook, beats and call to action with their timing,
 * on-screen text and visual cue, then the hard checks and the score card.
 */
function ScriptView({ data, text, locked, accept }: { data: ScriptOutput; text: string; locked: boolean; accept?: Accept }) {
  const t = useT(outputViewMessages);
  const { script, score, checks } = data;
  const parts = [
    { label: t('scriptHook'), spoken: script.hook.spoken, onScreen: script.hook.onScreen, visual: '' },
    ...script.beats.map((b, i) => ({ label: t('scriptBeat', { n: i + 1 }), ...b })),
    { label: t('scriptCta'), spoken: script.cta.spoken, onScreen: script.cta.onScreen, visual: '' },
  ];
  let at = 0;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-label text-ink">{script.title || t('script')}</p>
          {script.angle ? <p className="text-caption text-muted">{script.angle}</p> : null}
        </div>
        <CopyButton text={text} locked={locked} accept={accept} />
      </div>
      <ol className="flex flex-col gap-2">
        {parts.map((part, i) => {
          const start = at;
          at += spokenSeconds(part.spoken, checks.language);
          return (
            <li key={i} className="rounded-xl border border-line bg-raised px-4 py-3">
              <p className="text-caption text-muted">
                {part.label} <span className="font-mono tabular-nums text-faint">{t('scriptRange', { a: start, b: at })}</span>
              </p>
              <p className="mt-1 text-body text-ink">{part.spoken}</p>
              {part.onScreen ? <p className="mt-1 text-caption text-muted">{t('scriptOnScreen', { text: part.onScreen })}</p> : null}
              {part.visual ? <p className="text-caption text-faint">{t('scriptVisual', { text: part.visual })}</p> : null}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-caption">
        <span className={cx('font-mono tabular-nums', checks.fitsLength ? 'text-muted' : 'text-hot')}>
          {checks.targetSeconds
            ? t('scriptLengthTarget', { n: checks.estimatedSeconds, target: checks.targetSeconds })
            : t('scriptLength', { n: checks.estimatedSeconds })}
        </span>
        {checks.bannedStripped.length > 0 ? (
          <span className="text-bad">{t('scriptBannedStripped', { words: checks.bannedStripped.join(', ') })}</span>
        ) : (
          <span className="text-muted">{t('scriptBannedClean')}</span>
        )}
      </div>
      {score ? (
        <div className="rounded-xl border border-line bg-surface px-4 py-3">
          <p className="text-caption text-muted">{t('scriptScore')}</p>
          <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(
              [
                [t('scoreHook'), score.hook],
                [t('scorePacing'), score.pacing],
                [t('scoreClarity'), score.clarity],
                [t('scoreBrand'), score.brandFit],
              ] as const
            ).map(([label, n]) => (
              <div key={label}>
                <dt className="text-caption text-faint">{label}</dt>
                <dd className="font-mono text-body tabular-nums text-ink">{n}/10</dd>
              </div>
            ))}
          </dl>
          {score.notes.length > 0 ? (
            <ul className="mt-2 list-disc pl-5 text-caption text-muted">
              {score.notes.map((note) => <li key={note}>{note}</li>)}
            </ul>
          ) : null}
        </div>
      ) : null}
      {script.caption ? (
        <Block title={t('scriptCaption')} text={script.caption} locked={locked} accept={accept && { ...accept, generated: script.caption }} />
      ) : null}
    </div>
  );
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

const NAMES: Record<string, string> = { instagram: 'Instagram', linkedin: 'LinkedIn' };

export function OutputView({
  kind,
  text,
  script,
  locked,
  targetSeconds,
  workspaceId,
  outputId,
}: {
  kind: string;
  text: string;
  /** A writers' room script's parts, when there are any. */
  script?: ScriptOutput | null;
  locked: boolean;
  /** The length the script was asked for, when one was chosen. */
  targetSeconds?: number | null;
  /** Present once the output is stored, which is when accepting it can be recorded. */
  workspaceId?: string;
  outputId?: string;
}) {
  const t = useT(outputViewMessages);
  const data = parse(text);
  // One piece of a set, measured against the piece the engine wrote rather than the whole.
  const acceptOf = (generated: string): Accept | undefined =>
    workspaceId && outputId ? { workspaceId, outputId, generated } : undefined;

  const list = (value: unknown) =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  const { hooks, titles } = (data ?? {}) as { hooks?: unknown; titles?: unknown };
  // Only when the reply has the expected shape; anything else is shown as written below.
  if (kind === 'hook' && list(hooks).length + list(titles).length > 0) {
    return (
      <div className="flex flex-col gap-3">
        {[
          [t('hooks'), list(hooks)],
          [t('titles'), list(titles)],
        ].map(([title, items]) =>
          (items as string[]).length > 0 ? (
            <div key={title as string} className="flex flex-col gap-2">
              <p className="text-label font-medium text-muted">
                {title as string}
              </p>
              {(items as string[]).map((item, i) => (
                <div
                  key={i}
                  className="flex items-start justify-between gap-3 rounded-xl border border-line bg-raised px-4 py-2.5"
                >
                  <p className="text-body text-ink">{item}</p>
                  <div className="flex shrink-0 items-center gap-2">
                    {/* No platform publishes a limit on these, so it is a count, not a verdict. */}
                    <span className="text-caption font-mono tabular-nums text-faint">
                      {item.length}
                    </span>
                    <CopyButton text={item} locked={locked} accept={acceptOf(item)} />
                  </div>
                </div>
              ))}
            </div>
          ) : null,
        )}
      </div>
    );
  }

  if (kind === 'caption' && data && typeof data === 'object' && 'captions' in data) {
    const captions = (data as { captions?: Record<string, unknown> }).captions ?? {};
    return (
      <div className="flex flex-col gap-3">
        {Object.entries(captions).map(([platform, caption]) =>
          typeof caption === 'string' ? (
            <CaptionCard
              key={platform}
              platform={platform in PLATFORM_TEXT_LIMITS ? (platform as TargetPlatform) : null}
              label={NAMES[platform] ?? platform}
              initial={caption}
              locked={locked}
              accept={acceptOf(caption)}
            />
          ) : null,
        )}
      </div>
    );
  }

  if (kind === 'script' && script) {
    return <ScriptView data={script} text={text} locked={locked} accept={acceptOf(text)} />;
  }

  // Scripts, and anything that did not come back in the expected shape: shown as written.
  return (
    <Block
      title={kind === 'script' ? t('script') : undefined}
      text={text}
      locked={locked}
      accept={acceptOf(text)}
      meter={kind === 'script' ? <ScriptMeter text={text} targetSeconds={targetSeconds} /> : null}
    />
  );
}
