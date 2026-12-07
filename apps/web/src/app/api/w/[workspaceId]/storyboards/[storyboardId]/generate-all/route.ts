import { currentCorrelationId } from '@cgp/config';
import { generators, startGeneration } from '@cgp/core';
import { findStoryboard, setSceneJob } from '@cgp/db';
import { apiError, apiWorkspace, jsonBody } from '@/server/api';
import { withRequestContext } from '@/server/request-context';
import { getDb, getLogger, getQueues } from '@/server/runtime';
import { getProviders } from '@/server/providers';
import { sceneIntentText, sceneVideoInput } from '../../scene-intent';

type Context = { params: Promise<{ workspaceId: string; storyboardId: string }> };

export const POST = withRequestContext(async (request: Request, { params }: Context) => {
  const { workspaceId, storyboardId } = await params;
  const access = await apiWorkspace(workspaceId);
  if (!access.ok) return access.response;

  const body = (await jsonBody(request).catch(() => ({}))) as {
    aspectRatio?: '16:9' | '9:16' | '1:1' | '4:5';
    targetDurationSeconds?: number;
    videoModel?: 'gemini-omni-1.1-flash' | 'veo-3.1-lite';
  } | undefined;

  const board = await findStoryboard(getDb(), workspaceId, storyboardId);
  if (!board) return apiError(404, 'storyboard_not_found');

  const pending = board.scenes.filter(
    (scene) =>
      scene.status !== 'complete' &&
      scene.status !== 'generating' &&
      (scene.prompt.trim() || (scene.references && scene.references.length > 0)),
  );

  const aspectRatio = body?.aspectRatio ?? '16:9';
  const targetDurationSeconds = body?.targetDurationSeconds ?? 8;
  const videoModel = body?.videoModel ?? 'gemini-omni-1.1-flash';

  const providers = getProviders();
  const deps = {
    db: getDb(),
    queues: getQueues(),
    log: getLogger(),
    registry: generators,
    compile: { rewriters: providers.rewriters, log: getLogger(), rewriteBudgetMs: 6000 },
    moderation: providers.moderation,
  };

  const started: string[] = [];
  const failed: Array<{ sceneId: string; reason: string }> = [];
  for (const scene of pending) {
    const previousScene = board.scenes.find((s) => s.index === scene.index - 1);
    const nextScene = board.scenes.find((s) => s.index === scene.index + 1);
    const { anchor, endsOnNext, fields } = sceneVideoInput(scene, previousScene, {
      aspectRatio,
      targetDurationSeconds,
      videoModel,
    }, nextScene);
    const prompt =
      scene.prompt.trim() ||
      'Animate this keyframe with cinematic camera motion and realistic depth and movement.';
    const result = await startGeneration(deps, {
      workspaceId,
      generatorKey: 'video',
      input: {
        intentText: sceneIntentText(board.baseScript, prompt, anchor, endsOnNext),
        targetPlatform: 'instagram',
        ...fields,
        voiceover: false,
        generateAudio: true,
        storyboardSceneId: scene.id,
        refine: false,
        skipWorkspaceContext: true,
      },
      correlationId: currentCorrelationId(),
    });
    if (result.ok) {
      await setSceneJob(getDb(), workspaceId, scene.id, result.job.id);
      started.push(scene.id);
    } else {
      failed.push({ sceneId: scene.id, reason: result.reason });
    }
  }

  return Response.json({ started, failed });
});
