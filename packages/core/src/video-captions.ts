import type { CreditEstimate, JobView, ObjectStore } from '@cgp/contracts';
import {
  addCaptionTrack,
  currentMeteringRates,
  findCaptionTrack,
  findSourceVideo,
  latestCaptionTrack,
  listCaptionTracks,
  setCaptionTrackBurn,
  updateSourceVideo,
  type CaptionCueRow,
  type CaptionTrackRow,
  type Database,
  type SourceVideoRow,
} from '@cgp/db';
import { toJobView } from './generate';
import type { InputIssue } from './generators/registry';
import { rateFor } from './generators/registry';
import type { Queues } from './queues';
import { submitJob } from './submit';
import { toSrt, toVtt } from './captions/subtitles';
import { isCaptionStyleKey } from './captions/styles';
import type { Logger } from '@cgp/config';

/**
 * Captions for a creator's own uploaded video (video captions, Phase 1): transcribe it with
 * word timings, cut the words into readable cues, keep every edit as a version, export SRT and
 * WebVTT, and burn a version into the video. Generated reels never come through here: they are
 * captioned from their own script (invariant 13).
 */
export const VIDEO_CAPTIONS = 'video_captions';
export const CAPTION_BURN = 'caption_burn';

/**
 * The speech a creator can ask for. `auto` lets the recogniser decide; a named language is more
 * accurate when known. Hinglish is Hindi and English together, as it is spoken.
 */
export const CAPTION_LANGUAGES = {
  auto: ['auto'],
  'en-IN': ['en-IN'],
  'en-US': ['en-US'],
  'hi-IN': ['hi-IN'],
  hinglish: ['hi-IN', 'en-IN'],
  'cmn-Hans-CN': ['cmn-Hans-CN'],
} as const satisfies Record<string, readonly string[]>;

export type CaptionLanguage = keyof typeof CAPTION_LANGUAGES;

export function isCaptionLanguage(value: unknown): value is CaptionLanguage {
  return typeof value === 'string' && value in CAPTION_LANGUAGES;
}

/** Chirp 3 times words for up to 20 minutes; the same limit is checked again on the real file. */
export const MAX_CAPTION_SECONDS = 20 * 60;
/** The most phrases a creator can hint, well inside the recogniser's own 1,000. */
const MAX_PHRASES = 100;

export interface CaptionTrackView {
  id: string;
  version: number;
  origin: CaptionTrackRow['origin'];
  language: string | null;
  cues: CaptionCueRow[];
  burnedUrl: string | null;
  burnJobId: string | null;
  createdAt: string;
}

export function trackView(store: ObjectStore, row: CaptionTrackRow): CaptionTrackView {
  return {
    id: row.id,
    version: row.version,
    origin: row.origin as CaptionTrackRow['origin'],
    language: row.language,
    cues: row.cues,
    burnedUrl: row.burnedKey ? store.publicUrl(row.burnedKey) : null,
    burnJobId: row.burnJobId,
    createdAt: row.createdAt.toISOString(),
  };
}

type Deps = { db: Database; store: ObjectStore };
type SubmitDeps = Deps & { queues: Queues; log: Logger };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function uploadedVideo(
  db: Database,
  workspaceId: string,
  videoId: string,
): Promise<SourceVideoRow | 'video_not_found' | 'not_uploaded'> {
  if (!UUID.test(videoId)) return 'video_not_found';
  const row = await findSourceVideo(db, workspaceId, videoId);
  if (!row) return 'video_not_found';
  if (row.status !== 'uploaded') return 'not_uploaded';
  return row;
}

const invalid = (path: string, message: string) => ({
  ok: false as const,
  reason: 'invalid_input' as const,
  issues: [{ path, message }] satisfies InputIssue[],
});

/** What transcribing costs: per started minute, at the rates in force now. */
export function captionsEstimate(seconds: number, creditsPerMinute: number): CreditEstimate {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  const credits = minutes * creditsPerMinute;
  return { credits, breakdown: [{ label: `Captions, ${minutes} min`, credits }] };
}

export type StartCaptionsResult =
  | { ok: true; job: JobView; estimate: CreditEstimate }
  | { ok: false; reason: 'video_not_found' | 'not_uploaded' }
  | { ok: false; reason: 'invalid_input'; issues: InputIssue[] }
  | { ok: false; reason: 'workspace_not_found' | 'insufficient_credits' | 'insufficient_video_seconds' };

/**
 * Starts transcribing an uploaded video. The hold is on the length the browser read from the
 * file (the worker probes the real one and refuses a file that runs longer), or on the length
 * already probed by an earlier run.
 */
