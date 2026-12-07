import { currentCorrelationId } from '@cgp/config';
import { saveCaptionEdit, startVideoCaptions, videoCaptions } from '@cgp/core';
import { apiWorkspace, jsonBody, refusal } from '@/server/api';
import { withRequestContext } from '@/server/request-context';
import { getDb, getLogger, getQueues } from '@/server/runtime';
import { getProviders } from '@/server/providers';

type Context = { params: Promise<{ workspaceId: string; videoId: string }> };

function version(request: Request): number | undefined {
  const raw = new URL(request.url).searchParams.get('version');
  const n = raw === null ? Number.NaN : Number(raw);
  return Number.isInteger(n) && n > 0 ? n : undefined;
}

/** The video with its newest captions (or `?version=n`), and every version there is. */
export const GET = withRequestContext(async (request: Request, { params }: Context) => {
  const { workspaceId, videoId } = await params;
  const access = await apiWorkspace(workspaceId);
  if (!access.ok) return access.response;
  const view = await videoCaptions(
    { db: getDb(), store: getProviders().store },
    workspaceId,
    videoId,
    version(request),
  );
  if ('ok' in view) return refusal(view);
  return Response.json(view);
});

/**
 * Transcribes the video: `{ language, durationSeconds, phrases }`, the length as the browser
 * read it from the file. Holds credits per started minute; answers 202 with the job to follow.
 */
export const POST = withRequestContext(async (request: Request, { params }: Context) => {
  const { workspaceId, videoId } = await params;
  const access = await apiWorkspace(workspaceId);
  if (!access.ok) return access.response;
  const body = ((await jsonBody(request).catch(() => undefined)) ?? {}) as Record<string, unknown>;
  const result = await startVideoCaptions(
    { db: getDb(), store: getProviders().store, queues: getQueues(), log: getLogger() },
    workspaceId,
    videoId,
    {
      language: body.language,
      durationSeconds: body.durationSeconds,
      phrases: body.phrases,
      correlationId: currentCorrelationId(),
    },
  );
  if (!result.ok) return refusal(result);
  return Response.json({ job: result.job, estimate: result.estimate }, { status: 202 });
});

/** Saves the editor's `{ cues }` as a new version; earlier versions are kept. */
export const PUT = withRequestContext(async (request: Request, { params }: Context) => {
  const { workspaceId, videoId } = await params;
  const access = await apiWorkspace(workspaceId);
  if (!access.ok) return access.response;
  const body = (await jsonBody(request).catch(() => undefined)) as { cues?: unknown } | undefined;
  const result = await saveCaptionEdit(
    { db: getDb(), store: getProviders().store },
    workspaceId,
    videoId,
    body?.cues,
  );
  if (!result.ok) return refusal(result);
  return Response.json({ track: result.track }, { status: 201 });
});
