import { addScene, clearStoryboardScenes, findStoryboard, setBoardScript } from '@cgp/db';
import { apiError, apiWorkspace, jsonBody } from '@/server/api';
import { withRequestContext } from '@/server/request-context';
import { getDb, getLogger } from '@/server/runtime';
import { getProviders } from '@/server/providers';

type Context = { params: Promise<{ workspaceId: string; storyboardId: string }> };

interface ScriptToScenesBody {
  script: string;
  replaceExisting?: boolean;
}

function parseScenesFromScriptFallback(script: string): string[] {
  const text = script.trim();
  // Check for explicit Scene/Shot markers
  const sceneRegex = /(?:^|\n)(?:Scene\s*\d+|Shot\s*\d+|Beat\s*\d+|\d+\.)\s*[:\-\.]?\s*([\s\S]*?)(?=(?:\n(?:Scene\s*\d+|Shot\s*\d+|Beat\s*\d+|\d+\.)\s*[:\-\.]?)|$)/gi;
  const matches: string[] = [];
  let match: RegExpExecArray | null;
  while ((match = sceneRegex.exec(text)) !== null) {
    const content = match[1]?.trim();
    if (content) matches.push(content);
  }
  if (matches.length >= 2) {
    return matches.slice(0, 10);
  }

  // Otherwise split by double line breaks
  const paragraphs = text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (paragraphs.length >= 2) {
    return paragraphs.slice(0, 8);
  }

  // Otherwise split by sentences (2-3 sentences per scene)
  const sentences = text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (sentences.length <= 2) {
    return [text];
  }
  const chunked: string[] = [];
  const chunkSize = Math.max(1, Math.ceil(sentences.length / 4));
  for (let i = 0; i < sentences.length; i += chunkSize) {
    chunked.push(sentences.slice(i, i + chunkSize).join(' '));
  }
  return chunked.slice(0, 6);
}

export const POST = withRequestContext(async (request: Request, { params }: Context) => {
  const { workspaceId, storyboardId } = await params;
  const access = await apiWorkspace(workspaceId);
  if (!access.ok) return access.response;

  const body = (await jsonBody(request).catch(() => ({}))) as ScriptToScenesBody | undefined;
  const script = body?.script?.trim();
  if (!script) {
    return apiError(422, 'invalid_input', {
      issues: [{ path: 'script', message: 'Provide a story script to break into scenes' }],
    });
  }

  const db = getDb();
  const board = await findStoryboard(db, workspaceId, storyboardId);
  if (!board) return apiError(404, 'storyboard_not_found');

  // Persist base script for cross-scene context
  await setBoardScript(db, workspaceId, storyboardId, script);

  let plannedScenes: string[] = [];
  const providers = getProviders();
  const textAdapter = providers.text?.['gemini-flash-lite'] ?? Object.values(providers.text ?? {})[0];

  if (textAdapter) {
    try {
      const res = await textAdapter.generate({
        system:
          'You are an expert film director and AI storyboard creator. Break the user screenplay or story outline into sequential shots/scenes for video generation (like Google Flow). Each scene must contain visual action, camera framing, subject movement, and continuity cues that flow from the prior shot. Output JSON with format: {"scenes": ["description of scene 1", "description of scene 2", ...]} with between 2 and 6 scenes.',
        prompt: script,
        format: 'json',
        maxOutputTokens: 2000,
      });
      const parsed = JSON.parse(res.text) as { scenes?: string[] | Array<{ prompt?: string; description?: string }> };
      if (Array.isArray(parsed.scenes)) {
        plannedScenes = parsed.scenes
          .map((item) => (typeof item === 'string' ? item : item.prompt || item.description || ''))
          .filter((s) => s.trim().length > 0);
      }
    } catch (err) {
      getLogger().warn({ err }, 'AI script scene planning failed, using fallback parser');
    }
  }

  if (plannedScenes.length === 0) {
    plannedScenes = parseScenesFromScriptFallback(script);
  }

  if (plannedScenes.length === 0) {
    plannedScenes = [script];
  }

  // Never throws away work: the existing scenes are replaced only when every one of them is
  // still empty (no prompt, no image, no clip, nothing filming). Otherwise the planned scenes
  // are added after them, and the response says so.
  const boardIsEmpty = board.scenes.every(
    (scene) =>
      !scene.prompt.trim() &&
      (scene.references?.length ?? 0) === 0 &&
      !scene.videoUrl &&
      !scene.jobId,
  );
  const replaced = (body?.replaceExisting ?? true) && boardIsEmpty;
  if (replaced) {
    await clearStoryboardScenes(db, workspaceId, storyboardId);
  }

  for (const scenePrompt of plannedScenes) {
    await addScene(db, workspaceId, storyboardId, { prompt: scenePrompt });
  }

  const updated = await findStoryboard(db, workspaceId, storyboardId);
  return Response.json({
    storyboard: updated,
    generatedScenesCount: plannedScenes.length,
    appended: !replaced && board.scenes.length > 0,
  });
});
