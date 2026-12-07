/**
 * Speech to text, for captions on a creator's own uploaded video (video captions, Phase 1).
 * Invariant 13 still holds for what we generate: a reel we made is captioned from its own
 * script and voice. This is only for footage we did not write.
 */

/** One spoken word, timed against the start of the audio. */
export interface SpokenWord {
  text: string;
  startSeconds: number;
  endSeconds: number;
}

export interface SpeechRequest {
  /**
   * The audio: a storage URI the provider reads itself, or inline bytes for short clips. Mono
   * FLAC is what the worker sends; video containers are not accepted by every provider.
   */
  audio: { uri: string; mimeType: string } | { data: Uint8Array; mimeType: string };
  /** How long the audio runs, so the adapter can choose between a quick and a long call. */
  durationSeconds: number;
  /** BCP-47 codes the speech may be in, such as `en-IN` or `cmn-Hans-CN`; one or more. */
  languageCodes: readonly string[];
  /**
   * Plain-language guidance for the recogniser: what the video is about and the names that may
   * be spoken. Composed by the caller (invariant 4); adapters pass it on and never add to it.
   * Chirp 3's word-list hints cannot be combined with word timings (checked 2026-12-04), and a
   * description of the topic is what actually corrected mishearings, so this replaces them.
   */
  prompt?: string;
  signal?: AbortSignal;
}

export interface SpeechResult {
  words: SpokenWord[];
  /** The language the provider says it heard, when it says. */
  languageCode?: string;
  /** What the provider billed, in seconds, when it reports it. */
  billedSeconds?: number;
}

export interface SpeechAdapter {
  readonly key: string;
  /** The longest audio this adapter can time word by word, in seconds. */
  readonly maxSeconds: number;
  transcribe(request: SpeechRequest): Promise<SpeechResult>;
}
