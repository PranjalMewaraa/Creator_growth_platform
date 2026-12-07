import type { Logger } from '@cgp/config';
import {
  checkScript,
  findBannedWords,
  scriptDocSchema,
  SPOKEN_UNITS_PER_SECOND,
  LENGTH_TOLERANCE,
  spokenUnits,
  type LanguageCode,
  type RoomStepConfig,
  type ScriptChecks,
  type ScriptDoc,
  type ScriptRoomTrace,
  type ScriptScore,
  type TextAdapter,
  type TextRequest,
  type TokenUsage,
  type WritersRoomConfig,
} from '@cgp/contracts';

/**
 * The writers' room (Phase 4, B2): a script written in steps rather than in one call. Cheap
 * steps (angles, hooks, scoring, drafts, the judge) run on the cheap model; the critique and
 * rewrite, and any fix the hard checks ask for, run on the model the creator picked.
 *
 * The engine owns every word sent (invariant 4): the instructions come from the versioned
 * profile, and the facts in each message (the brief, the drafts, the numbers) are put
 * together here. The handler only runs this and stores what it returns.
 *
 * What degrades and what does not: angles, hooks and the score card are help, so a failure
 * there is logged and the room carries on without them. The drafts and the rewrite are the
 * script, so a provider error there is thrown for the job to retry, while a reply that is
 * not usable falls back to the step before it (a rewrite that cannot be read keeps the draft).
 */

export type RoomStageKey = 'angles' | 'hooks' | 'drafts' | 'rewrite' | 'checks' | 'score';

export interface RoomStage {
  key: RoomStageKey;
  status: 'working' | 'done' | 'failed';
  seconds?: number;
}

export interface WritersRoomRequest {
  /** The compiled prompt: the brief and its requirements, exactly as persisted. */
  prompt: string;
  config: WritersRoomConfig;
  language: LanguageCode;
  targetSeconds: number | null;
  banned: readonly string[];
  cheap: TextAdapter;
  /** The model the creator picked, for the rewrite and fixes. May be the cheap one. */
  final: TextAdapter;
  onStage?: (stage: RoomStage) => void;
  log?: Logger;
  signal?: AbortSignal;
}

export interface RoomCall {
  adapter: string;
  usage: TokenUsage;
}

export interface WritersRoomResult {
  script: ScriptDoc;
  score: ScriptScore | null;
  checks: ScriptChecks;
  room: ScriptRoomTrace;
  /** Every provider call, for the realised cost. */
  calls: RoomCall[];
}

export class RoomError extends Error {
  constructor(readonly reason: 'drafts_unusable') {
    super(`Writers' room failed: ${reason}`);
    this.name = 'RoomError';
  }
}

/** Generous per call, since a final draft on a reasoning model can take a while. */
export const ROOM_STEP_BUDGET_MS = 90_000;

const str = { type: 'string' } as const;
const part = {
  type: 'object',
  properties: { spoken: str, onScreen: str },
  required: ['spoken', 'onScreen'],
} as const;

/** The script's shape, held by constrained decoding so a reply cannot drift from it. */
export const SCRIPT_JSON_SCHEMA = {
  type: 'object',
  properties: {
    title: str,
    angle: str,
    structure: str,
    hook: part,
    beats: {
      type: 'array',
      minItems: 2,
      maxItems: 12,
      items: {
        type: 'object',
        properties: {
          spoken: str,
          onScreen: str,
          visual: str,
          seconds: { type: 'number', minimum: 1, maximum: 30 },
        },
        required: ['spoken', 'onScreen', 'visual', 'seconds'],
      },
    },
    cta: part,
    caption: str,
  },
  required: ['title', 'angle', 'structure', 'hook', 'beats', 'cta', 'caption'],
} as const;

