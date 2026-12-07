import type { CompiledPrompt, OutputType } from './generator';
import type { LanguageCode } from './media';

/**
 * Where a setting came from, highest precedence first (FR-PO-06, plan section 5). Resolved in
 * code, never delegated to the model: a higher source always wins a key a lower one also sets.
 * The brand kit counts as a workspace default, alongside the profile.
 */
export const PRECEDENCE = ['safety', 'platform', 'user', 'template', 'profile'] as const;

export type PrecedenceSource = (typeof PRECEDENCE)[number];

export type SettingValue = string | number | boolean | string[];

/** One source's value for one setting, before resolution. */
export interface Directive {
  key: string;
  value: SettingValue;
  source: PrecedenceSource;
}

/** The value that won, and what it beat, so the disclosure can say why. */
export interface ResolvedSetting {
  key: string;
  value: SettingValue;
  source: PrecedenceSource;
  overridden: Array<{ source: PrecedenceSource; value: SettingValue }>;
}

/**
 * A compiler profile's config, stored as a versioned row (changeable without a deploy).
 * Placeholders are `{{setting}}`; a line whose placeholders are all empty is dropped.
 */
export interface CompilerProfileConfig {
  /** Stage 1: the brief, assembled from resolved settings. */
  brief: string;
  /** Stage 3: one line per setting, appended under the requirements heading in this order. */
  requirements: Array<{ key: string; line: string }>;
  /** Stage 2: the rewrite pass. */
  rewrite: { system: string; maxOutputTokens: number };
  /** A text generator's own call: the compiled prompt is its user message. Absent for media. */
  generation?: {
    system: string;
    maxOutputTokens: number;
    temperature?: number;
    format?: 'text' | 'json';
  };
  /**
   * How a compiled prompt is broken into scenes, for the output types that have them. The
   * engine owns this, not the generator (invariant 4), and it is versioned config like the
   * rest: a fallback line is used when the model cannot be reached in time.
   */
  scenes?: {
    system: string;
    maxOutputTokens: number;
    /** Deterministic scene text when the planner fails. `{{n}}` and `{{of}}` are filled. */
    fallback: string;
  };
  /**
   * What is said over the scenes, for the output types that speak. One line per scene, which
   * is also one caption segment, so the voice times the captions (invariant 13).
   */
  voiceover?: {
    system: string;
    maxOutputTokens: number;
    /** Words a scene may carry, at the rate the compiler budgets speech. */
    wordsPerScene: number;
  };
  /**
   * The writers' room (Phase 4, B2): the steps a script goes through after it is compiled.
   * Every instruction a step sends is here, versioned with the profile, so no handler writes
   * prompt text of its own (invariant 4).
   */
  writersRoom?: WritersRoomConfig;
  /** Settings this output type always has, at template precedence. */
  defaults?: Record<string, SettingValue>;
}

export interface RoomStepConfig {
  system: string;
  maxOutputTokens: number;
  temperature?: number;
}

export interface WritersRoomConfig {
  /** Three angles on the brief. */
  angles: RoomStepConfig;
  /** About six hooks, each in a named pattern. */
  hooks: RoomStepConfig & { count: number; patterns: string[] };
  /** Rates each hook on specificity, curiosity and whether it can be said in three seconds. */
  hookScore: RoomStepConfig;
  /** Full drafts, each in a different structure picked from the list for the brief. */
  drafts: RoomStepConfig & { structures: string[]; count: number };
  /** The judge: rates a draft for the score card, and picks between drafts. */
  judge: RoomStepConfig;
  /** The critique and rewrite against the retention checklist, on the chosen model. */
  rewrite: RoomStepConfig & { checklist: string[] };
  /** A targeted rewrite when the hard checks fail: too long, too short, a banned word. */
  fix: RoomStepConfig & { maxAttempts: number };
}

/** The heading that separates the brief from the enforced requirements. */
export const REQUIREMENTS_HEADING = 'Requirements:';

/** A compiled prompt as the disclosure shows it: the artifact plus how it was resolved. */
export interface CompiledPromptView extends CompiledPrompt {
  outputType: OutputType;
  parentId: string | null;
  language: LanguageCode;
  settings: ResolvedSetting[];
  createdAt: string;
}
