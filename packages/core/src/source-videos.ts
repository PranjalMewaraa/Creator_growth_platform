import { randomUUID } from 'node:crypto';
import type { ObjectStore } from '@cgp/contracts';
import {
  createSourceVideo,
  findSourceVideo,
  listSourceVideos,
  markSourceVideo,
  type Database,
  type SourceVideoRow,
} from '@cgp/db';
import type { InputIssue } from './generators/registry';

/**
 * A creator's own video, for captioning or writing about (video captions, Phase 0). The bytes
 * never pass through the web server: it opens an upload session, the browser sends the file
 * straight to storage, then the server checks what actually arrived before anything uses it.
 */

/** Generous for a few minutes of phone video at 1080p; the length itself is checked by probe. */
export const MAX_SOURCE_VIDEO_BYTES = 500 * 1024 * 1024;

/** The containers ffmpeg reads and the platforms accept, by MIME type, with the stored extension. */
export const SOURCE_VIDEO_TYPES: Readonly<Record<string, string>> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

export interface SourceVideoView {
  id: string;
  fileName: string;
  mimeType: string;
  bytes: number;
  status: SourceVideoRow['status'];
  error: string | null;
  url: string;
  durationSeconds: number | null;
  createdAt: string;
}

type Deps = { db: Database; store: ObjectStore };

function view(store: ObjectStore, row: SourceVideoRow): SourceVideoView {
  return {
    id: row.id,
    fileName: row.fileName,
    mimeType: row.mimeType,
    bytes: row.bytes,
    status: row.status,
    error: row.error,
    url: store.publicUrl(row.storageKey),
    durationSeconds: row.durationSeconds,
    createdAt: row.createdAt.toISOString(),
  };
}

const sizeLimit = `Videos can be at most ${MAX_SOURCE_VIDEO_BYTES / 1024 / 1024} MB`;
const typeLimit = 'Only MP4, MOV and WebM videos are supported';

export type StartSourceVideoResult =
  | { ok: true; video: SourceVideoView; uploadUrl: string }
  | { ok: false; reason: 'invalid_input'; issues: InputIssue[] }
  | { ok: false; reason: 'direct_upload_unavailable' };

/** Checks what the browser says it will send, records it, and opens the upload session. */
export async function startSourceVideoUpload(
  deps: Deps,
  workspaceId: string,
  file: { fileName: string; mimeType: string; bytes: number; origin?: string },
): Promise<StartSourceVideoResult> {
  const invalid = (message: string): StartSourceVideoResult => ({
    ok: false,
    reason: 'invalid_input',
    issues: [{ path: 'file', message }],
  });
  const extension = SOURCE_VIDEO_TYPES[file.mimeType];
  if (!extension) return invalid(typeLimit);
  if (!Number.isInteger(file.bytes) || file.bytes <= 0) return invalid('The file is empty');
  if (file.bytes > MAX_SOURCE_VIDEO_BYTES) return invalid(sizeLimit);
  // Fake mode's in-memory store cannot take a browser upload; say so rather than half-work.
  if (!deps.store.startUpload) return { ok: false, reason: 'direct_upload_unavailable' };

  const storageKey = `${workspaceId}/source-videos/${randomUUID()}.${extension}`;
  const row = await createSourceVideo(deps.db, workspaceId, {
    storageKey,
    // Display only; the stored object is named by the key, never by what the user typed.
    fileName: file.fileName.trim().slice(0, 200) || `video.${extension}`,
    mimeType: file.mimeType,
    bytes: file.bytes,
  });
  const { uploadUrl } = await deps.store.startUpload(storageKey, {
    mimeType: file.mimeType,
    bytes: file.bytes,
    ...(file.origin ? { origin: file.origin } : {}),
  });
  return { ok: true, video: view(deps.store, row), uploadUrl };
}

export type FinishSourceVideoResult =
  | { ok: true; video: SourceVideoView }
  | { ok: false; reason: 'video_not_found' }
  | { ok: false; reason: 'not_uploaded' }
  | { ok: false; reason: 'invalid_input'; issues: InputIssue[]; video: SourceVideoView };

/**
 * Called once the browser's upload finishes. Trusts nothing the browser said: it reads what
 * storage actually holds, and an object that breaks a limit is deleted and the row rejected.
 */
export async function finishSourceVideoUpload(
  deps: Deps,
  workspaceId: string,
  videoId: string,
): Promise<FinishSourceVideoResult> {
  const row = await findSourceVideo(deps.db, workspaceId, videoId).catch(() => undefined);
  if (!row) return { ok: false, reason: 'video_not_found' };
  // Already settled either way: answer the same again, so a retried request is harmless.
  if (row.status === 'uploaded') return { ok: true, video: view(deps.store, row) };
  if (row.status === 'rejected') {
    return {
      ok: false,
      reason: 'invalid_input',
      issues: [{ path: 'file', message: row.error ?? 'This upload was rejected' }],
      video: view(deps.store, row),
    };
  }

  const stored = await deps.store.stat?.(row.storageKey);
  if (!stored) return { ok: false, reason: 'not_uploaded' };

  // Storage reports the type the session was opened with; anything else was tampered with.
  const problem =
    stored.bytes > MAX_SOURCE_VIDEO_BYTES
      ? sizeLimit
      : stored.bytes !== row.bytes
        ? 'The upload did not finish; try again'
        : !SOURCE_VIDEO_TYPES[stored.mimeType]
          ? typeLimit
          : undefined;
  if (problem) {
    await deps.store.remove?.(row.storageKey);
    await markSourceVideo(deps.db, workspaceId, row.id, { status: 'rejected', error: problem });
    return {
      ok: false,
      reason: 'invalid_input',
      issues: [{ path: 'file', message: problem }],
      video: view(deps.store, { ...row, status: 'rejected', error: problem }),
    };
  }

  await markSourceVideo(deps.db, workspaceId, row.id, {
    status: 'uploaded',
    bytes: stored.bytes,
    mimeType: stored.mimeType,
  });
  return {
    ok: true,
    video: view(deps.store, { ...row, status: 'uploaded', bytes: stored.bytes }),
  };
}

/** The workspace's uploaded videos, newest first. */
export async function sourceVideos(deps: Deps, workspaceId: string): Promise<SourceVideoView[]> {
  const rows = await listSourceVideos(deps.db, workspaceId);
  return rows.map((row) => view(deps.store, row));
}

/** What a model reads the video from: storage's own URI when it has one, else the bytes. */
export async function sourceVideoMedia(
  deps: Deps,
  row: Pick<SourceVideoRow, 'storageKey' | 'mimeType'>,
): Promise<{ uri: string; mimeType: string } | { data: Uint8Array; mimeType: string }> {
  const uri = deps.store.modelUri?.(row.storageKey);
  return uri
    ? { uri, mimeType: row.mimeType }
    : { data: await deps.store.get(row.storageKey), mimeType: row.mimeType };
}
