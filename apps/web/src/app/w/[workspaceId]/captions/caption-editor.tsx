'use client';

import type { CaptionStyleKey, VideoCaptionsView } from '@cgp/core';
import { Button, Card, CardBody, CardHeader, Field, Input, Progress, Select, cx, useToast } from '@cgp/ui';
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useT } from '@/i18n/client';
import { captionEditorMessages } from './captions.messages';
import { useJobEvents } from './use-job-events';

type Cue = { startSeconds: number; endSeconds: number; text: string };

const CJK = /[　-〿㐀-䶿一-鿿＀-￯]/;

/**
 * How each look reads in the preview. These mirror the ASS presets the worker burns with
 * (packages/core/src/captions/styles.ts): size and height as a share of the frame, in
 * container units, so the preview scales with the player the way the burn scales with the
 * video. The colours are the presets' own, not the app theme's — they are what gets burned.
 */
const PREVIEW: Record<CaptionStyleKey, CSSProperties> = {
  classic: { color: '#FFFFFF', fontWeight: 700, fontSize: '4.2cqh', bottom: '27%', WebkitTextStroke: '0.5cqh #000', paintOrder: 'stroke fill' },
  lime: { color: '#18181C', fontWeight: 700, fontSize: '4.2cqh', bottom: '27%', background: 'var(--color-lime)', padding: '0.4cqh 1cqh' },
  yellow: { color: '#FFE14D', fontWeight: 700, fontSize: '4.2cqh', bottom: '27%', WebkitTextStroke: '0.55cqh #000', paintOrder: 'stroke fill' },
  minimal: { color: '#FFFFFF', fontWeight: 400, fontSize: '3.4cqh', bottom: '12%', background: '#000000', padding: '0.4cqh 1cqh' },
};

const STYLES: Array<{ value: CaptionStyleKey; label: keyof (typeof captionEditorMessages)['en'] }> = [
  { value: 'classic', label: 'styleClassic' },
  { value: 'lime', label: 'styleLime' },
  { value: 'yellow', label: 'styleYellow' },
  { value: 'minimal', label: 'styleMinimal' },
];

const round = (n: number) => Math.round(n * 100) / 100;

function clock(seconds: number): string {
  const s = Math.max(0, seconds);
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}

/** Splits a caption's text near its middle: between words, or between characters for Chinese. */
function splitText(text: string): [string, string] | null {
  const flat = text.replace(/\n/g, ' ').trim();
  if (CJK.test(flat) && !flat.includes(' ')) {
    const chars = [...flat];
    if (chars.length < 2) return null;
    const at = Math.ceil(chars.length / 2);
    return [chars.slice(0, at).join(''), chars.slice(at).join('')];
  }
  const words = flat.split(/\s+/);
  if (words.length < 2) return null;
  const at = Math.ceil(words.length / 2);
  return [words.slice(0, at).join(' '), words.slice(at).join(' ')];
}

function joinText(a: string, b: string): string {
  const left = a.replace(/\n/g, ' ').trim();
  const right = b.replace(/\n/g, ' ').trim();
  return CJK.test(left.at(-1) ?? '') || CJK.test(right.at(0) ?? '') ? left + right : `${left} ${right}`;
}

