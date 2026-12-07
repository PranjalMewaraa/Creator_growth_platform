import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Logger } from '@cgp/config';
import type { ObjectStore, SpeechAdapter, TextAdapter, TokenUsage } from '@cgp/contracts';
import {
  addCaptionTrack,
  findCaptionTrack,
  findSourceVideo,
  scoped,
  captionTracks,
  setCaptionTrackBurn,
  updateSourceVideo,
  type Database,
  type SourceVideoRow,
} from '@cgp/db';
import { DESCRIBE_FOR_TRANSCRIPT, speechGuidance } from '../captions/guidance';
import { CAPTION_STYLE_PRESETS, isCaptionStyleKey } from '../captions/styles';
import { cuesFromWords, segmentOptionsFor } from '../captions/segment';
import { buildAss } from '../render/captions';
import { burnCaptions } from '../render/burn';
import { ffmpegAvailable, type FfmpegOptions } from '../render/ffmpeg';
import { extractSpeechAudio, probeVideo } from '../render/probe';
import { hasCjk } from '../render/cjk';
import type { JobHandler } from '../process';
import { CAPTION_BURN, VIDEO_CAPTIONS } from '../video-captions';

export interface VideoCaptionsHandlerDeps {
  db: Database;
  store: ObjectStore;
  speech: SpeechAdapter;
  ffmpeg: FfmpegOptions;
  speechCostInr: (adapterKey: string, seconds: number) => number;
  /**
   * A model that watches the clip and says what it is about, so the recogniser knows the
   * topic. Optional and best effort: without it, or when it fails, transcription goes on.
   */
  describer?: TextAdapter;
  textCostInr?: (adapterKey: string, usage: TokenUsage) => number;
  providerLabel: string;
}

/** Recognize takes inline audio up to a minute; longer audio goes up to storage first. */
const INLINE_AUDIO_SECONDS = 55;
const INLINE_AUDIO_BYTES = 9 * 1024 * 1024;

/**
 * Where ffmpeg reads the upload from. A public bucket URL, so a 500 MB video streams through
 * ffmpeg instead of being held in the worker's memory; in fake mode the bytes are written to
 * a temporary file, since an in-memory store has no URL ffmpeg can open.
 */
async function videoInput(store: ObjectStore, row: SourceVideoRow, dir: string): Promise<string> {
  if (store.modelUri) return store.publicUrl(row.storageKey);
  const file = join(dir, `source.${row.storageKey.split('.').pop() ?? 'mp4'}`);
  await writeFile(file, await store.get(row.storageKey));
  return file;
}

