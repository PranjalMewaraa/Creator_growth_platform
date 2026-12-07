import type { NormalizedError } from '../errors';
import type { MediaBytes } from '../media';

export interface VideoRequest {
  prompt: string;
  negativePrompt?: string;
  aspectRatio: '9:16' | '16:9';
  durationSeconds: number;
  resolution: '720p' | '1080p';
  seed?: number;
  /**
   * The frame the clip begins on (WP38). With one, the model animates a picture that already
   * exists rather than imagining the scene again from the words; the storyboard the creator
   * approved becomes the thing that is filmed. Only models whose capability says
   * `acceptsStartImage` are given one.
   */
  startImage?: MediaBytes;
  /**
   * The frame the clip must end on: the model interpolates from `startImage` to this, so a
   * Storyboard scene can land exactly on the next scene's keyframe and the cut between them is
   * seamless. Only ever sent together with `startImage`, and only to models whose capability
   * says `acceptsEndImage`.
   */
  endImage?: MediaBytes;
  /**
   * Pictures the model should stay consistent with (WP63), the video-model equivalent of
   * `ImageRequest.references` — distinct from `startImage`, which is one literal first frame,
   * not a style or subject reference. Only models whose capability says
   * `acceptsReferenceImages` are given any.
   */
  references?: readonly MediaBytes[];
  /** Ask the model for its own sound (effects, ambience) where it can make it. Off unless set:
   *  native audio is billed at a higher rate, and most reels carry a voiceover instead. */
  generateAudio?: boolean;
}

export type GeneratedClip = MediaBytes & { durationSeconds: number; width: number; height: number };

/**
 * `failed` is the provider rejecting the operation, such as a content filter. A failed call
 * to poll itself, such as a network error, throws AdapterError instead.
 */
export type VideoPollResult =
  | { status: 'running' }
  | { status: 'done'; clip: GeneratedClip }
  | { status: 'failed'; error: NormalizedError };

/**
 * Video generation is a long running operation: submit once, then poll. Two providers sit
 * behind this interface, one live and one stubbed (FR-VD-17).
 */
export interface VideoAdapter {
  readonly key: string;
  submit(request: VideoRequest): Promise<{ operationId: string }>;
  poll(operationId: string): Promise<VideoPollResult>;
}
