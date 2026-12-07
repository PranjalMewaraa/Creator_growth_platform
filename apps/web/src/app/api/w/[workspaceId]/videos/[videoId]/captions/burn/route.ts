import { currentCorrelationId } from '@cgp/config';
import { startCaptionBurn } from '@cgp/core';
import { apiWorkspace, jsonBody, refusal } from '@/server/api';
import { withRequestContext } from '@/server/request-context';
import { getDb, getLogger, getQueues } from '@/server/runtime';
import { getProviders } from '@/server/providers';

type Context = { params: Promise<{ workspaceId: string; videoId: string }> };

/** Renders captions into the video: `{ trackId, style }`; the newest version and the classic
 *  look when left out. */
export const POST = withRequestContext(async (request: Request, { params }: Context) => {
  const { workspaceId, videoId } = await params;
  const access = await apiWorkspace(workspaceId);
  if (!access.ok) return access.response;
  const body = ((await jsonBody(request).catch(() => undefined)) ?? {}) as { trackId?: unknown; style?: unknown };
  const result = await startCaptionBurn(
    { db: getDb(), store: getProviders().store, queues: getQueues(), log: getLogger() },
    workspaceId,
    videoId,
    body.trackId,
    currentCorrelationId(),
    body.style,
  );
  if (!result.ok) return refusal(result);
  return Response.json({ job: result.job }, { status: 202 });
});
