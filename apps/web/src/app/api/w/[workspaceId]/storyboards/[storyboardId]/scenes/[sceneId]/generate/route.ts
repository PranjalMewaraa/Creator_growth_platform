import { currentCorrelationId } from '@cgp/config';
import { generators, startGeneration } from '@cgp/core';
import { findStoryboard, setSceneJob } from '@cgp/db';
import { apiError, apiWorkspace, jsonBody, refusal } from '@/server/api';
import { withRequestContext } from '@/server/request-context';
import { getDb, getLogger, getQueues } from '@/server/runtime';
import { getProviders } from '@/server/providers';
import { sceneIntentText, sceneVideoInput } from '../../../../scene-intent';

type Context = { params: Promise<{ workspaceId: string; storyboardId: string; sceneId: string }> };

export const POST = withRequestContext(async (request: Request, { params }: Context) => {
  const { workspaceId, storyboardId, sceneId } = await params;
  const access = await apiWorkspace(workspaceId);
  if (!access.ok) return access.response;

  const body = (await jsonBody(request).catch(() => ({}))) as {
    aspectRatio?: '16:9' | '9:16' | '1:1' | '4:5';
    targetDurationSeconds?: number;
    videoModel?: 'gemini-omni-1.1-flash' | 'veo-3.1-lite';
  } | undefined;

  const board = await findStoryboard(getDb(), workspaceId, storyboardId);
  if (!board) return apiError(404, 'storyboard_not_found');
  const scene = board.scenes.find((s) => s.id === sceneId);
  if (!scene) return apiError(404, 'scene_not_found');

  let prompt = scene.prompt.trim();
  if (!prompt) {
    if (scene.references && scene.references.length > 0) {
      prompt = 'Animate this keyframe with cinematic camera motion and realistic depth and movement.';
    } else {
      return apiError(422, 'invalid_input', {
        issues: [{ path: 'prompt', message: 'Write what happens in this scene or add a reference image' }],
      });
    }
  }

  const previousScene = board.scenes.find((s) => s.index === scene.index - 1);
  const nextScene = board.scenes.find((s) => s.index === scene.index + 1);
  const { anchor, endsOnNext, fields } = sceneVideoInput(scene, previousScene, {
    aspectRatio: body?.aspectRatio ?? '16:9',
    targetDurationSeconds: body?.targetDurationSeconds ?? 8,
    videoModel: body?.videoModel ?? 'gemini-omni-1.1-flash',
  }, nextScene);

  const providers = getProviders();
  const result = await startGeneration(
    {
      db: getDb(),
      queues: getQueues(),
      log: getLogger(),
      registry: generators,
      compile: { rewriters: providers.rewriters, log: getLogger(), rewriteBudgetMs: 6000 },
      moderation: providers.moderation,
    },
    {
      workspaceId,
      generatorKey: 'video',
      input: {
        intentText: sceneIntentText(board.baseScript, prompt, anchor, endsOnNext),
        targetPlatform: 'instagram',
        ...fields,
        // The scene's own sound (impacts, footsteps, ambience) instead of a TTS narration laid
        // over it — the model makes it in sync with what happens, which a narration can't.
        voiceover: false,
        generateAudio: true,
        storyboardSceneId: scene.id,
        // Skips the rewrite pass (WP72): it has no idea a reference image is attached and can
        // paraphrase the creator's own words into something that no longer matches it.
        refine: false,
        // And skips the workspace's own tone/pillars/goal/brand look (WP74): a Storyboard scene
        // is the creator's own exact direction, not a brief for the AI to blend with a brand
        // voice — that's what was quietly pulling "anime" and "bold and energetic" into scenes
        // that never asked for either.
        skipWorkspaceContext: true,
      },
      correlationId: currentCorrelationId(),
    },
  );
  if (!result.ok) return refusal(result);

  await setSceneJob(getDb(), workspaceId, sceneId, result.job.id);
  return Response.json({ job: result.job }, { status: 202 });
});
