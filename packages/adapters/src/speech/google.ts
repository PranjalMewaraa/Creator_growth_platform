import type { Logger } from '@cgp/config';
import {
  AdapterError,
  type SpeechAdapter,
  type SpeechRequest,
  type SpeechResult,
  type SpokenWord,
} from '@cgp/contracts';
import { createGoogleAuth } from '../google-auth';
import { categoryForStatus, normalizeError } from '../errors';

// Google Speech-to-Text V2 with Chirp 3 (video captions, Phase 1). Checked 2026-12-04:
// chirp_3 answers only on a regional endpoint (`us`, `eu`), never `global`; word offsets come
// back in Recognize and BatchRecognize; word confidence is not a real score, so it is not read;
// phrase-set hints with word offsets are refused (a bare 404), so guidance goes in the
// custom prompt instead, which accepts both; batch with word offsets takes up to 20 minutes.

/** Recognize (one request, one answer) takes up to a minute of audio; past that, batch. */
const SYNC_MAX_SECONDS = 55;
/** Recognize's inline limit is 10 MB; kept clear of it. */
const SYNC_MAX_BYTES = 9 * 1024 * 1024;
/** Batch with word timestamps on is limited to 20 minutes of audio. */
const MAX_SECONDS = 20 * 60;
/** Kept short: the guidance is a sentence of context and a list of names, not a document. */
const MAX_PROMPT_CHARS = 1000;
const POLL_MS = 3000;
/** Batch is asynchronous; a 20 minute file normally finishes in a few. Past this, give up. */
const BATCH_TIMEOUT_MS = 15 * 60_000;

export interface GoogleSpeechOptions {
  key: string;
  project: string;
  /** A multi-region chirp_3 is served in: `us` or `eu`. */
  location: string;
  model: string;
  log?: Logger;
  credentialsB64?: string;
  /** Tests pass a fetch that never leaves the machine, and auth that needs no login. */
  fetch?: typeof fetch;
  authHeaders?: (url: string) => Promise<ConstructorParameters<typeof Headers>[0]>;
  pollMs?: number;
}

interface WireWord {
  word?: string;
  startOffset?: string;
  endOffset?: string;
}
interface WireResult {
  alternatives?: Array<{ transcript?: string; words?: WireWord[] }>;
  languageCode?: string;
}
interface WireResults {
  results?: WireResult[];
  metadata?: { totalBilledDuration?: string };
}
interface WireOperation {
  name?: string;
  done?: boolean;
  error?: { code?: number; message?: string };
  response?: {
    results?: Record<
      string,
      {
        error?: { code?: number; message?: string };
        inlineResult?: { transcript?: WireResults };
        transcript?: WireResults;
      }
    >;
    totalBilledDuration?: string;
  };
}

/** A protobuf Duration as JSON: `"1.500s"`. Zero is left out of the JSON, hence the default. */
export function durationSeconds(value: string | undefined): number {
  if (!value) return 0;
  const seconds = Number.parseFloat(value.replace(/s$/, ''));
  return Number.isFinite(seconds) ? seconds : 0;
}

/** Every timed word across results, in order, from the top hypothesis of each. */
export function wordsFrom(results: WireResults | undefined): Omit<SpeechResult, 'billedSeconds'> {
  const words: SpokenWord[] = [];
  let languageCode: string | undefined;
  for (const result of results?.results ?? []) {
    const top = result.alternatives?.[0];
    if (!top?.words?.length) continue;
    languageCode ??= result.languageCode;
    for (const word of top.words) {
      const text = word.word?.trim();
      if (!text) continue;
      const startSeconds = durationSeconds(word.startOffset);
      const endSeconds = Math.max(startSeconds, durationSeconds(word.endOffset));
      words.push({ text, startSeconds, endSeconds });
    }
  }
  words.sort((a, b) => a.startSeconds - b.startSeconds);
  return { words, ...(languageCode ? { languageCode } : {}) };
}

