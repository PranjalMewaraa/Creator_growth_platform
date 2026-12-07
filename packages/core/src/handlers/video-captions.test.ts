import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { createFakeSpeech, createMemoryStore } from '@cgp/adapters';
import { createLogger } from '@cgp/config';
import { creditLedger, scoped, sourceVideos, type Database } from '@cgp/db';
import {
  createTestDatabase,
  createTestWorkspace,
  insertMeteringRates,
  METERING_RATES_V2,
} from '@cgp/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findJob } from '../generate';
import { processJob } from '../process';
import type { Queues } from '../queues';
import { ffmpegAvailable } from '../render/ffmpeg';
import { probeVideo } from '../render/probe';
import {
  captionFile,
  checkCues,
  saveCaptionEdit,
  startCaptionBurn,
  startVideoCaptions,
  videoCaptions,
} from '../video-captions';
import { createVideoCaptionsHandlers } from './video-captions';

const run = promisify(execFile);
const log = createLogger({ service: 'test', level: 'silent' });
const queues = {
  inference: { add: () => Promise.resolve() },
  render: { add: () => Promise.resolve() },
  publish: { add: () => Promise.resolve() },
} as unknown as Queues;
const ffmpeg = { bin: process.env.FFMPEG_PATH ?? 'ffmpeg', preset: 'ultrafast' };
const available = await ffmpegAvailable(ffmpeg);

let db: Database;
let store: ReturnType<typeof createMemoryStore>;
let clip: Uint8Array;
let dir: string;

beforeAll(async () => {
  db = await createTestDatabase();
  await insertMeteringRates(db, METERING_RATES_V2);
  store = createMemoryStore();
  dir = await mkdtemp(join(tmpdir(), 'cgp-captions-test-'));
  if (available) {
    // Four seconds of a portrait test card with a tone, as a phone upload would have.
    const file = join(dir, 'clip.mp4');
    await run(ffmpeg.bin, [
      '-hide_banner', '-y', '-f', 'lavfi', '-i', 'testsrc=size=360x640:rate=15:duration=4',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=4', '-c:v', 'libx264', '-preset', 'ultrafast',
      '-c:a', 'aac', '-shortest', file,
    ]);
    clip = new Uint8Array(await readFile(file));
  }
});

afterAll(async () => {
  await db.close();
  await rm(dir, { recursive: true, force: true });
});

const handlers = () =>
  createVideoCaptionsHandlers({
    db,
    store,
    speech: createFakeSpeech('chirp-3'),
    ffmpeg,
    speechCostInr: () => 0,
    providerLabel: 'fake',
  });

async function uploaded(workspaceId: string, data: Uint8Array) {
  const key = `${workspaceId}/source-videos/${crypto.randomUUID()}.mp4`;
  await store.put(key, data, 'video/mp4');
  const [row] = await scoped(db, workspaceId).insert(sourceVideos, {
    storageKey: key,
    fileName: 'My clip.mp4',
    mimeType: 'video/mp4',
    bytes: data.byteLength,
    status: 'uploaded',
  });
  return row!;
}

describe('checkCues', () => {
  it('accepts ordered cues inside the video and tidies their lines', () => {
    expect(checkCues([{ startSeconds: 0, endSeconds: 1, text: ' Hi \n\n there ' }], 5)).toEqual([
      { startSeconds: 0, endSeconds: 1, text: 'Hi\nthere' },
    ]);
  });

  it('refuses empty, backwards, unordered and overlong cues', () => {
    const issue = (raw: unknown) => (checkCues(raw, 5)[0] as { message?: string }).message;
    expect(issue([])).toMatch(/at least one/);
    expect(issue([{ startSeconds: 2, endSeconds: 1, text: 'x' }])).toMatch(/end after/);
    expect(issue([{ startSeconds: 0, endSeconds: 9, text: 'x' }])).toMatch(/past the end/);
    expect(
      issue([
        { startSeconds: 2, endSeconds: 3, text: 'b' },
        { startSeconds: 1, endSeconds: 2, text: 'a' },
      ]),
    ).toMatch(/in order/);
  });
});