export function createVideoCaptionsHandlers(deps: VideoCaptionsHandlerDeps): Record<string, JobHandler> {
  return {
    [VIDEO_CAPTIONS]: async (job, log: Logger) => {
      const input = job.input as {
        sourceVideoId?: unknown;
        declaredSeconds?: unknown;
        languageCodes?: unknown;
        phrases?: unknown;
        creditsPerMinute?: unknown;
      };
      if (typeof input.sourceVideoId !== 'string') throw new Error('Job has no video');
      const languageCodes = Array.isArray(input.languageCodes) ? (input.languageCodes as string[]) : ['auto'];
      const phrases = Array.isArray(input.phrases) ? (input.phrases as string[]) : [];
      const creditsPerMinute = typeof input.creditsPerMinute === 'number' ? input.creditsPerMinute : 0;
      const declared = typeof input.declaredSeconds === 'number' ? input.declaredSeconds : 0;

      const charge = (seconds: number) => Math.max(1, Math.ceil(seconds / 60)) * creditsPerMinute;
      let describeCostInr = 0;
      const telemetry = (seconds: number) => ({
        actionClass: VIDEO_CAPTIONS,
        provider: deps.providerLabel,
        realisedCostInr: Number((deps.speechCostInr(deps.speech.key, seconds) + describeCostInr).toFixed(4)),
      });

      // Crash recovery: a retry after the track was saved settles without transcribing again.
      const [already] = await scoped(deps.db, job.workspaceId).select(captionTracks, {
        where: (t, op) => op.eq(t.jobId, job.id),
        limit: 1,
      });
      const video = await findSourceVideo(deps.db, job.workspaceId, input.sourceVideoId);
      if (!video || video.status !== 'uploaded') throw new Error('The video is no longer available');
      if (already) {
        const seconds = video.durationSeconds ?? declared;
        return { actual: { credits: Math.min(charge(seconds), job.creditsHeld), videoSeconds: 0 }, telemetry: telemetry(seconds) };
      }

      if (!(await ffmpegAvailable(deps.ffmpeg))) throw new Error('No renderer available to read the video');

      const dir = await mkdtemp(join(tmpdir(), 'cgp-captions-'));
      let uploadedAudioKey: string | undefined;
      try {
        const source = await videoInput(deps.store, video, dir);
        const probe = await probeVideo(deps.ffmpeg, source);
        await updateSourceVideo(deps.db, job.workspaceId, video.id, {
          durationSeconds: probe.durationSeconds,
          width: probe.width,
          height: probe.height,
          hasAudio: probe.hasAudio,
        });
        log.info({ videoId: video.id, ...probe }, 'source video probed');

        if (!probe.hasAudio) throw new Error('This video has no sound to caption');
        if (probe.durationSeconds > deps.speech.maxSeconds) {
          throw new Error(`Captions work on videos up to ${deps.speech.maxSeconds / 60} minutes`);
        }
        // The hold was priced on what the browser read; a longer file would cost more than held.
        if (charge(probe.durationSeconds) > job.creditsHeld) {
          throw new Error('The video is longer than it said; upload it again');
        }

        const audioFile = join(dir, 'speech.flac');
        await extractSpeechAudio(deps.ffmpeg, source, audioFile);
        const audioBytes = (await stat(audioFile)).size;

        let audio: { uri: string; mimeType: string } | { data: Uint8Array; mimeType: string };
        if (probe.durationSeconds <= INLINE_AUDIO_SECONDS && audioBytes <= INLINE_AUDIO_BYTES) {
          audio = { data: new Uint8Array(await readFile(audioFile)), mimeType: 'audio/flac' };
        } else if (deps.store.modelUri) {
          uploadedAudioKey = `${job.workspaceId}/source-videos/${video.id}-speech-${job.id}.flac`;
          await deps.store.put(uploadedAudioKey, new Uint8Array(await readFile(audioFile)), 'audio/flac');
          audio = { uri: deps.store.modelUri(uploadedAudioKey), mimeType: 'audio/flac' };
        } else {
          audio = { data: new Uint8Array(await readFile(audioFile)), mimeType: 'audio/flac' };
        }

        // The topic first: the model reads the video from storage itself, so nothing large
        // passes through the worker. Only where storage has a model address (not fake mode).
        let description: string | undefined;
        const videoUri = deps.store.modelUri?.(video.storageKey);
        if (deps.describer && videoUri) {
          try {
            const described = await deps.describer.generate({
              prompt: DESCRIBE_FOR_TRANSCRIPT,
              media: [{ uri: videoUri, mimeType: video.mimeType }],
              maxOutputTokens: 160,
              temperature: 0.2,
              reasoning: 'minimal',
            });
            description = described.text.trim() || undefined;
            describeCostInr = deps.textCostInr?.(deps.describer.key, described.usage) ?? 0;
            log.info({ videoId: video.id, description }, 'source video described');
          } catch (err) {
            log.warn({ err, videoId: video.id }, 'could not describe the video; transcribing without it');
          }
        }

        const heard = await deps.speech.transcribe({
          audio,
          durationSeconds: probe.durationSeconds,
          languageCodes,
          prompt: speechGuidance(description, phrases),
        });
        log.info(
          { videoId: video.id, words: heard.words.length, language: heard.languageCode, billed: heard.billedSeconds },
          'video transcribed',
        );
        if (heard.words.length === 0) throw new Error('No speech was heard in this video');

        const cues = cuesFromWords(heard.words, segmentOptionsFor(probe));
        await addCaptionTrack(deps.db, job.workspaceId, {
          sourceVideoId: video.id,
          origin: 'transcript',
          language: heard.languageCode ?? languageCodes[0] ?? null,
          words: heard.words,
          cues,
          jobId: job.id,
        });

        const seconds = heard.billedSeconds ?? probe.durationSeconds;
        return {
          actual: { credits: Math.min(charge(probe.durationSeconds), job.creditsHeld), videoSeconds: 0 },
          telemetry: telemetry(seconds),
        };
      } finally {
        if (uploadedAudioKey) await deps.store.remove?.(uploadedAudioKey).catch(() => undefined);
        await rm(dir, { recursive: true, force: true });
      }
    },

    [CAPTION_BURN]: async (job, log: Logger) => {
      const input = job.input as { sourceVideoId?: unknown; trackId?: unknown; style?: unknown };
      if (typeof input.sourceVideoId !== 'string' || typeof input.trackId !== 'string') {
        throw new Error('Job has no captions to burn');
      }
      const settled = {
        actual: { credits: 0, videoSeconds: 0 },
        telemetry: { actionClass: CAPTION_BURN, provider: 'ffmpeg', realisedCostInr: 0 },
      };
      const track = await findCaptionTrack(deps.db, job.workspaceId, input.trackId);
      const video = await findSourceVideo(deps.db, job.workspaceId, input.sourceVideoId);
      if (!track || !video || track.sourceVideoId !== video.id) throw new Error('The captions are no longer available');
      // Crash recovery: this job already rendered it.
      if (track.burnedKey && track.burnJobId === job.id) return settled;
      if (!(await ffmpegAvailable(deps.ffmpeg))) throw new Error('No renderer available to burn the captions');

      const dir = await mkdtemp(join(tmpdir(), 'cgp-burnsrc-'));
      try {
        const source = await videoInput(deps.store, video, dir);
        const probe =
          video.width && video.height && video.hasAudio !== null
            ? { width: video.width, height: video.height, hasAudio: video.hasAudio }
            : await probeVideo(deps.ffmpeg, source);
        // The editor's line breaks are kept for spaced scripts; Chinese is re-balanced by
        // buildAss itself, which breaks between characters for the real frame width.
        const segments = track.cues.map((cue) => ({
          text: hasCjk(cue.text) ? cue.text.replace(/\n/g, '') : cue.text,
          startSeconds: cue.startSeconds,
          endSeconds: cue.endSeconds,
        }));
        const style = CAPTION_STYLE_PRESETS[isCaptionStyleKey(input.style) ? input.style : 'classic'];
        const ass = buildAss(segments, { width: probe.width, height: probe.height }, style);
        const rendered = await burnCaptions(deps.ffmpeg, { input: source, ass, hasAudio: probe.hasAudio });
        const key = `${job.workspaceId}/source-videos/${video.id}/captioned-v${track.version}-${job.id}.mp4`;
        await deps.store.put(key, rendered.data, rendered.mimeType);
        await setCaptionTrackBurn(deps.db, job.workspaceId, track.id, { burnedKey: key });
        log.info({ videoId: video.id, version: track.version, bytes: rendered.data.byteLength }, 'captions burned in');
        return settled;
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
  };
}
