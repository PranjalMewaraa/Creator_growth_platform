import { isAdapterError } from '@cgp/contracts';
import { describe, expect, it } from 'vitest';
import { createFakeSpeech } from '../fakes';
import { speechCostInr } from '../models';
import { createGoogleSpeech, durationSeconds, wordsFrom } from './google';

const words = {
  results: [
    {
      languageCode: 'en-in',
      alternatives: [
        {
          words: [
            { word: 'Hello', endOffset: '0.400s' },
            { word: 'world.', startOffset: '0.400s', endOffset: '0.900s' },
          ],
        },
      ],
    },
    { alternatives: [{ words: [{ word: 'Again', startOffset: '61.2s', endOffset: '61.5s' }] }] },
  ],
  metadata: { totalBilledDuration: '62s' },
};

type Call = { url: string; body?: unknown; method: string };

function fakeFetch(answers: unknown[], calls: Call[]): typeof fetch {
  return (async (url: string, init?: RequestInit) => {
    calls.push({
      url,
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const next = answers.shift();
    if (typeof next === 'number') return new Response('{}', { status: next });
    return new Response(JSON.stringify(next), { status: 200 });
  }) as typeof fetch;
}

function adapter(answers: unknown[], calls: Call[]) {
  return createGoogleSpeech({
    key: 'chirp-3',
    project: 'p',
    location: 'us',
    model: 'chirp_3',
    fetch: fakeFetch(answers, calls),
    authHeaders: async () => ({}),
    pollMs: 1,
  });
}

describe('google speech', () => {
  it('reads protobuf durations, including the omitted zero', () => {
    expect(durationSeconds('1.500s')).toBe(1.5);
    expect(durationSeconds(undefined)).toBe(0);
  });

  it('collects timed words from every result, in order', () => {
    const out = wordsFrom(words);
    expect(out.words.map((w) => w.text)).toEqual(['Hello', 'world.', 'Again']);
    expect(out.words[0]).toEqual({ text: 'Hello', startSeconds: 0, endSeconds: 0.4 });
    expect(out.languageCode).toBe('en-in');
  });

  it('sends a short clip inline to recognize on the regional endpoint, with its guidance', async () => {
    const calls: Call[] = [];
    const result = await adapter([words], calls).transcribe({
      audio: { data: new Uint8Array([1, 2, 3]), mimeType: 'audio/flac' },
      durationSeconds: 20,
      languageCodes: ['en-IN'],
      prompt: '  A baker kneads dough. Names that may be spoken: Lumex.  ',
    });
    expect(calls[0]!.url).toBe(
      'https://us-speech.googleapis.com/v2/projects/p/locations/us/recognizers/_:recognize',
    );
    const body = calls[0]!.body as Record<string, any>;
    expect(body.content).toBe('AQID');
    expect(body.config.model).toBe('chirp_3');
    expect(body.config.features.enableWordTimeOffsets).toBe(true);
    expect(body.config.features.customPromptConfig).toEqual({
      customPrompt: 'A baker kneads dough. Names that may be spoken: Lumex.',
    });
    // Word-list hints cannot be combined with word timings on chirp_3.
    expect(body.config.adaptation).toBeUndefined();
    expect(result.words).toHaveLength(3);
    expect(result.billedSeconds).toBe(62);
  });

  it('batches a long clip by URI and polls the operation until it is done', async () => {
    const calls: Call[] = [];
    const uri = 'gs://b/a.flac';
    const result = await adapter(
      [
        { name: 'projects/p/locations/us/operations/42', done: false },
        { name: 'projects/p/locations/us/operations/42', done: false },
        {
          name: 'projects/p/locations/us/operations/42',
          done: true,
          response: { results: { [uri]: { inlineResult: { transcript: words } } } },
        },
      ],
      calls,
    ).transcribe({
      audio: { uri, mimeType: 'audio/flac' },
      durationSeconds: 300,
      languageCodes: ['hi-IN'],
    });
    expect(calls[0]!.url).toContain(':batchRecognize');
    expect((calls[0]!.body as any).recognitionOutputConfig).toEqual({ inlineResponseConfig: {} });
    expect(calls[2]!.url).toBe('https://us-speech.googleapis.com/v2/projects/p/locations/us/operations/42');
    expect(result.words.map((w) => w.text)).toEqual(['Hello', 'world.', 'Again']);
  });

  it('refuses audio past the word-timing limit, and long inline audio, without calling', async () => {
    const calls: Call[] = [];
    const speech = adapter([], calls);
    const tooLong = await speech
      .transcribe({ audio: { uri: 'gs://b/x', mimeType: 'audio/flac' }, durationSeconds: 1300, languageCodes: ['en-IN'] })
      .catch((e: unknown) => e);
    expect(isAdapterError(tooLong) && tooLong.code).toBe('AUDIO_TOO_LONG');
    const inline = await speech
      .transcribe({ audio: { data: new Uint8Array(4), mimeType: 'audio/flac' }, durationSeconds: 120, languageCodes: ['en-IN'] })
      .catch((e: unknown) => e);
    expect(isAdapterError(inline) && inline.code).toBe('NEEDS_URI');
    expect(calls).toHaveLength(0);
  });

  it('turns a failed batch file into a terminal error for bad audio', async () => {
    const uri = 'gs://b/a.flac';
    const err = await adapter(
      [{ name: 'op', done: true, response: { results: { [uri]: { error: { code: 3 } } } } }],
      [],
    )
      .transcribe({ audio: { uri, mimeType: 'audio/flac' }, durationSeconds: 90, languageCodes: ['en-IN'] })
      .catch((e: unknown) => e);
    expect(isAdapterError(err) && err.category).toBe('terminal');
  });

  it('prices by the minute and fakes a transcript across the whole clip', async () => {
    expect(speechCostInr('chirp-3', 60)).toBeGreaterThan(0);
    const fake = await createFakeSpeech().transcribe({
      audio: { data: new Uint8Array(), mimeType: 'audio/flac' },
      durationSeconds: 10,
      languageCodes: ['en-IN'],
    });
    expect(fake.words.length).toBeGreaterThan(10);
    expect(fake.words.at(-1)!.endSeconds).toBeLessThanOrEqual(10);
  });
});