export function createGoogleSpeech(options: GoogleSpeechOptions): SpeechAdapter {
  const doFetch = options.fetch ?? fetch;
  const host = `https://${options.location}-speech.googleapis.com/v2`;
  const recognizer = `projects/${options.project}/locations/${options.location}/recognizers/_`;
  const authHeaders =
    options.authHeaders ??
    (() => {
      const auth = createGoogleAuth(
        'https://www.googleapis.com/auth/cloud-platform',
        options.credentialsB64,
      );
      return async (url: string) => (await auth.getClient()).getRequestHeaders(url);
    })();

  async function call<T>(method: 'GET' | 'POST', url: string, body?: unknown, signal?: AbortSignal) {
    const headers = new Headers(await authHeaders(url));
    headers.set('x-goog-user-project', options.project);
    if (body !== undefined) headers.set('content-type', 'application/json');
    const response = await doFetch(url, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) {
      options.log?.warn({ provider: 'google-speech', status: response.status }, 'provider call failed');
      throw new AdapterError({
        code: `HTTP_${response.status}`,
        message: `google-speech request failed with HTTP ${response.status}`,
        category: categoryForStatus(response.status),
      });
    }
    return (await response.json()) as T;
  }

  function config(request: SpeechRequest) {
    const prompt = request.prompt?.trim().slice(0, MAX_PROMPT_CHARS);
    return {
      autoDecodingConfig: {},
      model: options.model,
      languageCodes: [...request.languageCodes],
      features: {
        enableWordTimeOffsets: true,
        enableAutomaticPunctuation: true,
        ...(prompt ? { customPromptConfig: { customPrompt: prompt } } : {}),
      },
    };
  }

  async function batch(request: SpeechRequest, uri: string): Promise<SpeechResult> {
    let operation = await call<WireOperation>(
      'POST',
      `${host}/${recognizer}:batchRecognize`,
      {
        config: config(request),
        files: [{ uri }],
        recognitionOutputConfig: { inlineResponseConfig: {} },
      },
      request.signal,
    );
    const deadline = Date.now() + BATCH_TIMEOUT_MS;
    while (!operation.done) {
      if (Date.now() > deadline) {
        throw new AdapterError({
          code: 'TIMEOUT',
          message: 'google-speech batch did not finish in time',
          category: 'retriable',
        });
      }
      await new Promise((resolve) => setTimeout(resolve, options.pollMs ?? POLL_MS));
      if (request.signal?.aborted) throw new Error('aborted');
      operation = await call<WireOperation>('GET', `${host}/${operation.name}`, undefined, request.signal);
    }
    const file = operation.response?.results?.[uri] ?? Object.values(operation.response?.results ?? {})[0];
    const failure = operation.error ?? file?.error;
    if (failure) {
      options.log?.warn({ provider: 'google-speech', code: failure.code }, 'batch recognition failed');
      throw new AdapterError({
        code: `RPC_${failure.code ?? 'UNKNOWN'}`,
        message: 'google-speech could not transcribe the audio',
        // 3 is INVALID_ARGUMENT: bad audio or config, which a retry will not change.
        category: failure.code === 3 ? 'terminal' : 'retriable',
      });
    }
    const transcript = file?.inlineResult?.transcript ?? file?.transcript;
    const billed = transcript?.metadata?.totalBilledDuration ?? operation.response?.totalBilledDuration;
    return { ...wordsFrom(transcript), ...(billed ? { billedSeconds: durationSeconds(billed) } : {}) };
  }

  return {
    key: options.key,
    maxSeconds: MAX_SECONDS,

    async transcribe(request) {
      if (request.durationSeconds > MAX_SECONDS) {
        throw new AdapterError({
          code: 'AUDIO_TOO_LONG',
          message: `google-speech times words for up to ${MAX_SECONDS / 60} minutes of audio`,
          category: 'terminal',
        });
      }
      try {
        const audio = request.audio;
        const inline = 'data' in audio && audio.data.byteLength <= SYNC_MAX_BYTES;
        if (request.durationSeconds <= SYNC_MAX_SECONDS && (inline || 'uri' in audio)) {
          const body = await call<WireResults>(
            'POST',
            `${host}/${recognizer}:recognize`,
            {
              config: config(request),
              ...('data' in audio
                ? { content: Buffer.from(audio.data).toString('base64') }
                : { uri: audio.uri }),
            },
            request.signal,
          );
          const billed = body.metadata?.totalBilledDuration;
          return { ...wordsFrom(body), ...(billed ? { billedSeconds: durationSeconds(billed) } : {}) };
        }
        if (!('uri' in audio)) {
          throw new AdapterError({
            code: 'NEEDS_URI',
            message: 'google-speech needs a storage URI for audio over a minute',
            category: 'terminal',
          });
        }
        return await batch(request, audio.uri);
      } catch (err) {
        throw normalizeError('google-speech', err, options.log, request.signal);
      }
    },
  };
}
