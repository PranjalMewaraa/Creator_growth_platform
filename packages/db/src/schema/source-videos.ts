import { sql } from 'drizzle-orm';
import { boolean, check, integer, pgTable, real, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id, updatedAt } from './columns';
import { workspaceId } from './tenancy';

/**
 * A creator's own video, uploaded to be captioned or written about (video captions, Phase 0).
 * The bytes go straight from the browser to storage; this row is what the app knows about
 * them. `uploading` until the browser finishes and the server checks what actually arrived;
 * `uploaded` once it passed; `rejected` (with the reason) if it broke a limit, in which case
 * the object is deleted. Length, frame size and sound are probed later, by the worker.
 */
export const sourceVideos = pgTable(
  'source_videos',
  {
    id: id(),
    workspaceId: workspaceId(),
    storageKey: text('storage_key').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    /** What the browser said it would send; checked against what storage actually holds. */
    bytes: integer('bytes').notNull(),
    status: text('status').notNull().default('uploading'),
    error: text('error'),
    durationSeconds: real('duration_seconds'),
    width: integer('width'),
    height: integer('height'),
    hasAudio: boolean('has_audio'),
    /** The transcription in flight or last run, so the page can follow it. */
    captionsJobId: uuid('captions_job_id'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('source_videos_storage_key').on(t.storageKey),
    check('source_videos_status', sql`${t.status} IN ('uploading', 'uploaded', 'rejected')`),
  ],
);
