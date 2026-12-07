import type { Database } from './client';
import { scoped } from './scoped';
import { sourceVideos } from './schema';

export type SourceVideoRow = typeof sourceVideos.$inferSelect;

export async function createSourceVideo(
  db: Database,
  workspaceId: string,
  video: { storageKey: string; fileName: string; mimeType: string; bytes: number },
): Promise<SourceVideoRow> {
  const [row] = await scoped(db, workspaceId).insert(sourceVideos, video);
  if (!row) throw new Error('Source video insert returned no row');
  return row;
}

export async function findSourceVideo(
  db: Database,
  workspaceId: string,
  id: string,
): Promise<SourceVideoRow | undefined> {
  const [row] = await scoped(db, workspaceId).select(sourceVideos, {
    where: (t, op) => op.eq(t.id, id),
    limit: 1,
  });
  return row;
}

export async function listSourceVideos(
  db: Database,
  workspaceId: string,
): Promise<SourceVideoRow[]> {
  return scoped(db, workspaceId).select(sourceVideos, {
    where: (t, op) => op.eq(t.status, 'uploaded'),
    orderBy: (t, order) => order.desc(t.createdAt),
  });
}

export async function markSourceVideo(
  db: Database,
  workspaceId: string,
  id: string,
  change:
    | { status: 'uploaded'; bytes: number; mimeType: string }
    | { status: 'rejected'; error: string },
): Promise<void> {
  await scoped(db, workspaceId).update(
    sourceVideos,
    { ...change, updatedAt: new Date() },
    (t, op) => op.eq(t.id, id),
  );
}
