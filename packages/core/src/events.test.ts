import { randomUUID } from 'node:crypto';
import { loadRootEnvFile } from '@cgp/config';
import { Redis } from 'ioredis';
import { afterAll, describe, expect, it } from 'vitest';
import { publishDelta, publishStage, readStages, subscribeDeltas } from './events';

// Needs a real Redis (REDIS_URL); skipped when none answers, as in CI.
loadRootEnvFile();
const redisUrl = process.env.REDIS_URL ?? 'redis://localhost:6379';
const redis = new Redis(redisUrl, {
  lazyConnect: true,
  connectTimeout: 1500,
  maxRetriesPerRequest: 0,
});
const redisUp = await redis
  .connect()
  .then(async () => (await redis.ping()) === 'PONG')
  .catch(() => false);

afterAll(() => {
  redis.disconnect();
});

describe.skipIf(!redisUp)('job deltas over pub/sub', () => {
  it('delivers deltas for one job only, in order, until unsubscribed', async () => {
    const prefix = `test-${randomUUID()}`;
    const received: string[] = [];
    const stop = await subscribeDeltas(redis, 'job-a', (t) => received.push(t), { prefix });

    await publishDelta(redis, 'job-b', 'other job', { prefix });
    await publishDelta(redis, 'job-a', 'Hello', { prefix });
    await publishDelta(redis, 'job-a', ' world', { prefix });
    await expect.poll(() => received.join('')).toBe('Hello world');

    await stop();
    await publishDelta(redis, 'job-a', '!', { prefix });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(received).toEqual(['Hello', ' world']);
  });

  it('replays the stages a reconnecting stream missed, in the order they began', async () => {
    const prefix = `test-${randomUUID()}`;
    await publishStage(redis, 'job-c', { key: 'angles', label: 'A', status: 'working' }, { prefix });
    await publishStage(redis, 'job-c', { key: 'hooks', label: 'H', status: 'working' }, { prefix });
    await publishStage(redis, 'job-c', { key: 'angles', label: 'A', status: 'done', seconds: 2 }, { prefix });
    expect((await readStages(redis, 'job-c', { prefix })).map((s) => [s.key, s.status])).toEqual([
      ['angles', 'done'],
      ['hooks', 'working'],
    ]);

    const seen: string[] = [];
    const stop = await subscribeDeltas(redis, 'job-c', () => undefined, { prefix }, (s) =>
      seen.push(`${s.key}:${s.status}`),
    );
    expect(seen).toEqual(['angles:done', 'hooks:working']);
    await stop();
    await redis.del(`${prefix}:job:job-c:stages`, `${prefix}:job:job-c:stage-order`);
  });
});
