'use client';

import type { CaptionLanguage, SourceVideoView, VideoCaptionsView } from '@cgp/core';
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  EmptyState,
  Field,
  FilmIcon,
  Input,
  PlusIcon,
  Progress,
  Select,
  cx,
  useToast,
} from '@cgp/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n/client';
import { CaptionEditor } from './caption-editor';
import { captionsWorkspaceMessages } from './captions.messages';
import { useJobEvents } from './use-job-events';

const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];
const MAX_BYTES = 500 * 1024 * 1024;

const LANGUAGES: Array<{ value: CaptionLanguage; label: keyof (typeof captionsWorkspaceMessages)['en'] }> = [
  { value: 'auto', label: 'langAuto' },
  { value: 'en-IN', label: 'langEnIn' },
  { value: 'en-US', label: 'langEnUs' },
  { value: 'hi-IN', label: 'langHi' },
  { value: 'hinglish', label: 'langHinglish' },
  { value: 'cmn-Hans-CN', label: 'langZh' },
];

/** How long a file runs, read by the browser itself before it is uploaded. */
function readDuration(file: File): Promise<number | undefined> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    const done = (value: number | undefined) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    video.preload = 'metadata';
    video.onloadedmetadata = () => done(Number.isFinite(video.duration) ? video.duration : undefined);
    video.onerror = () => done(undefined);
    setTimeout(() => done(undefined), 15_000);
    video.src = url;
  });
}

/** PUTs the file straight to storage, reporting progress. XHR, because fetch cannot. */
function putFile(url: string, file: File, onProgress: (fraction: number) => void): Promise<boolean> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('content-type', file.type);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    xhr.send(file);
  });
}

