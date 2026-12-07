/** A scene's own prompt, with the board's overall story folded in as context (WP70) — so Omni
 *  understands what the scene is part of, not just what happens in it alone. The creator still
 *  writes the scene's specific action; the base script never replaces it.
 *
 *  `anchor` says what picture, if any, is being sent along as a reference, so the model is told
 *  what it's for rather than treating it as loose style inspiration:
 *  - `'own'`: the creator's own uploaded keyframe for this exact scene — the strongest anchor,
 *    since it's the picture they chose this scene to be built from (WP72). Told to animate it
 *    as-is, not reinterpret it.
 *  - `'previous'`: the last frame of the scene before this one, carried forward for continuity
 *    (WP71) — used only when this scene has no keyframe of its own (see `sceneReferenceKeys`).
 *  - `undefined`: no reference image, filmed from the words alone. */
export function sceneIntentText(
  baseScript: string | null,
  scenePrompt: string,
  anchor?: 'own' | 'previous',
  endsOnNext = false,
): string {
  const story = baseScript?.trim();
  const withStory = story ? `Story: ${story}\n\nThis scene: ${scenePrompt.trim()}` : scenePrompt.trim();
  // Omni generates its own audio, but only for what it's told to — a collision needs its crash
  // named, not left for the model to infer from the picture alone (WP73).
  const base = [
    withStory,
    '',
    'Sound: give this scene real diegetic sound — impacts, footsteps, doors, wind, the room or',
    'street\'s own ambience — matching exactly what happens in it. Not music, and not narration.',
  ].join('\n');
  // The compiled prompt no longer carries the workspace's tone/pillars/goal/brand look under
  // this (WP74, `skipWorkspaceContext` on the generate call) — a Storyboard scene is the
  // creator's own exact direction, not a brief for the AI to blend with a brand voice.
  // With an end frame, the model is told the shot has somewhere to arrive, so the motion heads
  // there across the eight seconds instead of jumping to it at the last moment.
  const landing = endsOnNext
    ? [
        '',
        'Ending: the clip must finish exactly on the second picture, the keyframe of the scene that',
        'comes next. Move toward it naturally across the whole shot — the same art style, place and',
        'characters — so the last frame matches it and the cut into the next scene is seamless.',
      ]
    : [];
  if (anchor === 'own') {
    return [
      base,
      '',
      'Reference image: the attached picture is the exact keyframe this scene must be built from —',
      'not a style suggestion. This is an animation of that picture, not a live-action reimagining',
      'of it: keep its exact art style (the same flat illustration, cartoon or drawn look — never',
      'convert a cartoon or illustrated character into a photorealistic human or a real-world photo',
      'unless the picture already is one). Keep the same characters, their design and clothing, the',
      'setting, the composition and the framing exactly as shown. Animate it with the motion',
      'described above; do not redesign, restyle or reinterpret anything the picture already shows.',
      ...landing,
    ].join('\n');
  }
  if (anchor === 'previous') {
    return [
      base,
      '',
      'Continuity: the attached picture is the last frame of the scene right before this one. Keep',
      'the same art style (never switch a cartoon or illustrated look to a photorealistic one), the',
      'same place, the same people and their clothing, the same objects and the same light and',
      'colour as that picture, and continue the motion from where it left off.',
      ...landing,
    ].join('\n');
  }
  return base;
}

/** The reference keys to send with a scene's generation. A scene with its own uploaded keyframe
 *  (WP72) is anchored to that and only that — chaining in the previous scene's last frame too
 *  (WP71) would hand the model two different "starting pictures" to reconcile, which is what let
 *  the result drift from the creator's own image instead of building on it. The previous scene's
 *  last frame is only used as a stand-in anchor for a scene that has no keyframe of its own. */
export function sceneReferenceKeys(
  scene: { references: Array<{ key: string }> },
  previousScene: { lastFrameKey: string | null } | undefined,
): { keys: string[]; anchor?: 'own' | 'previous' } {
  if (scene.references.length > 0) {
    return { keys: scene.references.map((r) => r.key), anchor: 'own' };
  }
  if (previousScene?.lastFrameKey) {
    return { keys: [previousScene.lastFrameKey], anchor: 'previous' };
  }
  return { keys: [] };
}

/** The model a picture-anchored scene is filmed with. Omni only takes pictures as loose
 *  references it is free to reinterpret (a stick figure came back as a real person, then as
 *  anime); Veo takes one as the literal first frame and animates forward from it — the
 *  frames-to-video behaviour a storyboard actually needs. */
export const FRAME_MODEL = 'veo-3.1-lite' as const;

/** The generator input for a scene: with a picture, it is the clip's first frame on Veo (8s,
 *  16:9 or 9:16 — the only shapes Veo films); without one, the creator's chosen model as-is. */
export function sceneVideoInput(
  scene: { id: string; references: Array<{ key: string }> },
  previousScene: { lastFrameKey: string | null } | undefined,
  chosen: { aspectRatio: string; targetDurationSeconds: number; videoModel: string },
  nextScene?: { references: Array<{ key: string }> },
): { anchor?: 'own' | 'previous'; endsOnNext: boolean; fields: Record<string, unknown> } {
  const { keys, anchor } = sceneReferenceKeys(scene, previousScene);
  const startImageKey = keys[0];
  if (!startImageKey) {
    return {
      endsOnNext: false,
      fields: {
        aspectRatio: chosen.aspectRatio,
        targetDurationSeconds: chosen.targetDurationSeconds,
        videoModel: chosen.videoModel,
      },
    };
  }
  // End-frame transition: when the next scene has a keyframe of its own, this clip is filmed to
  // land on it (Veo interpolates first frame to last), so the two scenes meet on the same
  // picture. Only beside a start image — Veo takes an end frame only with one.
  const endImageKey = nextScene?.references[0]?.key;
  return {
    anchor,
    endsOnNext: Boolean(endImageKey),
    fields: {
      aspectRatio: chosen.aspectRatio === '9:16' ? '9:16' : '16:9',
      targetDurationSeconds: 8,
      videoModel: FRAME_MODEL,
      startImageKey,
      ...(endImageKey ? { endImageKey } : {}),
    },
  };
}