export async function startVideoCaptions(
  deps: SubmitDeps,
  workspaceId: string,
  videoId: string,
  request: { language?: unknown; durationSeconds?: unknown; phrases?: unknown; correlationId?: string },
): Promise<StartCaptionsResult> {
  const video = await uploadedVideo(deps.db, workspaceId, videoId);
  if (typeof video === 'string') return { ok: false, reason: video };

  const language = request.language ?? 'auto';
  if (!isCaptionLanguage(language)) return invalid('language', 'Not a language captions support');

  const declared = video.durationSeconds ?? request.durationSeconds;
  if (typeof declared !== 'number' || !Number.isFinite(declared) || declared <= 0) {
    return invalid('durationSeconds', 'Say how long the video runs');
  }
  if (declared > MAX_CAPTION_SECONDS) {
    return invalid('durationSeconds', `Captions work on videos up to ${MAX_CAPTION_SECONDS / 60} minutes`);
  }

  const phrases = Array.isArray(request.phrases)
    ? [...new Set(request.phrases.filter((p): p is string => typeof p === 'string').map((p) => p.trim().slice(0, 100)).filter(Boolean))].slice(0, MAX_PHRASES)
    : [];

  const rates = await currentMeteringRates(deps.db);
  const creditsPerMinute = rateFor(rates, 'video_captions_minute');
  const estimate = captionsEstimate(declared, creditsPerMinute);

  const submitted = await submitJob(deps, {
    workspaceId,
    jobClass: 'inference',
    generatorKey: VIDEO_CAPTIONS,
    input: {
      sourceVideoId: video.id,
      declaredSeconds: declared,
      languageCodes: [...CAPTION_LANGUAGES[language]],
      phrases,
      // Fixed at submission, so the job settles at the price it was held at.
      creditsPerMinute,
      ratesVersion: rates.version,
    },
    estimate,
    correlationId: request.correlationId,
  });
  if (!submitted.ok) return submitted;
  await updateSourceVideo(deps.db, workspaceId, video.id, { captionsJobId: submitted.job.id });
  return { ok: true, job: toJobView(submitted.job), estimate };
}

export interface VideoCaptionsView {
  video: {
    id: string;
    fileName: string;
    url: string;
    durationSeconds: number | null;
    width: number | null;
    height: number | null;
    hasAudio: boolean | null;
    captionsJobId: string | null;
  };
  track: CaptionTrackView | null;
  versions: Array<{ id: string; version: number; origin: string; createdAt: string }>;
}

/** A video with its newest captions (or a chosen version) and the list of versions. */
export async function videoCaptions(
  deps: Deps,
  workspaceId: string,
  videoId: string,
  version?: number,
): Promise<VideoCaptionsView | { ok: false; reason: 'video_not_found' | 'not_uploaded' }> {
  const video = await uploadedVideo(deps.db, workspaceId, videoId);
  if (typeof video === 'string') return { ok: false, reason: video };
  const tracks = await listCaptionTracks(deps.db, workspaceId, video.id);
  const chosen = version === undefined ? tracks[0] : tracks.find((t) => t.version === version);
  return {
    video: {
      id: video.id,
      fileName: video.fileName,
      url: deps.store.publicUrl(video.storageKey),
      durationSeconds: video.durationSeconds,
      width: video.width,
      height: video.height,
      hasAudio: video.hasAudio,
      captionsJobId: video.captionsJobId,
    },
    track: chosen ? trackView(deps.store, chosen) : null,
    versions: tracks.map((t) => ({
      id: t.id,
      version: t.version,
      origin: t.origin,
      createdAt: t.createdAt.toISOString(),
    })),
  };
}

const MAX_CUES = 3000;
const MAX_CUE_CHARS = 200;

/** Checks cues sent from the editor: in order, timed inside the video, short enough to show. */
export function checkCues(raw: unknown, durationSeconds: number | null): CaptionCueRow[] | InputIssue[] {
  if (!Array.isArray(raw) || raw.length === 0) return [{ path: 'cues', message: 'Add at least one caption' }];
  if (raw.length > MAX_CUES) return [{ path: 'cues', message: `At most ${MAX_CUES} captions` }];
  const limit = (durationSeconds ?? Number.POSITIVE_INFINITY) + 1;
  const cues: CaptionCueRow[] = [];
  for (const [i, item] of raw.entries()) {
    const cue = item as Partial<CaptionCueRow> | null;
    const path = `cues.${i}`;
    if (
      !cue ||
      typeof cue.text !== 'string' ||
      typeof cue.startSeconds !== 'number' ||
      typeof cue.endSeconds !== 'number' ||
      !Number.isFinite(cue.startSeconds) ||
      !Number.isFinite(cue.endSeconds)
    ) {
      return [{ path, message: 'Each caption needs text, a start and an end' }];
    }
    const text = cue.text.replace(/\r\n/g, '\n').split('\n').map((l) => l.trim()).filter(Boolean).join('\n');
    if (!text) return [{ path, message: 'A caption cannot be empty' }];
    if (text.length > MAX_CUE_CHARS) return [{ path, message: `A caption can be at most ${MAX_CUE_CHARS} characters` }];
    if (cue.startSeconds < 0 || cue.endSeconds <= cue.startSeconds) {
      return [{ path, message: 'A caption must end after it starts' }];
    }
    if (cue.endSeconds > limit) return [{ path, message: 'A caption runs past the end of the video' }];
    const previous = cues.at(-1);
    if (previous && cue.startSeconds < previous.startSeconds) {
      return [{ path, message: 'Captions must be in order' }];
    }
    cues.push({ startSeconds: cue.startSeconds, endSeconds: cue.endSeconds, text });
  }
  return cues;
}