function clock(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '';
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function CaptionsWorkspace({
  workspaceId,
  initialVideos,
  creditsPerMinute,
  defaultLanguage,
}: {
  workspaceId: string;
  initialVideos: SourceVideoView[];
  creditsPerMinute: number | null;
  defaultLanguage: CaptionLanguage;
}) {
  const base = `/api/w/${workspaceId}`;
  const t = useT(captionsWorkspaceMessages);
  const show = useToast();

  const [videos, setVideos] = useState(initialVideos);
  const [selectedId, setSelectedId] = useState<string | null>(initialVideos[0]?.id ?? null);
  const [view, setView] = useState<VideoCaptionsView | null>(null);
  const [loading, setLoading] = useState(false);
  // Lengths read in this browser, for videos the worker has not probed yet.
  const durations = useRef(new Map<string, number>());
  const fileInput = useRef<HTMLInputElement>(null);
  const [upload, setUpload] = useState<{ name: string; progress: number } | null>(null);

  const load = useCallback(
    async (id: string, version?: number) => {
      setLoading(true);
      const r = await fetch(`${base}/videos/${id}/captions${version ? `?version=${version}` : ''}`).catch(() => null);
      setLoading(false);
      if (!r?.ok) {
        setView(null);
        show({ tone: 'bad', message: t('loadFailed') });
        return;
      }
      setView((await r.json()) as VideoCaptionsView);
    },
    [base, show, t],
  );

  useEffect(() => {
    setView(null);
    if (selectedId) void load(selectedId);
  }, [selectedId, load]);

  async function uploadFile(file: File) {
    if (!VIDEO_TYPES.includes(file.type)) return show({ tone: 'bad', message: t('uploadWrongType') });
    if (file.size > MAX_BYTES) return show({ tone: 'bad', message: t('uploadTooLarge') });
    setUpload({ name: file.name, progress: 0 });
    try {
      const duration = await readDuration(file);
      const started = await fetch(`${base}/videos`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ fileName: file.name, mimeType: file.type, bytes: file.size }),
      }).catch(() => null);
      if (!started?.ok) {
        const code = ((await started?.json().catch(() => ({}))) as { error?: { code?: string } }).error?.code;
        return show({ tone: 'bad', message: code === 'direct_upload_unavailable' ? t('uploadUnavailable') : t('uploadFailed') });
      }
      const { video, uploadUrl } = (await started.json()) as { video: SourceVideoView; uploadUrl: string };
      const sent = await putFile(uploadUrl, file, (progress) => setUpload({ name: file.name, progress }));
      const finished = sent
        ? await fetch(`${base}/videos/${video.id}/complete`, { method: 'POST' }).catch(() => null)
        : null;
      if (!finished?.ok) return show({ tone: 'bad', message: t('uploadFailed') });
      const done = ((await finished.json()) as { video: SourceVideoView }).video;
      if (duration) durations.current.set(done.id, duration);
      setVideos((current) => [done, ...current.filter((v) => v.id !== done.id)]);
      setSelectedId(done.id);
      show({ tone: 'good', message: t('uploaded') });
    } finally {
      setUpload(null);
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  const selected = videos.find((v) => v.id === selectedId) ?? null;

  return (
    <div className="flex flex-col gap-6 lg:flex-row lg:items-start">
      <aside className="flex w-full shrink-0 flex-col gap-3 lg:w-64">
        <input
          ref={fileInput}
          type="file"
          accept={VIDEO_TYPES.join(',')}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void uploadFile(file);
          }}
        />
        <Button onClick={() => fileInput.current?.click()} disabled={upload !== null}>
          <PlusIcon width={16} height={16} />
          {t('upload')}
        </Button>
        {upload ? (
          <div className="flex flex-col gap-1.5 px-1">
            <p className="truncate text-caption text-muted">{t('uploading', { name: upload.name })}</p>
            <Progress value={Math.round(upload.progress * 100)} label={t('uploading', { name: upload.name })} />
          </div>
        ) : (
          <p className="px-1 text-caption text-faint">{t('uploadHint')}</p>
        )}

        <Card>
          <CardHeader title={t('videos')} />
          <CardBody className="flex flex-col gap-1 px-2 pt-3 pb-2">
            {videos.length === 0 ? (
              <p className="px-3 py-2 text-caption text-faint">{t('emptyTitle')}</p>
            ) : (
              videos.map((video) => (
                <button
                  key={video.id}
                  type="button"
                  onClick={() => setSelectedId(video.id)}
                  aria-current={video.id === selectedId ? 'true' : undefined}
                  className={cx(
                    'flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left transition-colors duration-base',
                    video.id === selectedId ? 'bg-raised text-ink' : 'text-muted hover:bg-raised/60 hover:text-ink',
                  )}
                >
                  <FilmIcon width={16} height={16} className="shrink-0" aria-hidden />
                  <span className="min-w-0 flex-1 truncate text-label">{video.fileName}</span>
                  {video.durationSeconds ? (
                    <span className="font-mono text-caption text-faint">{clock(video.durationSeconds)}</span>
                  ) : null}
                </button>
              ))
            )}
          </CardBody>
        </Card>
      </aside>

      <section className="min-w-0 flex-1">
        {!selected ? (
          <Card>
            {videos.length ? (
              <EmptyState title={t('videos')} description={t('selectVideo')} />
            ) : (
              <EmptyState
                title={t('emptyTitle')}
                description={t('emptyBody')}
                action={
                  <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={upload !== null}>
                    {t('upload')}
                  </Button>
                }
              />
            )}
          </Card>
        ) : !view || view.video.id !== selected.id ? (
          <Card>
            <CardBody>
              <Progress label={t('loading')} />
            </CardBody>
          </Card>
        ) : view.track ? (
          <CaptionEditor
            key={`${view.video.id}:${view.track.id}`}
            workspaceId={workspaceId}
            view={view}
            onReload={(version) => void load(view.video.id, version)}
            generatePanel={
              <GeneratePanel
                base={base}
                view={view}
                knownDuration={durations.current.get(view.video.id)}
                creditsPerMinute={creditsPerMinute}
                defaultLanguage={defaultLanguage}
                again
                onDone={() => void load(view.video.id)}
              />
            }
          />
        ) : (
          <div className="flex flex-col gap-4">
            <Card className="overflow-hidden">
              {/* The video itself, so the creator can check it is the right one before paying. */}
              <video
                src={view.video.url}
                controls
                preload="metadata"
                className="max-h-[60vh] w-full bg-canvas"
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration;
                  if (Number.isFinite(d)) durations.current.set(view.video.id, d);
                }}
              />
            </Card>
            <GeneratePanel
              base={base}
              view={view}
              knownDuration={durations.current.get(view.video.id)}
              creditsPerMinute={creditsPerMinute}
              defaultLanguage={defaultLanguage}
              onDone={() => void load(view.video.id)}
            />
          </div>
        )}
        {loading && view ? <span className="sr-only">{t('loading')}</span> : null}
      </section>
    </div>
  );
}