const rating = { type: 'integer', minimum: 1, maximum: 10 } as const;

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function parseScript(value: unknown): ScriptDoc | undefined {
  const parsed = scriptDocSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

function clampRating(value: unknown): number {
  const n = typeof value === 'number' ? Math.round(value) : 0;
  return Math.min(10, Math.max(1, n || 1));
}

/** The length the script must land in, in the language's own unit, for the fix message. */
function unitRange(language: LanguageCode, target: number): { min: number; max: number } {
  const rate = SPOKEN_UNITS_PER_SECOND[language];
  return {
    min: Math.ceil(target * (1 - LENGTH_TOLERANCE) * rate),
    max: Math.floor(target * (1 + LENGTH_TOLERANCE) * rate),
  };
}

const UNIT_NAME: Record<LanguageCode, string> = { en: 'words', zh: 'Chinese characters' };

export async function runWritersRoom(request: WritersRoomRequest): Promise<WritersRoomResult> {
  const { config, language, targetSeconds, banned, log } = request;
  const calls: RoomCall[] = [];
  const since = (start: number) => Math.round((Date.now() - start) / 1000);

  async function ask(
    adapter: TextAdapter,
    step: RoomStepConfig,
    prompt: string,
    schema: Record<string, unknown>,
    reasoning?: TextRequest['reasoning'],
  ): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ROOM_STEP_BUDGET_MS);
    const onAbort = () => controller.abort();
    request.signal?.addEventListener('abort', onAbort);
    try {
      const result = await adapter.generate({
        prompt,
        system: step.system,
        maxOutputTokens: step.maxOutputTokens,
        ...(step.temperature === undefined ? {} : { temperature: step.temperature }),
        format: 'json',
        schema,
        ...(reasoning ? { reasoning } : {}),
        signal: controller.signal,
      });
      calls.push({ adapter: adapter.key, usage: result.usage });
      return parseJson(result.text);
    } finally {
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', onAbort);
    }
  }

  /** A help step: any failure is logged and answered with nothing. */
  async function help<T>(name: string, run: () => Promise<T>): Promise<T | undefined> {
    try {
      return await run();
    } catch (err) {
      log?.warn({ err, step: name }, "writers' room step skipped");
      return undefined;
    }
  }

  const stage = (key: RoomStageKey, status: RoomStage['status'], start?: number) =>
    request.onStage?.({
      key,
      status,
      ...(start !== undefined && status !== 'working' ? { seconds: since(start) } : {}),
    });

  const brief = request.prompt;

  // 1. Angles.
  let t = Date.now();
  stage('angles', 'working');
  const anglesReply = await help('angles', () =>
    ask(request.cheap, config.angles, `${brief}\n\nPropose three different angles for this script.`, {
      type: 'object',
      properties: {
        angles: {
          type: 'array',
          minItems: 3,
          maxItems: 3,
          items: { type: 'object', properties: { angle: str, why: str }, required: ['angle', 'why'] },
        },
      },
      required: ['angles'],
    }),
  );
  const angles = (((anglesReply as { angles?: unknown })?.angles ?? []) as unknown[])
    .map((a) => a as { angle?: unknown; why?: unknown })
    .filter((a) => typeof a.angle === 'string' && a.angle.trim())
    .map((a) => ({ angle: String(a.angle).trim(), why: typeof a.why === 'string' ? a.why.trim() : '' }))
    .slice(0, 3);
  stage('angles', 'done', t);

  // 2. Hooks, then their scores. Sayable is measured, not asked: three seconds of speech.
  t = Date.now();
  stage('hooks', 'working');
  const angleLines = angles.length
    ? `\n\nAngles to consider:\n${angles.map((a, i) => `${i + 1}. ${a.angle}`).join('\n')}`
    : '';
  const hooksReply = await help('hooks', () =>
    ask(
      request.cheap,
      config.hooks,
      `${brief}${angleLines}\n\nWrite ${config.hooks.count} opening hooks, one in each of these patterns: ${config.hooks.patterns.join(', ')}.`,
      {
        type: 'object',
        properties: {
          hooks: {
            type: 'array',
            minItems: 1,
            maxItems: config.hooks.count,
            items: { type: 'object', properties: { text: str, pattern: str }, required: ['text', 'pattern'] },
          },
        },
        required: ['hooks'],
      },
    ),
  );
  const rawHooks = (((hooksReply as { hooks?: unknown })?.hooks ?? []) as unknown[])
    .map((h) => h as { text?: unknown; pattern?: unknown })
    .filter((h) => typeof h.text === 'string' && h.text.trim())
    .map((h) => ({ text: String(h.text).trim(), pattern: typeof h.pattern === 'string' ? h.pattern : '' }));
  const sayableUnits = 3.5 * SPOKEN_UNITS_PER_SECOND[language];
  let hooks: ScriptRoomTrace['hooks'] = rawHooks.map((h) => ({
    ...h,
    score: 0,
    sayable: spokenUnits(h.text, language) <= sayableUnits,
  }));
  if (hooks.length > 1) {
    const scoreReply = await help('hookScore', () =>
      ask(
        request.cheap,
        config.hookScore,
        `${brief}\n\nRate each hook.\n${hooks.map((h, i) => `${i + 1}. ${h.text}`).join('\n')}`,
        {
          type: 'object',
          properties: {
            ratings: {
              type: 'array',
              minItems: hooks.length,
              maxItems: hooks.length,
              items: {
                type: 'object',
                properties: { index: { type: 'integer', minimum: 1 }, specificity: rating, curiosity: rating },
                required: ['index', 'specificity', 'curiosity'],
              },
            },
          },
          required: ['ratings'],
        },
      ),
    );
    const ratings = ((scoreReply as { ratings?: unknown })?.ratings ?? []) as Array<{
      index?: unknown;
      specificity?: unknown;
      curiosity?: unknown;
    }>;
    hooks = hooks.map((h, i) => {
      const r = ratings.find((x) => x.index === i + 1) ?? ratings[i];
      const base = r ? clampRating(r.specificity) + clampRating(r.curiosity) : 0;
      // A hook that cannot be said in three seconds is not a hook, however clever.
      return { ...h, score: h.sayable ? base : Math.floor(base / 2) };
    });
  }
  // A banned word in a hook rules it out before anything is built on it.
  const usable = hooks.filter((h) => findBannedWords(h.text, banned).length === 0);
  const best = [...usable].sort((a, b) => b.score - a.score || Number(b.sayable) - Number(a.sayable))[0];
  stage('hooks', 'done', t);

  // 3. Drafts, in different structures, on the cheap model; the judge picks one.
  t = Date.now();
  stage('drafts', 'working');
  const structures = pickStructures(config.drafts.structures, brief, config.drafts.count);
  const beats = targetSeconds ? Math.max(2, Math.round(targetSeconds / 6)) : 5;
  const hookLine = best ? `\n\nOpen with this hook, as written or very close to it: "${best.text}"` : '';
  const angleLine = angles[0] ? `\n\nPreferred angle: ${angles[0].angle}` : '';
  const draftsReply = await ask(
    request.cheap,
    config.drafts,
    `${brief}${angleLine}${hookLine}\n\nWrite ${structures.length} complete drafts, one in each structure: ${structures.join(', ')}. About ${beats} beats each.`,
    {
      type: 'object',
      properties: {
        drafts: {
          type: 'array',
          minItems: structures.length,
          maxItems: structures.length,
          items: SCRIPT_JSON_SCHEMA,
        },
      },
      required: ['drafts'],
    },
  );
  const drafts = (((draftsReply as { drafts?: unknown })?.drafts ?? []) as unknown[])
    .map(parseScript)
    .filter((d): d is ScriptDoc => d !== undefined);
  if (drafts.length === 0) {
    stage('drafts', 'failed', t);
    throw new RoomError('drafts_unusable');
  }

  const judgeSchema = {
    type: 'object',
    properties: {
      ratings: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          properties: {
            index: { type: 'integer', minimum: 1 },
            hook: rating,
            pacing: rating,
            clarity: rating,
            brandFit: rating,
            notes: { type: 'array', items: str },
          },
          required: ['index', 'hook', 'pacing', 'clarity', 'brandFit', 'notes'],
        },
      },
    },
    required: ['ratings'],
  };
  const judge = async (docs: ScriptDoc[]) => {
    const reply = await ask(
      request.cheap,
      config.judge,
      `${brief}\n\n${docs
        .map((d, i) => `Script ${i + 1}:\n${JSON.stringify(d)}`)
        .join('\n\n')}\n\nRate ${docs.length === 1 ? 'the script' : `each of the ${docs.length} scripts`}.`,
      judgeSchema,
    );
    return ((reply as { ratings?: unknown })?.ratings ?? []) as Array<Record<string, unknown>>;
  };
  const totals = drafts.map(() => 0);
  if (drafts.length > 1) {
    const ratings = (await help('judgeDrafts', () => judge(drafts))) ?? [];
    drafts.forEach((_, i) => {
      const r = ratings.find((x) => x.index === i + 1) ?? ratings[i];
      if (r) totals[i] = ['hook', 'pacing', 'clarity', 'brandFit'].reduce((s, k) => s + clampRating(r[k]), 0);
    });
  }
  const winner = totals.indexOf(Math.max(...totals));
  let script = drafts[winner] ?? drafts[0]!;
  stage('drafts', 'done', t);

  // 4. Critique and rewrite on the chosen model. A provider error is thrown; an unreadable
  //    reply keeps the draft, and the trace says which model the words came from.
  t = Date.now();
  stage('rewrite', 'working');
  let finalModel = request.cheap.key;
  const reasoning = request.final.key === request.cheap.key ? undefined : 'low';
  const rewriteReply = await ask(
    request.final,
    config.rewrite,
    `${brief}\n\nThe draft:\n${JSON.stringify(script)}\n\nCheck the draft against this list, then rewrite it so every point holds:\n${config.rewrite.checklist.map((c) => `- ${c}`).join('\n')}`,
    {
      type: 'object',
      properties: { critique: { type: 'array', items: str }, script: SCRIPT_JSON_SCHEMA },
      required: ['critique', 'script'],
    },
    reasoning,
  );
  const rewritten = parseScript((rewriteReply as { script?: unknown })?.script);
  if (rewritten) {
    script = rewritten;
    finalModel = request.final.key;
  } else {
    log?.warn({ adapter: request.final.key }, 'rewrite was not usable; keeping the draft');
  }
  stage('rewrite', 'done', t);

  // 5. Hard checks, in code. A failure gets a targeted rewrite, a few times at most.
  t = Date.now();
  stage('checks', 'working');
  const measure = (doc: ScriptDoc) => checkScript(doc, { language, targetSeconds, banned });
  let checked = measure(script);
  let fixes = 0;
  while ((!checked.fitsLength || checked.bannedFound.length > 0) && fixes < config.fix.maxAttempts) {
    fixes += 1;
    const problems: string[] = [];
    if (!checked.fitsLength && targetSeconds) {
      const range = unitRange(language, targetSeconds);
      problems.push(
        `It runs about ${checked.estimatedSeconds} seconds (${checked.spokenUnits} ${UNIT_NAME[language]} spoken). It must run ${targetSeconds} seconds: between ${range.min} and ${range.max} ${UNIT_NAME[language]} across the hook, the beats and the call to action together. ${checked.estimatedSeconds > targetSeconds ? 'Cut words; drop the weakest beat if you must.' : 'Add substance, not filler.'}`,
      );
    }
    if (checked.bannedFound.length > 0) {
      problems.push(
        `These words are banned and must not appear anywhere, including on-screen text, the title and the caption: ${checked.bannedFound.join(', ')}. Rewrite every line that used one.`,
      );
    }
    const fixReply = await ask(
      request.final,
      config.fix,
      `${brief}\n\nThe script:\n${JSON.stringify(script)}\n\nFix these problems and change nothing else:\n${problems.map((p) => `- ${p}`).join('\n')}`,
      SCRIPT_JSON_SCHEMA,
      reasoning,
    );
    const fixed = parseScript(fixReply);
    if (!fixed) break;
    script = fixed;
    checked = measure(script);
  }
  // A beat that only repeats the hook or the call to action is dropped (seen on Gemini 3.1
  // Pro: its first beat was the hook again, word for word), then the length is measured again.
  const deduped = dropRepeats(script);
  if (deduped !== script) {
    script = deduped;
    checked = measure(script);
  }
  // A banned word the model would not let go of is removed by hand, so the promise holds:
  // a banned word never reaches the creator. The checks say which lines to read again.
  let stripped: string[] = [];
  if (checked.bannedFound.length > 0) {
    stripped = checked.bannedFound;
    script = stripBanned(script, stripped);
    checked = measure(script);
  }
  stage('checks', 'done', t);

  // 6. The score card, by the judge.
  t = Date.now();
  stage('score', 'working');
  const [card] = (await help('score', () => judge([script]))) ?? [];
  const score: ScriptScore | null = card
    ? {
        hook: clampRating(card.hook),
        pacing: clampRating(card.pacing),
        clarity: clampRating(card.clarity),
        brandFit: clampRating(card.brandFit),
        notes: (Array.isArray(card.notes) ? card.notes : [])
          .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
          .slice(0, 4),
      }
    : null;
  stage('score', card ? 'done' : 'failed', t);

  return {
    script,
    score,
    checks: { ...checked, fixes, bannedStripped: stripped },
    room: {
      angles,
      hooks,
      drafts: drafts.map((d, i) => ({ structure: d.structure || structures[i] || '', total: totals[i] ?? 0 })),
      finalModel,
    },
    calls,
  };
}

