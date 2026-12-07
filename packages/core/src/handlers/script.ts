import {
  scriptTexts,
  scriptText,
  type CompilerProfileConfig,
  type JobStage,
  type LanguageCode,
  type ModerationAdapter,
  type ScriptOutput,
  type TextAdapter,
  type TokenUsage,
} from '@cgp/contracts';
import { catalog, compilerProfiles, outputs, scoped, type Database } from '@cgp/db';
import {
  findCompiledPrompt,
  RoomError,
  runWritersRoom,
  settingValue,
  type RoomStage,
  type RoomStageKey,
} from '@cgp/orchestration';
import type { GeneratorRegistry } from '../generators/registry';
import { postCheckOutput } from '../moderation';
import { JobBlocked, type JobHandler } from '../process';

export interface ScriptHandlerDeps {
  db: Database;
  registry: GeneratorRegistry;
  /** By model key: the cheap model the generator names, and every pickable script model. */
  adapters: Readonly<Record<string, TextAdapter>>;
  moderation: ModerationAdapter;
  /** Tells the browser which step the room is on (WP44). Best effort. */
  publishStage?: (jobId: string, stage: JobStage) => Promise<void>;
  costInr: (adapterKey: string, usage: TokenUsage) => number;
  providerLabel: string;
  /**
   * The plain text handler, for a script compiled before the writers' room existed (a profile
   * version without `writersRoom`): it is generated the old way rather than failed.
   */
  legacy?: JobHandler;
}

/** The step names a creator reads. The web translates by `key`; this is the fallback. */
const STAGE_LABELS: Record<RoomStageKey, string> = {
  angles: 'Finding angles',
  hooks: 'Writing and scoring hooks',
  drafts: 'Writing two drafts',
  rewrite: 'Editing the best draft',
  checks: 'Checking length and banned words',
  score: 'Scoring the script',
};

function bannedWords(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((w): w is string => typeof w === 'string');
  if (typeof value === 'string') return value.split(',').map((w) => w.trim()).filter(Boolean);
  return [];
}

function sumUsage(calls: Array<{ usage: TokenUsage }>): TokenUsage {
  return calls.reduce(
    (total, { usage }) => ({
      inputTokens: total.inputTokens + usage.inputTokens,
      outputTokens: total.outputTokens + usage.outputTokens,
    }),
    { inputTokens: 0, outputTokens: 0 },
  );
}

/**
 * The script generator's handler (Phase 4). Runs the writers' room on the compiled prompt and
 * stores the structured script beside its plain text, so every older reader of a script
 * output (the composer, the voiceover, the storyboard) still reads `metadata.text`.
 */
export function createScriptHandler(deps: ScriptHandlerDeps): JobHandler {
  return async (job, log) => {
    const ws = scoped(deps.db, job.workspaceId);
    const settled = { actual: { credits: job.creditsHeld, videoSeconds: 0 } };
    const generator = deps.registry.get('script');
    if (!generator) throw new Error('No script generator');

    const [existing] = await ws.select(outputs, { where: (t, op) => op.eq(t.jobId, job.id) });
    if (existing) {
      log.info({ jobId: job.id }, 'output already stored, settling without a provider call');
      return {
        ...settled,
        telemetry: { actionClass: 'script', provider: deps.providerLabel, realisedCostInr: 0 },
      };
    }

    const input = job.input as { compiledPromptId?: unknown; scriptModel?: unknown };
    if (typeof input.compiledPromptId !== 'string') throw new Error('Job has no compiled prompt');
    const prompt = await findCompiledPrompt(deps.db, job.workspaceId, input.compiledPromptId);
    if (!prompt) throw new Error('Compiled prompt not found');

    const [profile] = await catalog(deps.db).select(compilerProfiles, {
      where: (t, op) =>
        op.and(
          op.eq(t.key, prompt.compilerProfileKey),
          op.eq(t.version, prompt.compilerProfileVersion),
        ),
      limit: 1,
    });
    const room = (profile?.config as CompilerProfileConfig | undefined)?.writersRoom;
    if (!room) {
      if (deps.legacy) return deps.legacy(job, log);
      throw new Error(`${prompt.compilerProfileKey} has no writers' room`);
    }

    const cheap = deps.adapters[generator.providerAdapter];
    if (!cheap) throw new Error(`No text adapter ${generator.providerAdapter}`);
    const finalKey = typeof input.scriptModel === 'string' ? input.scriptModel : cheap.key;
    const final = deps.adapters[finalKey];
    if (!final) throw new Error(`No text adapter ${finalKey}`);

    const duration = settingValue(prompt.settings, 'durationSeconds');
    const language: LanguageCode = prompt.language === 'zh' ? 'zh' : 'en';
    const say = (stage: RoomStage) =>
      void deps.publishStage?.(job.id, { ...stage, label: STAGE_LABELS[stage.key] }).catch(() => undefined);

    let result;
    try {
      result = await runWritersRoom({
        prompt: prompt.text,
        config: room,
        language,
        targetSeconds: typeof duration === 'number' ? duration : null,
        banned: bannedWords(settingValue(prompt.settings, 'prohibitedWords')),
        cheap,
        final,
        onStage: say,
        log,
      });
    } catch (err) {
      if (err instanceof RoomError) throw new Error(`The script could not be written (${err.reason})`);
      throw err;
    }

    const text = scriptText(result.script);
    // Everything a viewer reads or hears is checked, on-screen text and caption included.
    const blocked = await postCheckOutput(
      { db: deps.db, moderation: deps.moderation, log },
      job,
      { text: scriptTexts(result.script).filter(Boolean).join('\n') },
    );
    if (blocked) throw new JobBlocked(blocked);

    const usage = sumUsage(result.calls);
    const structured: ScriptOutput = {
      script: result.script,
      score: result.score,
      checks: result.checks,
      room: result.room,
    };
    await ws.insert(outputs, {
      jobId: job.id,
      kind: 'script',
      storageKey: `inline:${job.id}`,
      metadata: {
        text,
        ...structured,
        finishReason: 'stop',
        usage,
        adapter: result.room.finalModel,
      },
      compiledPromptId: prompt.id,
      templateId: prompt.templateId,
      brandKitVersion: prompt.brandKitVersion,
    });

    return {
      ...settled,
      telemetry: {
        actionClass: 'script',
        provider: `${deps.providerLabel}:${result.room.finalModel}`,
        realisedCostInr: result.calls.reduce((sum, c) => sum + deps.costInr(c.adapter, c.usage), 0),
        tokensIn: usage.inputTokens,
        tokensOut: usage.outputTokens,
      },
    };
  };
}
