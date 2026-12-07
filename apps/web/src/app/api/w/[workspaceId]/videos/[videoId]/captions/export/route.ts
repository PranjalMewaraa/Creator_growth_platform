import { captionFile } from '@cgp/core';
import { apiError, apiWorkspace, refusal } from '@/server/api';
import { withRequestContext } from '@/server/request-context';
import { getDb } from '@/server/runtime';
import { getProviders } from '@/server/providers';

type Context = { params: Promise<{ workspaceId: string; videoId: string }> };

/** Downloads a version of the captions: `?format=srt|vtt`, and `&version=n` for an older one. */
export const GET = withRequestContext(async (request: Request, { params }: Context) => {
  const { workspaceId, videoId } = await params;
  const access = await apiWorkspace(workspaceId);
  if (!access.ok) return access.response;
  const search = new URL(request.url).searchParams;
  const format = search.get('format') ?? 'srt';
  if (format !== 'srt' && format !== 'vtt') {
    return apiError(422, 'invalid_input', { issues: [{ path: 'format', message: 'Use srt or vtt' }] });
  }
  const n = Number(search.get('version'));
  const file = await captionFile(
    { db: getDb(), store: getProviders().store },
    workspaceId,
    videoId,
    format,
    Number.isInteger(n) && n > 0 ? n : undefined,
  );
  if (!file.ok) return refusal(file);
  return new Response(file.body, {
    headers: {
      'content-type': file.contentType,
      'content-disposition': `attachment; filename="${file.fileName}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      'cache-control': 'no-store',
    },
  });
});