const normal = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** The script without beats whose words are the hook's or the call to action's again. */
export function dropRepeats(doc: ScriptDoc): ScriptDoc {
  const taken = new Set([normal(doc.hook.spoken), normal(doc.cta.spoken)]);
  const beats = doc.beats.filter((beat) => {
    const key = normal(beat.spoken);
    if (taken.has(key)) return false;
    taken.add(key);
    return true;
  });
  // Never down to nothing: a script needs at least one beat.
  return beats.length === doc.beats.length || beats.length === 0 ? doc : { ...doc, beats };
}

/**
 * Which structures the drafts are written in: the same brief always gets the same pair, and
 * different briefs spread over the whole list rather than always opening on the first two.
 */
export function pickStructures(all: readonly string[], brief: string, count: number): string[] {
  if (all.length <= count) return [...all];
  let hash = 0;
  for (const ch of brief) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  const start = hash % all.length;
  return Array.from({ length: count }, (_, i) => all[(start + i) % all.length]!);
}

/** Removes each banned word from every text a viewer sees or hears, tidying the spaces left. */
export function stripBanned(doc: ScriptDoc, words: readonly string[]): ScriptDoc {
  const clean = (text: string) => {
    let out = text;
    for (const word of words) {
      const latin = /^[\p{Script=Latin}\d\s'-]+$/u.test(word);
      const pattern = latin
        ? new RegExp(`(^|[^\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}\\p{N}])`, 'giu')
        : new RegExp(word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
      out = out.replace(pattern, (_m, lead: string | undefined) => (latin ? (lead ?? '') : ''));
    }
    return out.replace(/[ \t]{2,}/g, ' ').replace(/\s+([,.!?;:])/g, '$1').trim();
  };
  // A spoken line that was nothing but a banned word keeps its text rather than going empty:
  // the checks still report it, and the creator sees which line to rewrite.
  const result: ScriptDoc = {
    ...doc,
    title: clean(doc.title),
    hook: { spoken: clean(doc.hook.spoken) || doc.hook.spoken, onScreen: clean(doc.hook.onScreen) },
    beats: doc.beats.map((b) => ({ ...b, spoken: clean(b.spoken) || b.spoken, onScreen: clean(b.onScreen) })),
    cta: { spoken: clean(doc.cta.spoken) || doc.cta.spoken, onScreen: clean(doc.cta.onScreen) },
    caption: clean(doc.caption),
  };
  return result;
}
