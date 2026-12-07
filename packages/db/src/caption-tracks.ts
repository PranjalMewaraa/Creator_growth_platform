import type { Database } from './client';
import { scoped } from './scoped';
import { captionTracks, sourceVideos, type CaptionCueRow, type CaptionWord } from './schema';

export type CaptionTrackRow = typeof captionTracks.$inferSelect;

/** The newest version of a video's captions, or nothing before the first transcript. */
export async function latestCaptionTrack(
  db: Database,
  workspaceId: string,
  sourceVideoId: string,
): Promise<CaptionTrackRow | undefined> {
  const [row] = await scoped(db, workspaceId).select(captionTracks, {
    where: (t, op) => op.eq(t.sourceVideoId, sourceVideoId),
    orderBy: (t, order) => order.desc(t.version),
    limit: 1,
  });
  return row;
}

export async function findCaptionTrack(
  db: Database,
  workspaceId: string,
  id: string,
): Promise<CaptionTrackRow | undefined> {
  const [row] = await scoped(db, workspaceId).select(captionTracks, {
    where: (t, op) => op.eq(t.id, id),
    limit: 1,
  });
  return row;
}

/** Every version of a video's captions, newest first. */
export async function listCaptionTracks(
  db: Database,
  workspaceId: string,
  sourceVideoId: string,
): Promise<CaptionTrackRow[]> {
  return scoped(db, workspaceId).select(captionTracks, {
    where: (t, op) => op.eq(t.sourceVideoId, sourceVideoId),
    orderBy: (t, order) => order.desc(t.version),
  });
}

/**
 * Saves a new version on top of the newest. Two saves at once can pick the same number; the
 * unique index refuses the second, which then takes the next one.
 */
export async function addCaptionTrack(
  db: Database,
  workspaceId: string,
  track: {
    sourceVideoId: string;
    origin: 'transcript' | 'edit';
    language?: string | null;
    words: CaptionWord[];
    cues: CaptionCueRow[];
    jobId?: string | null;
  },
): Promise<CaptionTrackRow> {
  for (let attempt = 0; ; attempt++) {
    const latest = await latestCaptionTrack(db, workspaceId, track.sourceVideoId);
    try {
      const [row] = await scoped(db, workspaceId).insert(captionTracks, {
        ...track,
        version: (latest?.version ?? 0) + 1,
      });
      if (!row) throw new Error('Caption track insert returned no row');
      return row;
    } catch (err) {
      const code = (err as { code?: string; cause?: { code?: string } }).cause?.code ??
        (err as { code?: string }).code;
      if (code !== '23505' || attempt >= 2) throw err;
    }
  }
}

/** Records a burn-in starting (its job) or finishing (the rendered file). */
export async function setCaptionTrackBurn(
  db: Database,
  workspaceId: string,
  id: string,
  change: { burnJobId: string } | { burnedKey: string },
): Promise<void> {
  await scoped(db, workspaceId).update(captionTracks, change, (t, op) => op.eq(t.id, id));
}

/** What the worker learned about an upload, and which transcription is following it. */
export async function updateSourceVideo(
  db: Database,
  workspaceId: string,
  id: string,
  change: Partial<
    Pick<
      typeof sourceVideos.$inferInsert,
      'durationSeconds' | 'width' | 'height' | 'hasAudio' | 'captionsJobId'
    >
  >,
): Promise<void> {
  await scoped(db, workspaceId).update(
    sourceVideos,
    { ...change, updatedAt: new Date() },
    (t, op) => op.eq(t.id, id),
  );
}
