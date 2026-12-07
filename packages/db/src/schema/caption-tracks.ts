import { sql } from 'drizzle-orm';
import { check, integer, jsonb, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id } from './columns';
import { jobs } from './jobs';
import { sourceVideos } from './source-videos';
import { workspaceId } from './tenancy';

/** One timed word, as the recogniser heard it. */
export interface CaptionWord {
  text: string;
  startSeconds: number;
  endSeconds: number;
}

/** One caption on screen: lines joined by `\n`. */
export interface CaptionCueRow {
  startSeconds: number;
  endSeconds: number;
  text: string;
}

/**
 * Captions for a creator's uploaded video (video captions, Phase 1). Versioned and never
 * edited in place: the transcript is version 1, and every save in the editor is a new
 * version, so a creator can always go back. `words` keeps what was heard, so cues can be cut
 * again for another frame; `cues` is what is shown, exported and burned in.
 */
export const captionTracks = pgTable(
  'caption_tracks',
  {
    id: id(),
    workspaceId: workspaceId(),
    sourceVideoId: uuid('source_video_id')
      .notNull()
      .references(() => sourceVideos.id, { onDelete: 'cascade' }),
    version: integer('version').notNull(),
    /** `transcript` when made by speech to text, `edit` when saved by the creator. */
    origin: text('origin').notNull(),
    /** The language the speech was in, as the recogniser reported it. */
    language: text('language'),
    words: jsonb('words').$type<CaptionWord[]>().notNull().default(sql`'[]'::jsonb`),
    cues: jsonb('cues').$type<CaptionCueRow[]>().notNull(),
    jobId: uuid('job_id').references(() => jobs.id),
    /** The video with this version burned in, once rendered. */
    burnedKey: text('burned_key'),
    burnJobId: uuid('burn_job_id').references(() => jobs.id),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('caption_tracks_video_version').on(t.sourceVideoId, t.version),
    check('caption_tracks_origin', sql`${t.origin} IN ('transcript', 'edit')`),
  ],
);
