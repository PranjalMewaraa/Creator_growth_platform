import type { SpokenWord } from '@cgp/contracts';
import { balanceLines, hasCjk, textUnits } from '../render/cjk';

/**
 * Timed words into caption cues (video captions, Phase 1): the rules a careful subtitler
 * follows, so the transcript reads as captions rather than as a wall of text.
 *
 * - A cue holds at most two lines, measured in Chinese-character units (`textUnits`), so one
 *   rule serves English, Hindi and Chinese.
 * - A cue breaks at a pause, after a sentence ends, or before it would run too long or too
 *   wide; past most of its room it also breaks after a comma, so a clause stays together.
 * - Every cue stays up long enough to be read, without running into the next one, and a short
 *   gap between two cues is closed so captions do not flicker.
 */
export interface CaptionCue {
  startSeconds: number;
  endSeconds: number;
  /** Lines joined by `\n`. */
  text: string;
}

export interface SegmentOptions {
  /** Width of one line in Chinese-character units: 13 suits a 9:16 frame, 22 a 16:9 one. */
  maxUnitsPerLine: number;
  maxLines: number;
  maxSeconds: number;
  minSeconds: number;
  /** Silence longer than this starts a new cue. */
  pauseSeconds: number;
  /** Gaps shorter than this are closed by holding the earlier cue. */
  bridgeSeconds: number;
}

export const VERTICAL_SEGMENTS: SegmentOptions = {
  maxUnitsPerLine: 13,
  maxLines: 2,
  maxSeconds: 5,
  minSeconds: 0.8,
  pauseSeconds: 0.7,
  bridgeSeconds: 0.35,
};

export const LANDSCAPE_SEGMENTS: SegmentOptions = { ...VERTICAL_SEGMENTS, maxUnitsPerLine: 22, maxSeconds: 6 };

/** The options for a frame: portrait and square captions get the narrower line. */
export function segmentOptionsFor(frame: { width: number; height: number }): SegmentOptions {
  return frame.width > frame.height ? LANDSCAPE_SEGMENTS : VERTICAL_SEGMENTS;
}

const SENTENCE_END = /[.!?。！？…]["'”’)）」』]*$/u;
const CLAUSE_END = /[,;:，；：、—–]["'”’)）」』]*$/u;

/** Words into text: spaced for scripts with spaces, run together between Chinese characters. */
export function joinWords(words: readonly { text: string }[]): string {
  let out = '';
  for (const [i, word] of words.entries()) {
    const previous = words[i - 1]?.text ?? '';
    const tight = hasCjk(word.text.at(0) ?? '') || hasCjk(previous.at(-1) ?? '');
    out += i === 0 || tight ? word.text : ` ${word.text}`;
  }
  return out;
}

/** A cue's text, broken into balanced lines that each fit the width. */
export function layoutLines(text: string, maxUnitsPerLine: number): string {
  return balanceLines(text, maxUnitsPerLine).join('\n');
}

export function cuesFromWords(
  words: readonly SpokenWord[],
  options: SegmentOptions = VERTICAL_SEGMENTS,
): CaptionCue[] {
  const capacity = options.maxUnitsPerLine * options.maxLines;
  const groups: SpokenWord[][] = [];
  let group: SpokenWord[] = [];

  for (const word of words) {
    if (!word.text.trim()) continue;
    const previous = group.at(-1);
    if (previous) {
      const candidate = joinWords([...group, word]);
      const pause = word.startSeconds - previous.endSeconds;
      const used = textUnits(joinWords(group)) / capacity;
      // Width is checked on the lines as they will actually be laid out, not on a total: the
      // line breaker keeps words whole, so text that fits two lines' worth of units can still
      // need a third line.
      const breakHere =
        pause > options.pauseSeconds ||
        textUnits(candidate) > capacity ||
        balanceLines(candidate, options.maxUnitsPerLine).length > options.maxLines ||
        word.endSeconds - group[0]!.startSeconds > options.maxSeconds ||
        SENTENCE_END.test(previous.text) ||
        (CLAUSE_END.test(previous.text) && used > 0.6);
      if (breakHere) {
        groups.push(group);
        group = [];
      }
    }
    group.push(word);
  }
  if (group.length) groups.push(group);

  const cues = groups.map((g) => ({
    startSeconds: g[0]!.startSeconds,
    endSeconds: g.at(-1)!.endSeconds,
    text: layoutLines(joinWords(g), options.maxUnitsPerLine),
  }));

  // Timing: long enough to read, never over the next cue, and no flicker across small gaps.
  for (const [i, cue] of cues.entries()) {
    const next = cues[i + 1];
    const limit = next ? next.startSeconds : Number.POSITIVE_INFINITY;
    if (cue.endSeconds - cue.startSeconds < options.minSeconds) {
      cue.endSeconds = Math.min(cue.startSeconds + options.minSeconds, limit);
    }
    if (next && next.startSeconds - cue.endSeconds < options.bridgeSeconds) {
      cue.endSeconds = next.startSeconds;
    }
    cue.startSeconds = round(cue.startSeconds);
    cue.endSeconds = round(Math.max(cue.endSeconds, cue.startSeconds + 0.01));
  }
  return cues;
}

function round(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}