export function CaptionEditor({
  workspaceId,
  view,
  onReload,
  generatePanel,
}: {
  workspaceId: string;
  view: VideoCaptionsView;
  onReload: (version?: number) => void;
  generatePanel: ReactNode;
}) {
  const base = `/api/w/${workspaceId}`;
  const t = useT(captionEditorMessages);
  const show = useToast();
  const track = view.track!;

  const [cues, setCues] = useState<Cue[]>(track.cues);
  const dirty = useMemo(() => JSON.stringify(cues) !== JSON.stringify(track.cues), [cues, track.cues]);
  const [style, setStyle] = useState<CaptionStyleKey>('classic');
  const [saving, setSaving] = useState(false);
  const [burnJob, setBurnJob] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cuesRef = useRef(cues);
  useEffect(() => {
    cuesRef.current = cues;
  }, [cues]);

  // The caption on screen follows the playhead every frame while playing, but the list only
  // re-renders when the caption changes, so a long video's hundreds of rows stay smooth.
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const now = videoRef.current?.currentTime ?? 0;
      const index = cuesRef.current.findIndex((c) => now >= c.startSeconds && now < c.endSeconds);
      setActive((current) => (current === index ? current : index));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  useJobEvents(base, burnJob, (status) => {
    setBurnJob(null);
    if (status === 'COMPLETE') {
      show({ tone: 'good', message: t('burned') });
      onReload(track.version);
    } else if (status !== 'CANCELLED') {
      show({ tone: 'bad', message: t('burnFailed') });
    }
  });

  const playhead = () => videoRef.current?.currentTime ?? 0;
  const duration = view.video.durationSeconds ?? videoRef.current?.duration ?? Number.POSITIVE_INFINITY;

  function seek(seconds: number) {
    if (videoRef.current) videoRef.current.currentTime = seconds;
  }

  function change(index: number, patch: Partial<Cue>) {
    setCues((current) => current.map((cue, i) => (i === index ? { ...cue, ...patch } : cue)));
  }

  function split(index: number) {
    const cue = cues[index]!;
    const parts = splitText(cue.text);
    if (!parts) return;
    const share = parts[0].length / (parts[0].length + parts[1].length);
    const at = round(cue.startSeconds + (cue.endSeconds - cue.startSeconds) * share);
    setCues((current) => [
      ...current.slice(0, index),
      { startSeconds: cue.startSeconds, endSeconds: at, text: parts[0] },
      { startSeconds: at, endSeconds: cue.endSeconds, text: parts[1] },
      ...current.slice(index + 1),
    ]);
  }

  function merge(index: number) {
    const [a, b] = [cues[index], cues[index + 1]];
    if (!a || !b) return;
    setCues((current) => [
      ...current.slice(0, index),
      { startSeconds: a.startSeconds, endSeconds: b.endSeconds, text: joinText(a.text, b.text) },
      ...current.slice(index + 2),
    ]);
  }

  function addAtPlayhead() {
    const at = round(playhead());
    const next = cues.find((c) => c.startSeconds > at);
    const end = round(Math.min(at + 2, next?.startSeconds ?? at + 2, duration));
    if (end <= at) return;
    setCues((current) =>
      [...current, { startSeconds: at, endSeconds: end, text: t('newCaption') }].sort(
        (x, y) => x.startSeconds - y.startSeconds,
      ),
    );
  }

  async function save() {
    setSaving(true);
    const sorted = [...cues].sort((x, y) => x.startSeconds - y.startSeconds);
    const r = await fetch(`${base}/videos/${view.video.id}/captions`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cues: sorted }),
    }).catch(() => null);
    setSaving(false);
    if (!r?.ok) {
      show({ tone: 'bad', message: t('saveFailed') });
      return;
    }
    const { track: saved } = (await r.json()) as { track: { version: number } };
    show({ tone: 'good', message: t('saved', { n: saved.version }) });
    onReload();
  }

  async function burn() {
    if (dirty) return show({ tone: 'bad', message: t('burnSaveFirst') });
    const r = await fetch(`${base}/videos/${view.video.id}/captions/burn`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ trackId: track.id, style }),
    }).catch(() => null);
    if (!r?.ok) return show({ tone: 'bad', message: t('burnFailed') });
    setBurnJob(((await r.json()) as { job: { id: string } }).job.id);
  }

  const exportUrl = (format: 'srt' | 'vtt') =>
    `${base}/videos/${view.video.id}/captions/export?format=${format}&version=${track.version}`;

  const width = view.video.width ?? 9;
  const height = view.video.height ?? 16;
  const onScreen = active >= 0 ? cues[active] : undefined;
  const versionId = `caption-version-${view.video.id}`;
  const styleId = `caption-style-${view.video.id}`;

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar: which version, and what to do with it. */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="w-56">
          <Field label={t('version')} htmlFor={versionId}>
            <Select
              id={versionId}
              value={track.version}
              onChange={(e) => onReload(Number(e.target.value))}
            >
              {view.versions.map((v) => (
                <option key={v.id} value={v.version}>
                  {t('versionLabel', {
                    n: v.version,
                    origin: v.origin === 'edit' ? t('originEdit') : t('originTranscript'),
                  })}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {dirty ? (
            <>
              <span className="text-caption text-muted">{t('unsaved')}</span>
              <Button variant="quiet" onClick={() => setCues(track.cues)} disabled={saving}>
                {t('discard')}
              </Button>
              <Button onClick={() => void save()} disabled={saving}>
                {saving ? t('saving') : t('save')}
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => (window.location.href = exportUrl('srt'))}>
                {t('exportSrt')}
              </Button>
              <Button variant="secondary" onClick={() => (window.location.href = exportUrl('vtt'))}>
                {t('exportVtt')}
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        {/* Player with the caption drawn the way it will be burned. */}
        <Card className="overflow-hidden">
          <CardHeader title={t('preview')} />
          <CardBody>
            <div
              className="relative mx-auto max-h-[70vh] overflow-hidden rounded-xl bg-canvas"
              style={{ aspectRatio: `${width} / ${height}`, containerType: 'size', maxWidth: `calc(70vh * ${width / height})` }}
            >
              <video ref={videoRef} src={view.video.url} controls preload="metadata" className="absolute inset-0 size-full" />
              {onScreen ? (
                <p
                  className="pointer-events-none absolute inset-x-[8%] text-center leading-snug whitespace-pre-line"
                  style={{ fontFamily: CJK.test(onScreen.text) ? '"Noto Sans SC", sans-serif' : 'Poppins, var(--font-sans)', ...PREVIEW[style] }}
                >
                  <span style={{ background: PREVIEW[style].background, padding: PREVIEW[style].padding, boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' }}>
                    {onScreen.text}
                  </span>
                </p>
              ) : null}
            </div>
          </CardBody>
        </Card>

        {/* Every caption, editable in place. */}
        <Card>
          <CardHeader
            title={t('captions')}
            note={t('captionCount', { n: cues.length })}
            action={
              <Button variant="secondary" onClick={addAtPlayhead}>
                {t('addAtPlayhead')}
              </Button>
            }
          />
          <CardBody className="flex max-h-[70vh] flex-col gap-2 overflow-y-auto">
            {cues.map((cue, index) => {
              const n = index + 1;
              const startId = `cue-${index}-start`;
              const endId = `cue-${index}-end`;
              return (
                <div
                  key={index}
                  className={cx(
                    'flex flex-col gap-2 rounded-xl border p-3 transition-colors duration-base',
                    index === active ? 'border-accent/60 bg-raised' : 'border-line',
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => seek(cue.startSeconds)}
                      className="cursor-pointer rounded-lg px-1.5 font-mono text-caption text-muted transition-colors duration-base hover:text-ink"
                      aria-label={t('seek', { time: clock(cue.startSeconds) })}
                    >
                      {n}. {clock(cue.startSeconds)}
                    </button>
                    <label htmlFor={startId} className="sr-only">
                      {t('start')}
                    </label>
                    <Input
                      id={startId}
                      type="number"
                      step={0.1}
                      min={0}
                      value={cue.startSeconds}
                      onChange={(e) => change(index, { startSeconds: round(Number(e.target.value)) })}
                      className="h-9 w-24 px-2 font-mono text-label"
                    />
                    <span className="text-caption text-faint">→</span>
                    <label htmlFor={endId} className="sr-only">
                      {t('end')}
                    </label>
                    <Input
                      id={endId}
                      type="number"
                      step={0.1}
                      min={0}
                      value={cue.endSeconds}
                      aria-invalid={cue.endSeconds <= cue.startSeconds || undefined}
                      onChange={(e) => change(index, { endSeconds: round(Number(e.target.value)) })}
                      className="h-9 w-24 px-2 font-mono text-label"
                    />
                    <div className="ml-auto flex flex-wrap gap-1">
                      <Button variant="quiet" className="h-9 px-2.5 text-label" aria-label={t('startAtPlayheadAria', { n })} onClick={() => change(index, { startSeconds: round(playhead()) })}>
                        {t('startAtPlayhead')}
                      </Button>
                      <Button variant="quiet" className="h-9 px-2.5 text-label" aria-label={t('splitAria', { n })} onClick={() => split(index)}>
                        {t('split')}
                      </Button>
                      <Button variant="quiet" className="h-9 px-2.5 text-label" aria-label={t('mergeAria', { n })} onClick={() => merge(index)} disabled={index === cues.length - 1}>
                        {t('merge')}
                      </Button>
                      <Button variant="quiet" className="h-9 px-2.5 text-label hover:text-bad" aria-label={t('removeAria', { n })} onClick={() => setCues((c) => c.filter((_, i) => i !== index))} disabled={cues.length === 1}>
                        {t('remove')}
                      </Button>
                    </div>
                  </div>
                  <label htmlFor={`cue-${index}-text`} className="sr-only">
                    {t('text')}
                  </label>
                  <textarea
                    id={`cue-${index}-text`}
                    value={cue.text}
                    rows={Math.min(3, cue.text.split('\n').length)}
                    onFocus={() => seek(cue.startSeconds)}
                    onChange={(e) => change(index, { text: e.target.value })}
                    className="w-full resize-none rounded-xl border border-line bg-raised px-3 py-2 text-body text-ink outline-none transition focus:border-accent/70 focus:ring-2 focus:ring-accent/15"
                  />
                </div>
              );
            })}
          </CardBody>
        </Card>
      </div>

      <p className="px-1 text-caption text-faint">{t('exportNote')}</p>

      {/* Burn in: the look, the render, and the finished file. */}
      <Card>
        <CardHeader title={t('burnTitle')} note={t('burnNote')} />
        <CardBody className="flex flex-col gap-4">
          <div className="w-56">
            <Field label={t('style')} htmlFor={styleId}>
              <Select id={styleId} value={style} onChange={(e) => setStyle(e.target.value as CaptionStyleKey)} disabled={burnJob !== null}>
                {STYLES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {t(option.label)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          {burnJob ? (
            <div className="flex flex-col gap-2">
              <p className="text-label text-muted">{t('burning')}</p>
              <Progress label={t('burning')} />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <Button variant={dirty ? 'secondary' : 'primary'} onClick={() => void burn()}>
                {t('burn')}
              </Button>
              {track.burnedUrl ? (
                <Button variant="secondary" onClick={() => window.open(track.burnedUrl!, '_blank', 'noopener')}>
                  {t('download')}
                </Button>
              ) : null}
            </div>
          )}
        </CardBody>
      </Card>

      {/* Transcribe again, as a new version, with a different language if it was wrong. */}
      <details className="group">
        <summary className="cursor-pointer px-1 text-label text-muted transition-colors duration-base hover:text-ink">
          {t('redo')} — {t('redoNote')}
        </summary>
        <div className="mt-3">{generatePanel}</div>
      </details>
    </div>
  );
}
