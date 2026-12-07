import { AdapterError, type TextRequest } from '@cgp/contracts';

/**
 * For a text adapter that cannot look at media: refuses a request carrying any, so a caller
 * asking about a video never gets an answer written as if the video had been seen.
 */
export function refuseMedia(provider: string, request: TextRequest): void {
  if (!request.media?.length) return;
  throw new AdapterError({
    code: 'MEDIA_UNSUPPORTED',
    message: `${provider} does not take video, audio or image input`,
    category: 'terminal',
  });
}
