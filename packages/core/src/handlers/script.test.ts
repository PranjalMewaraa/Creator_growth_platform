import { createFakeModeration, createTextAdapters } from '@cgp/adapters';
import { createLogger } from '@cgp/config';
import type { JobStage, QueuedJobData, ScriptOutput } from '@cgp/contracts';
import { costTelemetry, outputs, scoped, type Database } from '@cgp/db';
import {
  addTestProfile,
  createTestDatabase,
  createTestWorkspace,
  insertMeteringRates,
  METERING_RATES_V3,
  seedTestCatalog,
} from '@cgp/db/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { estimateGeneration, findJob, startGeneration } from '../generate';
import { generators } from '../generators/definitions';
import { processJob } from '../process';
import type { Queues } from '../queues';
import { jobOutputs } from '../studio';
import { createScriptHandler } from './script';

const log = createLogger({ service: 'test', level: 'silent' });

let db: Database;

beforeAll(async () => {
  db = await createTestDatabase();
  await insertMeteringRates(db, METERING_RATES_V3);
  await seedTestCatalog(db);
});

afterAll(async () => {
  await db.close();
});

const queues = (() => {
  const queue = { add: (_name: string, _data: QueuedJobData) => Promise.resolve() };
  return { inference: queue, render: queue, publish: queue } as unknown as Queues;
})();

async function workspace(credits = 100) {
  const id = await createTestWorkspace(db, { credits, videoSeconds: 0 });
  await addTestProfile(db, id, { prohibitedWords: ['fake'] });
  return id;
}

describe('script generation through the writers room', () => {
  it('prices each script model by its own rate', async () => {
    const price = async (scriptModel?: string) => {
      const r = await estimateGeneration(db, generators, 'script', {
        intentText: 'Cold brew at home',
        ...(scriptModel ? { scriptModel } : {}),
      });
      return r.ok ? r.estimate.credits : null;
    };
    expect(await price()).toBe(METERING_RATES_V3.credits.script);
    expect(await price('gemini-3.5-flash')).toBe(METERING_RATES_V3.credits.script_flash);
    expect(await price('gemini-3.1-pro')).toBe(METERING_RATES_V3.credits.script_pro);
    expect(await price('gpt-5')).toBeNull();
  });

  it('writes, checks and stores a structured script on the model picked', async () => {
    const workspaceId = await workspace();
    const adapters = createTextAdapters('fake');
    const stages: JobStage[] = [];
    const handlers = {
      script: createScriptHandler({
        db,
        registry: generators,
        adapters,
        moderation: createFakeModeration(),
        publishStage: (_jobId, stage) => {
          stages.push(stage);
          return Promise.resolve();
        },
        costInr: () => 0,
        providerLabel: 'fake',
      }),
    };

    const started = await startGeneration(
      { db, queues, log, registry: generators, compile: { rewriters: [] }, moderation: createFakeModeration() },
      {
        workspaceId,
        generatorKey: 'script',
        input: { intentText: 'Cold brew at home', durationSeconds: 30, scriptModel: 'gemini-3.5-flash' },
      },
    );
    if (!started.ok) throw new Error(started.reason);
    expect(await processJob({ db, handlers, log }, { jobId: started.job.id, correlationId: 'c' })).toBe(
      'settled',
    );

    const job = await findJob(db, workspaceId, started.job.id);
    expect(job).toMatchObject({ status: 'COMPLETE', settled: { credits: 18, videoSeconds: 0 } });

    const [output] = await scoped(db, workspaceId).select(outputs);
    const metadata = output?.metadata as ScriptOutput & { text: string; adapter: string };
    expect(metadata.script.beats.length).toBeGreaterThanOrEqual(2);
    expect(metadata.room.finalModel).toBe('gemini-3.5-flash');
    expect(metadata.adapter).toBe('gemini-3.5-flash');
    // The plain text is the spoken parts, so older readers of a script still work.
    expect(metadata.text.split('\n\n')).toHaveLength(metadata.script.beats.length + 2);
    // The fake writes "[fake] …" everywhere, and "fake" is banned in this workspace: the hard
    // checks asked twice, then removed it by hand.
    expect(metadata.checks.fixes).toBe(2);
    expect(metadata.checks.bannedStripped).toEqual(['fake']);
    expect(metadata.text.toLowerCase()).not.toContain('fake');
    expect(metadata.checks.targetSeconds).toBe(30);

    expect([...new Set(stages.map((s) => s.key))]).toEqual([
      'angles',
      'hooks',
      'drafts',
      'rewrite',
      'checks',
      'score',
    ]);
    expect(stages.every((s) => s.label.length > 0)).toBe(true);

    const [telemetry] = await scoped(db, workspaceId).select(costTelemetry);
    expect(telemetry).toMatchObject({ actionClass: 'script', provider: 'fake:gemini-3.5-flash' });

    const [shown] = await jobOutputs(db, workspaceId, started.job.id, { publicUrl: (k) => k });
    expect(shown?.script?.room.finalModel).toBe('gemini-3.5-flash');
  });
});
