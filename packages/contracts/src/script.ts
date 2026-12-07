import { z } from 'zod';
import type { LanguageCode } from './media';

/**
 * A script as parts rather than one blob of text (Phase 4, B1). The spoken words are what the
 * voice and the captions use; on-screen text and the visual cue are what a storyboard and an
 * editor use. `scriptText` joins the spoken parts back into the plain text every older reader
 * of a script output still expects.
 */

/** Over-long text is trimmed, never refused: a draft is not thrown away for one long line. */
const capped = (max: number) =>
  z
    .string()
    .trim()
    .transform((value) => value.slice(0, max));
const line = capped(600);
const spokenLine = z.string().trim().min(1).transform((value) => value.slice(0, 600));

export const scriptBeatSchema = z.object({
  /** The words said out loud. */
  spoken: spokenLine,
  /** Text burned on screen during the beat; empty when there is none. */
  onScreen: line.default(''),
  /** What is shown: a shot, a B-roll cue, a screen recording. */
  visual: line.default(''),
  /** How long the beat runs, as the writer planned it. Code measures it again from the words. */
  seconds: z
    .number()
    .transform((n) => Math.min(120, Math.max(0, n)))
    .default(0),
});

export const scriptDocSchema = z.object({
  title: line.default(''),
  /** The angle the script took, in a sentence. */
  angle: line.default(''),
  /** The structure it was written in, such as `problem-solution` or `list`. */
  structure: capped(40).default(''),
  hook: z.object({ spoken: spokenLine, onScreen: line.default('') }),
  beats: z
    .array(scriptBeatSchema)
    .min(1)
    .transform((beats) => beats.slice(0, 20)),
  cta: z.object({ spoken: spokenLine, onScreen: line.default('') }),
  /** A suggested post caption to publish the video with. */
  caption: capped(2200).default(''),
});

export type ScriptBeat = z.infer<typeof scriptBeatSchema>;
export type ScriptDoc = z.infer<typeof scriptDocSchema>;

/** The score card shown with every script (B2.6). Ratings are 1 to 10. */
export interface ScriptScore {
  hook: number;
  pacing: number;
  clarity: number;
  brandFit: number;
  /** One short line per rating that is not a 9 or 10: what would raise it. */
  notes: string[];
}

/** What code, not the model, measured on the finished script (B2.5). */
export interface ScriptChecks {
  language: LanguageCode;
  /** Words (English) or characters (Chinese) spoken. */
  spokenUnits: number;
  estimatedSeconds: number;
  /** The length asked for, when one was. */
  targetSeconds: number | null;
  /** Within the allowed range of the target, or true when there was no target. */
  fitsLength: boolean;
  /** Banned words still present after the automatic rewrite; empty when it is clean. */
  bannedFound: string[];
  /** How many automatic rewrites the hard checks needed. */
  fixes: number;
  /** Banned words the rewrites would not drop, removed by hand: read those lines again. */
  bannedStripped: string[];
}

/** What the writers' room tried on the way, kept so the editor can offer the alternatives. */
export interface ScriptRoomTrace {
  angles: Array<{ angle: string; why: string }>;
  hooks: Array<{ text: string; pattern: string; score: number; sayable: boolean }>;
  drafts: Array<{ structure: string; total: number }>;
  /** Which model wrote the final draft. */
  finalModel: string;
}

/** The structured part of a script output's metadata, beside its plain `text`. */
export interface ScriptOutput {
  script: ScriptDoc;
  score: ScriptScore | null;
  checks: ScriptChecks;
  room: ScriptRoomTrace;
}

/**
 * How fast each language is spoken, in the unit its length is counted in: English in words
 * (about 2.5 a second), Chinese in characters (about 4 a second). The same rates the compiler
 * budgets with (packages/orchestration/src/language.ts).
 */
export const SPOKEN_UNITS_PER_SECOND: Record<LanguageCode, number> = { en: 2.5, zh: 4 };

/** A script may run this much either side of the length asked for and still fit it. */
export const LENGTH_TOLERANCE = 0.15;

const HAN = /\p{Script=Han}/gu;

/** Words for English; Han characters plus any Latin words for Chinese. */
export function spokenUnits(text: string, language: LanguageCode): number {
  if (language === 'zh') {
    const han = text.match(HAN)?.length ?? 0;
    const latin = text.replace(HAN, ' ').match(/[A-Za-z0-9]+/g)?.length ?? 0;
    return han + latin;
  }
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

export function spokenSeconds(text: string, language: LanguageCode): number {
  return Math.round(spokenUnits(text, language) / SPOKEN_UNITS_PER_SECOND[language]);
}

/** The spoken parts in order: hook, each beat, the call to action. */
export function spokenLines(doc: ScriptDoc): string[] {
  return [doc.hook.spoken, ...doc.beats.map((beat) => beat.spoken), doc.cta.spoken];
}

/** The plain script, one paragraph per part: what older readers of `metadata.text` expect. */
export function scriptText(doc: ScriptDoc): string {
  return spokenLines(doc).join('\n\n');
}

export function fitsLength(seconds: number, target: number | null): boolean {
  if (!target) return true;
  return seconds >= target * (1 - LENGTH_TOLERANCE) && seconds <= target * (1 + LENGTH_TOLERANCE);
}

function escape(word: string): string {
  return word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Which banned words appear in a text. Whole words, case ignored, for words written in Latin
 * script; a plain substring for anything else, since Chinese has no word boundaries to match.
 */
export function findBannedWords(text: string, banned: readonly string[]): string[] {
  const found: string[] = [];
  for (const raw of banned) {
    const word = raw.trim();
    if (!word) continue;
    const latin = /^[\p{Script=Latin}\d\s'-]+$/u.test(word);
    const hit = latin
      ? new RegExp(`(^|[^\\p{L}\\p{N}])${escape(word)}(?=$|[^\\p{L}\\p{N}])`, 'iu').test(text)
      : text.toLowerCase().includes(word.toLowerCase());
    if (hit) found.push(word);
  }
  return found;
}

/** Every text a viewer reads or hears, so a banned word cannot hide in on-screen text. */
export function scriptTexts(doc: ScriptDoc): string[] {
  return [
    doc.title,
    doc.hook.spoken,
    doc.hook.onScreen,
    ...doc.beats.flatMap((beat) => [beat.spoken, beat.onScreen]),
    doc.cta.spoken,
    doc.cta.onScreen,
    doc.caption,
  ];
}

/** Measures a finished script the way the hard checks do. */
export function checkScript(
  doc: ScriptDoc,
  options: { language: LanguageCode; targetSeconds: number | null; banned: readonly string[] },
): Omit<ScriptChecks, 'fixes' | 'bannedStripped'> {
  const spoken = spokenLines(doc).join(' ');
  const units = spokenUnits(spoken, options.language);
  const seconds = Math.round(units / SPOKEN_UNITS_PER_SECOND[options.language]);
  return {
    language: options.language,
    spokenUnits: units,
    estimatedSeconds: seconds,
    targetSeconds: options.targetSeconds,
    fitsLength: fitsLength(seconds, options.targetSeconds),
    bannedFound: findBannedWords(scriptTexts(doc).join('\n'), options.banned),
  };
}

/** The script models a creator can pick (B3), cheapest first. */
export const SCRIPT_MODELS = ['gemini-flash-lite', 'gemini-3.5-flash', 'gemini-3.1-pro'] as const;
export type ScriptModel = (typeof SCRIPT_MODELS)[number];