export type SaveCaptionsResult =
  | { ok: true; track: CaptionTrackView }
  | { ok: false; reason: 'video_not_found' | 'not_uploaded' | 'captions_not_found' }
  | { ok: false; reason: 'invalid_input'; issues: InputIssue[] };

/** Saves the editor's cues as a new version, keeping the words the transcript heard. */
export async function saveCaptionEdit(
  deps: Deps,
  workspaceId: string,
  videoId: string,
  rawCues: unknown,
): Promise<SaveCaptionsResult> {
  const video = await uploadedVideo(deps.db, workspaceId, videoId);
  if (typeof video === 'string') return { ok: false, reason: video };
  const latest = await latestCaptionTrack(deps.db, workspaceId, video.id);
  if (!latest) return { ok: false, reason: 'captions_not_found' };
  const cues = checkCues(rawCues, video.durationSeconds);
  if (cues.length && 'path' in cues[0]!) {
    return { ok: false, reason: 'invalid_input', issues: cues as InputIssue[] };
  }
  const row = await addCaptionTrack(deps.db, workspaceId, {
    sourceVideoId: video.id,
    origin: 'edit',
    language: latest.language,
    words: latest.words,
    cues: cues as CaptionCueRow[],
  });
  return { ok: true, track: trackView(deps.store, row) };
}

export type CaptionFileResult =
  | { ok: true; fileName: string; contentType: string; body: string }
  | { ok: false; reason: 'video_not_found' | 'not_uploaded' | 'captions_not_found' };

/** A version of the captions as an SRT or WebVTT file, named after the video. */
export async function captionFile(
  deps: Deps,
  workspaceId: string,
  videoId: string,
  format: 'srt' | 'vtt',
  version?: number,
): Promise<CaptionFileResult> {
  const view = await videoCaptions(deps, workspaceId, videoId, version);
  if ('ok' in view) return view;
  if (!view.track) return { ok: false, reason: 'captions_not_found' };
  const base = view.video.fileName.replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, '').trim() || 'captions';
  return {
    ok: true,
    fileName: `${base}.v${view.track.version}.${format}`,
    contentType: format === 'srt' ? 'application/x-subrip; charset=utf-8' : 'text/vtt; charset=utf-8',
    body: format === 'srt' ? toSrt(view.track.cues) : toVtt(view.track.cues),
  };
}

export type StartBurnResult =
  | { ok: true; job: JobView }
  | { ok: false; reason: 'video_not_found' | 'not_uploaded' | 'captions_not_found' }
  | { ok: false; reason: 'workspace_not_found' | 'insufficient_credits' | 'insufficient_video_seconds' };

/** Renders a version of the captions into the video. Rendering is not charged. */
export async function startCaptionBurn(
  deps: SubmitDeps,
  workspaceId: string,
  videoId: string,
  trackId: unknown,
  correlationId?: string,
  style?: unknown,
): Promise<StartBurnResult> {
  const video = await uploadedVideo(deps.db, workspaceId, videoId);
  if (typeof video === 'string') return { ok: false, reason: video };
  const track =
    typeof trackId === 'string' && UUID.test(trackId)
      ? await findCaptionTrack(deps.db, workspaceId, trackId)
      : await latestCaptionTrack(deps.db, workspaceId, video.id);
  if (!track || track.sourceVideoId !== video.id) return { ok: false, reason: 'captions_not_found' };
  const submitted = await submitJob(deps, {
    workspaceId,
    jobClass: 'render',
    generatorKey: CAPTION_BURN,
    input: { sourceVideoId: video.id, trackId: track.id, style: isCaptionStyleKey(style) ? style : 'classic' },
    estimate: { credits: 0, videoSeconds: 0, breakdown: [] },
    correlationId,
  });
  if (!submitted.ok) return submitted;
  await setCaptionTrackBurn(deps.db, workspaceId, track.id, { burnJobId: submitted.job.id });
  return { ok: true, job: toJobView(submitted.job) };
}
