import type { JobStage } from '@cgp/contracts';
import type { Redis } from 'ioredis';

// Streamed text travels over Redis pub/sub (D9): transport only, never the record. Status
// always comes from Postgres, and the finished text from the job's output.

export interface JobChannelOptions {
  /** Namespaces channels, as QueueOptions.prefix does for queues. */
  prefix?: string;
}

export function jobChannel(jobId: string, { prefix = 'cgp' }: JobChannelOptions = {}): string {
  return `${prefix}:job:${jobId}`;
}

/** Called by a handler as tokens arrive. Nobody listening is fine: the delta is simply dropped. */
export async function publishDelta(
  redis: Redis,
  jobId: string,
  text: string,
  options?: JobChannelOptions,
): Promise<void> {
  await redis.publish(jobChannel(jobId, options), JSON.stringify({ type: 'delta', text }));
}

/** How long a job's stages are kept for a reconnecting stream to replay. */
const STAGES_TTL_SECONDS = 3600;

const stagesKey = (jobId: string, options?: JobChannelOptions) => `${jobChannel(jobId, options)}:stages`;
const stagesOrderKey = (jobId: string, options?: JobChannelOptions) =>
  `${jobChannel(jobId, options)}:stage-order`;

/**
 * The same channel, carrying a step of work rather than a token of text (WP44). Each stage is
 * also kept, latest state per key, for an hour: the browser's stream closes every 55 seconds
 * and reconnects, and a stage published in that gap would otherwise be lost for good, leaving
 * a finished step showing as still working (seen on a Gemini 3.1 Pro script, Phase 4).
 */
export async function publishStage(
  redis: Redis,
  jobId: string,
  stage: JobStage,
  options?: JobChannelOptions,
): Promise<void> {
  const key = stagesKey(jobId, options);
  const order = stagesOrderKey(jobId, options);
  await redis
    .multi()
    .hset(key, stage.key, JSON.stringify(stage))
    // NX: a stage keeps the place it first appeared in, however often it updates.
    .zadd(order, 'NX', String(Date.now()), stage.key)
    .expire(key, STAGES_TTL_SECONDS)
    .expire(order, STAGES_TTL_SECONDS)
    .exec();
  await redis.publish(jobChannel(jobId, options), JSON.stringify({ type: 'stage', stage }));
}

/** A job's stages as last published, in the order they first appeared. */
export async function readStages(
  redis: Redis,
  jobId: string,
  options?: JobChannelOptions,
): Promise<JobStage[]> {
  const keys = await redis.zrange(stagesOrderKey(jobId, options), '0', '-1');
  if (keys.length === 0) return [];
  const values = await redis.hmget(stagesKey(jobId, options), ...keys);
  return values
    .filter((v): v is string => typeof v === 'string')
    .map((v) => JSON.parse(v) as JobStage);
}

/**
 * Listens for one job's deltas and stages on a connection of its own, since a subscribed
 * connection can do nothing else. Returns a function that unsubscribes and closes it.
 */
export async function subscribeDeltas(
  redis: Redis,
  jobId: string,
  onDelta: (text: string) => void,
  options?: JobChannelOptions,
  onStage?: (stage: JobStage) => void,
): Promise<() => Promise<void>> {
  const subscriber = redis.duplicate();
  const channel = jobChannel(jobId, options);
  subscriber.on('message', (from: string, message: string) => {
    if (from !== channel) return;
    const event = JSON.parse(message) as { type?: unknown; text?: unknown; stage?: unknown };
    if (event.type === 'delta' && typeof event.text === 'string') onDelta(event.text);
    if (event.type === 'stage' && event.stage) onStage?.(event.stage as JobStage);
  });
  await subscriber.subscribe(channel);
  // Subscribed first, then the kept stages, so nothing falls between the two; a stage that
  // arrives both ways is harmless, since the browser updates stages by key.
  if (onStage) {
    for (const stage of await readStages(redis, jobId, options).catch(() => [])) onStage(stage);
  }
  return async () => {
    await subscriber.unsubscribe(channel).catch(() => undefined);
    subscriber.disconnect();
  };
}
