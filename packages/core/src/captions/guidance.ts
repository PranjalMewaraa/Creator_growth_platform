/**
 * What the speech recogniser is told before it listens (video captions, Phase 1). Measured on
 * 2026-12-04 with a Chinese reel: with word timings on, Chirp 3 misheard its opening words
 * (整个城市 as 劝成事) with no guidance, with a list of names, and with a generic instruction;
 * one sentence saying what the video shows made it word-perfect. So the clip is described
 * first, by a model that watches it, and the description leads the guidance.
 */

/** Asked of the model that watches the clip. Short, factual, and in the clip's own terms. */
export const DESCRIBE_FOR_TRANSCRIPT =
  'Describe this video in one or two sentences for someone who will transcribe its speech: ' +
  'what is shown, what the speaker is talking about, and the language spoken. Name any ' +
  'products, brands, places or people that are shown or mentioned. Do not transcribe it. ' +
  'Under 50 words.';

/** The recogniser's guidance: the description, then the names the creator expects to be said. */
export function speechGuidance(description: string | undefined, phrases: readonly string[]): string | undefined {
  const parts = [
    description?.replace(/\s+/g, ' ').trim(),
    phrases.length ? `Names and terms that may be spoken: ${phrases.join(', ')}.` : undefined,
  ].filter((part): part is string => !!part);
  return parts.length ? parts.join(' ') : undefined;
}
