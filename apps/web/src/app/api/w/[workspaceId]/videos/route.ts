import { sourceVideos, startSourceVideoUpload } from '@cgp/core';
import { apiError, apiWorkspace, jsonBody, refusal } from '@/server/api';
import { withRequestContext } from '@/server/request-context';
import { getDb, getEnv } from '@/server/runtime';
import { getProviders } from '@/server/providers';

type Context = { params: Promise<{ workspaceId: string }> };

/** The workspace's uploaded videos, newest first. */
export const GET = withRequestContext(async (_request: Request, { params }: Context) => {
  const { workspaceId } = await params;
  const access = await apiWorkspace(workspaceId);
  if (!access.ok) return access.response;
  const videos = await sourceVideos({ db: getDb(), store: getProviders().store }, workspaceId);
  return Response.json({ videos });
});

interface StartBody {
  fileName?: unknown;
  mimeType?: unknown;
  bytes?: unknown;
}

/**
 * Starts an upload: the body describes the file (no bytes), and the answer carries a one-off
 * `uploadUrl` the browser PUTs the file to, straight into storage. Then POST `/complete`.
 */
export const POST = withRequestContext(async (request: Request, { params }: Context) => {
  const { workspaceId } = await params;
  const access = await apiWorkspace(workspaceId);
  if (!access.ok) return access.response;

  const body = (await jsonBody(request).catch(() => undefined)) as StartBody | undefined;
  if (
    typeof body?.fileName !== 'string' ||
    typeof body.mimeType !== 'string' ||
    typeof body.bytes !== 'number'
  ) {
    return apiError(422, 'invalid_input', {
      issues: [{ path: 'file', message: 'Send the file name, type and size' }],
    });
  }

  const result = await startSourceVideoUpload(
    { db: getDb(), store: getProviders().store },
    workspaceId,
    {
      fileName: body.fileName,
      mimeType: body.mimeType,
      bytes: body.bytes,
      // The page the upload comes from, so storage's CORS rules let the browser's PUT through.
      origin: request.headers.get('origin') ?? new URL(getEnv().APP_URL).origin,
    },
  );
  if (!result.ok) return refusal(result);
  return Response.json({ video: result.video, uploadUrl: result.uploadUrl }, { status: 201 });
});
