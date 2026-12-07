import { finishSourceVideoUpload } from '@cgp/core';
import { apiWorkspace, refusal } from '@/server/api';
import { withRequestContext } from '@/server/request-context';
import { getDb } from '@/server/runtime';
import { getProviders } from '@/server/providers';

type Context = { params: Promise<{ workspaceId: string; videoId: string }> };

/**
 * The browser's upload finished: check what actually arrived in storage. 409 `not_uploaded`
 * means storage has nothing yet (send the bytes, then call again); safe to repeat.
 */
export const POST = withRequestContext(async (_request: Request, { params }: Context) => {
  const { workspaceId, videoId } = await params;
  const access = await apiWorkspace(workspaceId);
  if (!access.ok) return access.response;

  const result = await finishSourceVideoUpload(
    { db: getDb(), store: getProviders().store },
    workspaceId,
    videoId,
  );
  if (!result.ok) return refusal(result);
  return Response.json({ video: result.video });
});