/** Language, names, the price, and the button that starts a transcription and follows it. */
function GeneratePanel({
  base,
  view,
  knownDuration,
  creditsPerMinute,
  defaultLanguage,
  again = false,
  onDone,
}: {
  base: string;
  view: VideoCaptionsView;
  knownDuration: number | undefined;
  creditsPerMinute: number | null;
  defaultLanguage: CaptionLanguage;
  again?: boolean;
  onDone: () => void;
}) {
  const t = useT(captionsWorkspaceMessages);
  const show = useToast();
  const [language, setLanguage] = useState<CaptionLanguage>(defaultLanguage);
  const [names, setNames] = useState('');
  // A transcription already running when the page opened is followed, not started again.
  const [jobId, setJobId] = useState<string | null>(view.track ? null : view.video.captionsJobId);
  const [starting, setStarting] = useState(false);

  useJobEvents(base, jobId, (status) => {
    setJobId(null);
    if (status === 'COMPLETE') {
      show({ tone: 'good', message: t('generated') });
      onDone();
    } else if (status !== 'CANCELLED') {
      show({ tone: 'bad', message: t('generateFailedPlain') });
    }
  });

  const seconds = view.video.durationSeconds ?? knownDuration ?? null;
  const credits =
    seconds !== null && creditsPerMinute !== null ? Math.max(1, Math.ceil(seconds / 60)) * creditsPerMinute : null;

  async function generate() {
    setStarting(true);
    const r = await fetch(`${base}/videos/${view.video.id}/captions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        language,
        durationSeconds: seconds ?? undefined,
        phrases: names.split(/[,，]/).map((n) => n.trim()).filter(Boolean),
      }),
    }).catch(() => null);
    setStarting(false);
    if (!r?.ok) {
      const code = ((await r?.json().catch(() => ({}))) as { error?: { code?: string } }).error?.code;
      show({ tone: 'bad', message: code === 'insufficient_credits' ? t('notEnoughCredits') : t('generateFailedPlain') });
      return;
    }
    setJobId(((await r.json()) as { job: { id: string } }).job.id);
  }

  const running = jobId !== null;
  const languageId = `caption-language-${view.video.id}`;
  const namesId = `caption-names-${view.video.id}`;

  return (
    <Card>
      <CardHeader title={t('generateTitle')} note={t('generateNote')} />
      <CardBody className="flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('language')} htmlFor={languageId}>
            <Select
              id={languageId}
              value={language}
              disabled={running}
              onChange={(e) => setLanguage(e.target.value as CaptionLanguage)}
            >
              {LANGUAGES.map((option) => (
                <option key={option.value} value={option.value}>
                  {t(option.label)}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('names')} hint={t('namesHint')} htmlFor={namesId}>
            <Input id={namesId} value={names} disabled={running} onChange={(e) => setNames(e.target.value)} />
          </Field>
        </div>
        {running ? (
          <div className="flex flex-col gap-2">
            <p className="text-label text-muted">{t('generating')}</p>
            <Progress label={t('generating')} />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <Button variant={again ? 'secondary' : 'primary'} onClick={() => void generate()} disabled={starting || seconds === null}>
              {t('generate')}
            </Button>
            {credits !== null && creditsPerMinute !== null ? (
              <span className="text-caption text-muted">{t('cost', { credits, rate: creditsPerMinute })}</span>
            ) : null}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