describe.skipIf(!available)('video captions', () => {
  it('transcribes, saves an edit as a new version, exports and burns in', { timeout: 60_000 }, async () => {
    const workspaceId = await createTestWorkspace(db, { credits: 100, videoSeconds: 0 });
    const video = await uploaded(workspaceId, clip);

    const started = await startVideoCaptions({ db, store, queues, log }, workspaceId, video.id, {
      language: 'en-IN',
      durationSeconds: 4,
      phrases: ['Lumex', 'Lumex'],
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.estimate.credits).toBe(5);
    expect(started.job.held.credits).toBe(5);

    expect(await processJob({ db, handlers: handlers(), log }, { jobId: started.job.id, correlationId: 'c' })).toBe('settled');
    expect((await findJob(db, workspaceId, started.job.id))?.settled?.credits).toBe(5);

    const view = await videoCaptions({ db, store }, workspaceId, video.id);
    if ('ok' in view) throw new Error('no view');
    expect(view.video).toMatchObject({ width: 360, height: 640, hasAudio: true, captionsJobId: started.job.id });
    expect(view.video.durationSeconds).toBeCloseTo(4, 0);
    expect(view.track?.version).toBe(1);
    expect(view.track?.origin).toBe('transcript');
    expect(view.track!.cues.length).toBeGreaterThan(0);

    const edited = await saveCaptionEdit({ db, store }, workspaceId, video.id, [
      { startSeconds: 0.2, endSeconds: 1.8, text: 'Welcome to Lumex' },
      { startSeconds: 2, endSeconds: 3.6, text: 'Captions you can edit' },
    ]);
    expect(edited.ok && edited.track.version).toBe(2);

    const srt = await captionFile({ db, store }, workspaceId, video.id, 'srt');
    expect(srt.ok && srt.fileName).toBe('My clip.v2.srt');
    expect(srt.ok && srt.body).toContain('00:00:00,200 --> 00:00:01,800\nWelcome to Lumex');
    const firstVtt = await captionFile({ db, store }, workspaceId, video.id, 'vtt', 1);
    expect(firstVtt.ok && firstVtt.body.startsWith('WEBVTT')).toBe(true);

    const burn = await startCaptionBurn({ db, store, queues, log }, workspaceId, video.id, undefined);
    expect(burn.ok).toBe(true);
    if (!burn.ok) return;
    expect(await processJob({ db, handlers: handlers(), log }, { jobId: burn.job.id, correlationId: 'c' })).toBe('settled');
    const after = await videoCaptions({ db, store }, workspaceId, video.id);
    if ('ok' in after) throw new Error('no view');
    expect(after.track?.burnedUrl).toMatch(/captioned-v2-.*\.mp4$/);

    // The burned file keeps the frame and the sound.
    const key = after.track!.burnedUrl!.replace('https://fake-storage.invalid/', '');
    const out = join(dir, 'burned.mp4');
    await (await import('node:fs/promises')).writeFile(out, await store.get(key));
    expect(await probeVideo(ffmpeg, out)).toMatchObject({ width: 360, height: 640, hasAudio: true });
  });

  it('refunds a silent video and leaves no captions', async () => {
    const workspaceId = await createTestWorkspace(db, { credits: 100, videoSeconds: 0 });
    const silentFile = join(dir, 'silent.mp4');
    await run(ffmpeg.bin, [
      '-hide_banner', '-y', '-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=15:duration=2',
      '-c:v', 'libx264', '-preset', 'ultrafast', silentFile,
    ]);
    const video = await uploaded(workspaceId, new Uint8Array(await readFile(silentFile)));
    const started = await startVideoCaptions({ db, store, queues, log }, workspaceId, video.id, { durationSeconds: 2 });
    if (!started.ok) throw new Error('not started');
    expect(await processJob({ db, handlers: handlers(), log }, { jobId: started.job.id, correlationId: 'c' })).toBe('refunded');
    const job = await findJob(db, workspaceId, started.job.id);
    expect(job?.error?.message).toMatch(/no sound/);
    const ledger = await scoped(db, workspaceId).select(creditLedger);
    expect(ledger.reduce((sum, row) => sum + row.delta, 0)).toBe(100);
  });

  it('refuses before holding anything when the video is too long or the language unknown', async () => {
    const workspaceId = await createTestWorkspace(db, { credits: 100, videoSeconds: 0 });
    const video = await uploaded(workspaceId, clip);
    const deps = { db, store, queues, log };
    expect(await startVideoCaptions(deps, workspaceId, video.id, { durationSeconds: 1300 })).toMatchObject({ reason: 'invalid_input' });
    expect(await startVideoCaptions(deps, workspaceId, video.id, { durationSeconds: 4, language: 'xx' })).toMatchObject({ reason: 'invalid_input' });
    expect(await startVideoCaptions(deps, workspaceId, 'nope', { durationSeconds: 4 })).toMatchObject({ reason: 'video_not_found' });
    const poor = await createTestWorkspace(db, { credits: 2, videoSeconds: 0 });
    const theirs = await uploaded(poor, clip);
    expect(await startVideoCaptions(deps, poor, theirs.id, { durationSeconds: 4 })).toMatchObject({ reason: 'insufficient_credits' });
  });
});
