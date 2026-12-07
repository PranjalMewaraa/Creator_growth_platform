import type { CompilerProfileConfig, OutputType, WritersRoomConfig } from '@cgp/contracts';
import { and, eq } from 'drizzle-orm';
import type { Drizzle } from './client';
import { compilerProfiles, templates, templateVersions } from './schema';

// Catalog seed: compiler profiles and one default template per output type. Idempotent, so it
// runs on every seed, including against a database that already has demo data.
//
// Compiler profiles are immutable once seeded, because compiled prompts point at their
// versions (invariant 8). To change one, edit the config below and bump the version: the seed
// adds the new version and leaves the old ones for lineage. Compile always takes the newest.
//   v1  first seed
//   v2  context line names who is posting rather than an audience
//   v3  a template can set the angle, which is what makes one template differ from another
//   v4  video profiles say how a prompt is broken into scenes
//   v5  scenes and images are written as full shot specifications, not one line summaries
//   v6  video profiles say what is spoken over each scene
//   v7  (skipped in this history; versions are append-only)
//   v8  image, thumbnail and video briefs are written in one of eight visual styles chosen to
//       match the brief, as labelled cinematic sections rather than a shot-spec summary
//   v9  video asks for a target length in seconds, not a scene count: the planner decides how
//       many eight-second beats a free-flowing sequence needs
//   v10 the voiceover is told to match the emotional tone of what's happening in each scene,
//       not just summarise it in plain words — the old wording asked for a flat, conversational
//       read, which is what made every narration sound the same regardless of the content
//   v11 the video prompt now asks for sound explicitly — a labelled SOUND section alongside
//       LIGHT/TEXTURE/MOOD, naming the diegetic sound effects and ambience the scene should
//       carry (a collision has a crash, footsteps land, a street hums). Omni generates its own
//       audio from the prompt it is given, and the prompt never once mentioned sound before this
//   v13 scripts go through the writers' room (video captions plan, Phase 4): angles, scored
//       hooks, two drafts in different structures, a judge, a critique and rewrite against a
//       retention checklist, and targeted fixes when the hard checks fail. The steps'
//       instructions live here as `writersRoom`, so no handler writes prompt text
//   v14 the script rules say the hook is not repeated as a beat and no two beats say the same
//       thing (Gemini 3.1 Pro's first real script opened its beats with the hook again)
export const COMPILER_PROFILE_VERSION = 14;

/**
 * The visual styles a compiled image, thumbnail or video prompt can be written in (WP57). The
 * rewrite model picks exactly one, the one whose vocabulary fits the brief's own subject and
 * tone, rather than a creator choosing from a menu — "a duel on a rain-slicked bridge" should
 * land on Anime without being asked, "a product on a shelf" should not.
 */
const STYLE_VARIANTS = [
  'Cinematic Realism — live-action film look: natural lenses, practical light, true-to-life texture, understated colour grading.',
  'Anime & Stylized Animation — cel-shaded or hybrid 2D/3D anime: bold line art, exaggerated motion, trailing speed lines, vivid rim light.',
  'Chill Lifestyle — soft, warm, unhurried: diffused daylight, muted pastel tones, relaxed everyday settings.',
  'Tech & Sci-Fi — futuristic and high-tech: cool neon and chrome, volumetric haze, holographic or geometric detail.',
  'Artistic & Painterly — fine-art or illustrative: visible brushwork or hand-drawn texture, expressive colour, stylised proportion.',
  'Documentary Realism — candid and handheld: available light only, true-to-life colour, observational framing.',
  'Luxury Editorial — glossy and premium: studio-grade lighting, saturated jewel tones, immaculate styling.',
  'Vintage & Retro — period film stock: grain and halation, warm faded colour, era-specific wardrobe and props.',
].join('\n');

const STYLE_PICK = [
  "First, silently pick exactly ONE of these visual styles, whichever best fits the brief's own subject, angle and tone — never a style outside this list, and never explain the choice:",
  STYLE_VARIANTS,
  'Open with one line and nothing else on it: "[STYLE: <name>]", naming the style you picked.',
].join('\n');

const REWRITE_SYSTEM = [
  'You sharpen creative briefs for a content generator.',
  'Rewrite the brief so the intent is specific and concrete: name the angle, the audience and what the piece should make them feel or do.',
  'Keep every fact, name and number from the original. Do not invent claims, statistics or offers.',
  'Do not add formatting rules, lengths or requirements; those are added separately.',
  'Reply with the rewritten brief only, as plain prose, in under 120 words.',
].join(' ');

/** Set by a template (WP19). Templates without one lose the line, since empty lines drop. */
const ANGLE = 'Angle: {{angle}}';

const CONTEXT = [
  'Who is posting: {{creator}}.',
  'Content pillars: {{pillars}}.',
  'Current goal: {{goal}}.',
  'Brand tagline, for tone only: {{tagline}}.',
];

const COMMON_REQUIREMENTS = [
  { key: 'contentPolicy', line: '{{contentPolicy}}' },
  { key: 'language', line: 'Write in {{language}}.' },
  { key: 'tone', line: 'Tone: {{tone}}.' },
  { key: 'prohibitedWords', line: 'Never use these words: {{prohibitedWords}}.' },
];

const IMAGE_REQUIREMENTS = [
  { key: 'contentPolicy', line: '{{contentPolicy}}' },
  { key: 'noTextInImage', line: 'No text, letters, numbers, logos or watermarks anywhere.' },
  { key: 'aspectRatio', line: 'Compose for a {{aspectRatio}} frame.' },
  // The look (WP37), composed by the engine from the camera, lens, focal length and aperture
  // that won their precedence. Absent when nobody chose one, since the line drops when empty.
  { key: 'look', line: '{{look}}' },
  { key: 'brandColours', line: 'Lean on the brand colours {{brandColours}}.' },
  { key: 'tone', line: 'Mood: {{tone}}.' },
];


/**
 * The writers' room (Phase 4, B2). The instructions stay in English, which every model follows
 * best; the language a script comes back in is set by the compiled prompt's requirements, as
 * for every other text output. The checklist is the retention list from the plan.
 */
const SCRIPT_JSON_RULES =
  'Return JSON only. The hook is the first 3 seconds. Each beat carries one idea: its spoken line, short on-screen text (a few words, or empty), a visual cue saying what is shown, and its seconds. The hook is not repeated as a beat, and no two beats say the same thing. End with one call to action. Add a short title and a post caption. Spoken lines are only the words said out loud: no scene directions, labels or emoji in them.';

const WRITERS_ROOM: WritersRoomConfig = {
  angles: {
    system:
      'You are the head writer in a short form video writers room for creators. Given a brief, propose three distinct angles: each a one sentence take that a viewer has not heard a hundred times, with why it would hold attention. Return JSON only.',
    maxOutputTokens: 600,
    temperature: 0.9,
  },
  hooks: {
    system:
      'You write the first three seconds of short form videos. Each hook must be specific to the brief, open a question the rest of the video answers, and be sayable in one breath (three seconds). No emoji, no hashtags, no clickbait the video cannot pay off. Return JSON only.',
    maxOutputTokens: 700,
    temperature: 0.95,
    count: 6,
    patterns: ['question', 'contrarian', 'number', 'story', 'pain point', 'bold claim'],
  },
  hookScore: {
    system:
      'You judge hooks for short form video. Rate each from 1 to 10 for specificity (concrete, could only be about this brief) and curiosity (makes a viewer need the next sentence). Be strict: 9 and 10 are rare. Return JSON only.',
    maxOutputTokens: 500,
    temperature: 0.2,
  },
  drafts: {
    system: `You write complete short form video scripts for creators, in the structure you are asked for. ${SCRIPT_JSON_RULES}`,
    maxOutputTokens: 3000,
    temperature: 0.85,
    structures: ['problem-solution', 'list', 'story', 'myth-buster', 'tutorial'],
    count: 2,
  },
  judge: {
    system:
      'You judge short form video scripts as a demanding editor. Rate each from 1 to 10 on hook (would it stop the scroll), pacing (a fresh beat every 5 to 7 seconds, no slack), clarity (one idea per beat, easy to follow by ear) and brand fit (sounds like the creator described in the brief). Be strict: 9 and 10 are rare. Notes: one short, concrete line per rating under 9 saying what would raise it. Return JSON only.',
    maxOutputTokens: 800,
    temperature: 0.2,
  },
  rewrite: {
    system: `You are the script editor. First list, briefly, where the draft breaks the checklist. Then rewrite the whole script so every point holds, keeping what already works and the hook unless it is weak. Keep to the length and every requirement in the brief. ${SCRIPT_JSON_RULES}`,
    maxOutputTokens: 6000,
    temperature: 0.6,
    checklist: [
      'An open loop in the first beat: a question or promise the end pays off.',
      'A fresh beat every 5 to 7 seconds: a new fact, turn, example or visual.',
      'One idea per beat.',
      'Concrete details: names, numbers, examples, never vague claims.',
      'No filler: no greetings, no "in this video", no restating the hook.',
      'Exactly one clear call to action, at the end.',
      'Written to be said: short sentences, natural spoken rhythm.',
    ],
  },
  fix: {
    system: `You correct a short form video script so it passes checks it failed. Fix exactly the problems listed and keep everything else as it is. ${SCRIPT_JSON_RULES}`,
    maxOutputTokens: 4000,
    temperature: 0.3,
    maxAttempts: 2,
  },
};

export const COMPILER_PROFILES: Record<OutputType, CompilerProfileConfig> = {
  script: {
    brief: ['A short video script for {{platform}}.', 'Intent: {{intent}}', ANGLE, ...CONTEXT].join(
      '\n',
    ),
    requirements: [
      ...COMMON_REQUIREMENTS,
      {
        key: 'durationSeconds',
        line: 'Length: about {{durationSeconds}} seconds spoken, {{wordBudget}} words at most.',
      },
      { key: 'scriptShape', line: '{{scriptShape}}' },
    ],
    rewrite: { system: REWRITE_SYSTEM, maxOutputTokens: 400 },
    generation: {
      system:
        'You write short form video scripts for Indian creators. Write only the words to be spoken, one short paragraph per beat, with no scene directions, labels or emoji.',
      maxOutputTokens: 700,
      temperature: 0.8,
    },
    writersRoom: WRITERS_ROOM,
    defaults: {
      durationSeconds: 30,
      scriptShape: 'Open with a hook in the first sentence and end with one clear call to action.',
    },
  },
  hook: {
    brief: [
      'Hooks and titles for a post on {{platform}}.',
      'Intent: {{intent}}',
      ANGLE,
      ...CONTEXT,
    ].join('\n'),
    requirements: [
      ...COMMON_REQUIREMENTS,
      { key: 'hookCount', line: 'Give {{hookCount}} opening hooks and {{hookCount}} titles.' },
      { key: 'maxHookWords', line: 'Each hook at most {{maxHookWords}} words.' },
      { key: 'outputShape', line: '{{outputShape}}' },
    ],
    rewrite: { system: REWRITE_SYSTEM, maxOutputTokens: 300 },
    generation: {
      system: 'You write scroll stopping hooks and titles for Indian creators.',
      maxOutputTokens: 500,
      temperature: 0.9,
      format: 'json',
    },
    defaults: {
      hookCount: 5,
      maxHookWords: 12,
      outputShape: 'Reply with JSON: {"hooks": string[], "titles": string[]}.',
    },
  },
  caption: {
    brief: ['Post captions.', 'Intent: {{intent}}', ANGLE, ...CONTEXT].join('\n'),
    requirements: [
      ...COMMON_REQUIREMENTS,
      { key: 'platforms', line: 'Write one caption for each of: {{platforms}}.' },
      { key: 'captionLimits', line: '{{captionLimits}}' },
      { key: 'hashtagsMax', line: 'At most {{hashtagsMax}} hashtags per caption.' },
      { key: 'outputShape', line: '{{outputShape}}' },
    ],
    rewrite: { system: REWRITE_SYSTEM, maxOutputTokens: 300 },
    generation: {
      system:
        'You write social captions for Indian creators that sound like a person, not a brand.',
      maxOutputTokens: 900,
      temperature: 0.8,
      format: 'json',
    },
    defaults: {
      hashtagsMax: 5,
      outputShape: 'Reply with JSON: {"captions": {"<platform>": string}}.',
    },
  },
  image: {
    brief: [
      'A photograph for a post on {{platform}}.',
      'Subject: {{intent}}',
      ANGLE,
      'Style: {{style}}',
    ].join('\n'),
    requirements: IMAGE_REQUIREMENTS,
    rewrite: {
      // Same reasoning as the video scenes: an image model returns the detail it is given.
      system: [
        'You turn a short creative brief into a full prompt for an image generation model.',
        STYLE_PICK,
        'Then write these labelled sections, in this order, each a short paragraph on its own line, skipping a section entirely (no heading at all) only when it truly does not apply:',
        'SCENE CONTEXT: the premise and the feeling the image should leave, in the chosen style\'s voice.',
        'CAMERA AND COMPOSITION: the framing, lens character and angle, and where the subject sits in the frame against what is left empty.',
        'LOCATION MAP: the setting in foreground, midground and background, each with its own concrete detail; for a plain studio or product shot, say so plainly instead of inventing a scene.',
        'SUBJECT AND STYLING: what is in frame, with the material detail that makes it specific: surface, texture, wear, age, colour, wardrobe or finish.',
        'LIGHTING AND COLOR PALETTE: the light sources, their direction and quality, what is in shadow, and three or four dominant colours.',
        'MATERIALS AND SURFACE DETAIL: how cloth, skin, metal, glass, steam or dust catch the light in this one frame.',
        'POSITIVE CONSTRAINTS: four to six short visual-quality phrases in the chosen style\'s own vocabulary.',
        'Keep every subject, fact and name from the brief, and invent no claim or offer.',
        'Never ask for text, letters, numbers, logos or watermarks in the image.',
        'Reply with the [STYLE: ] line followed by the labelled sections only, 140 to 240 words in all.',
      ].join(' '),
      maxOutputTokens: 650,
    },
    defaults: { style: 'natural light, editorial photography, shallow depth of field' },
  },
  thumbnail: {
    brief: [
      'A thumbnail background for a video on {{platform}}.',
      'Subject: {{intent}}',
      ANGLE,
      'Style: {{style}}',
    ].join('\n'),
    requirements: [
      ...IMAGE_REQUIREMENTS,
      {
        key: 'textSpace',
        line: 'Leave clear space for a headline, which is added later as a separate layer.',
      },
    ],
    rewrite: {
      system: [
        'You turn a short creative brief into a full prompt for a thumbnail image generation model.',
        STYLE_PICK,
        'Then write these labelled sections, in this order, each a short paragraph on its own line, skipping a section entirely (no heading at all) only when it truly does not apply:',
        'SCENE CONTEXT: the premise and the feeling the thumbnail should sell at a glance, in the chosen style\'s voice.',
        'CAMERA AND COMPOSITION: the framing and lens, close enough to read at the size of a thumb, the subject held to one side, and empty space left on the other where a headline is added later.',
        'LOCATION MAP: what is behind the subject, kept simple enough not to compete with it.',
        'SUBJECT AND STYLING: one clear subject, with the material detail that makes it specific, and the expression or gesture it holds.',
        'LIGHTING AND COLOR PALETTE: hard or soft light, its direction, the rim or separation that lifts the subject off the background, and three colours at most, high contrast.',
        'MATERIALS AND SURFACE DETAIL: the texture or finish that reads even at small size.',
        'POSITIVE CONSTRAINTS: four to six short visual-quality phrases in the chosen style\'s own vocabulary.',
        'Never ask for text, letters, numbers, logos or watermarks in the image.',
        'Reply with the [STYLE: ] line followed by the labelled sections only, 140 to 240 words in all.',
      ].join(' '),
      maxOutputTokens: 650,
    },
    defaults: { style: 'bold, high contrast, one clear subject', textSpace: true },
  },
  video: {
    brief: [
      'A short vertical video for {{platform}}.',
      'Intent: {{intent}}',
      ANGLE,
      ...CONTEXT,
    ].join('\n'),
    requirements: [
      { key: 'contentPolicy', line: '{{contentPolicy}}' },
      { key: 'noTextInImage', line: 'No on screen text in the footage; captions are added later.' },
      { key: 'aspectRatio', line: 'Frame for {{aspectRatio}}.' },
      // The same look across every scene, so a reel does not change camera between them.
      { key: 'look', line: '{{look}} The same look in every scene.' },
      // However many eight-second beats that takes is for the scene planner to decide, not the
      // creator (WP59): a calm piece wants few, long-held beats, a fight wants several quick
      // ones, both inside the same requested length.
      {
        key: 'targetDurationSeconds',
        line: 'About {{targetDurationSeconds}} seconds, as one continuous free-flowing sequence of eight-second beats — however many beats that takes.',
      },
      {
        key: 'voiceover',
        line: 'A voiceover will be added, so keep the footage free of dialogue.',
      },
      { key: 'tone', line: 'Mood: {{tone}}.' },
    ],
    rewrite: {
      system: [
        'You turn a short creative brief into a full cinematic prompt for a video generation model.',
        STYLE_PICK,
        'Then write these labelled sections, in this order, each a short paragraph on its own line, skipping a section entirely (no heading at all) only when it truly does not apply:',
        'SCENE CONTEXT: the premise and the feeling the piece should leave, in the chosen style\'s voice.',
        'CAMERA AND COMPOSITION: the overall shooting approach across the piece — framing, lens character, and how the camera moves.',
        'LOCATION MAP: the setting in foreground, midground and background, each with its own concrete detail.',
        'CHARACTERS AND COSTUMING: who is in frame and what they wear, with material detail; omit this section entirely if the brief has no person or character in it.',
        'ACTION AND CHOREOGRAPHY: what happens, in the order it happens, as one throughline.',
        'LIGHTING AND COLOR PALETTE: the light sources and three or four dominant colours.',
        'MATERIALS AND PHYSICS: how cloth, hair, water, dust, smoke or particles move and catch the light.',
        'SOUND: the specific diegetic sound effects and ambience this moment produces — an impact',
        'has a crash, feet land with a footfall, a door has a creak, a street has its own hum — named',
        'plainly, not left to be inferred from the picture alone; omit only if the scene is genuinely',
        'silent.',
        'POSITIVE CONSTRAINTS: four to six short visual-quality phrases in the chosen style\'s own vocabulary, such as the line work, grading or production polish wanted.',
        'Keep every fact, name and number from the brief. Invent no claim, statistic or offer.',
        'Never mention on screen text, captions, subtitles, logos or watermarks.',
        'Reply with the [STYLE: ] line followed by the labelled sections only, 180 to 320 words in all.',
      ].join(' '),
      maxOutputTokens: 750,
    },
    scenes: {
      // A video model gives back what it is told, in the detail it is told it. A one line
      // summary produces a stock looking eight seconds; a full shot specification produces a
      // shot. Each scene is written as one, and the sections are the ones a director would
      // hand a camera operator.
      system: [
        'You write shot specifications for a short vertical reel, one per scene, in order.',
        'Each scene is ONE continuous eight second shot. Never describe a cut, a split screen or a freeze frame inside a scene: the camera may move, the subject may move, but the shot does not end until the scene does.',
        'Write each scene as labelled lines, in this order, each on its own line:',
        'SHOT: the framing and lens, such as tight close up on a 50mm, or a wide on a 24mm.',
        'SUBJECT: who or what is in frame, with the material detail that makes it specific: fabric, surface, wear, age, colour.',
        'ACTION: what happens across the eight seconds, in the order it happens, as one continuous movement.',
        'CAMERA: one move and one only, named plainly: slow push in, arc right, static, handheld drift, tilt up.',
        'SETTING: the place, the hour, the weather, and what is behind the subject.',
        'LIGHT: the sources, their direction and colour, and what is in shadow.',
        'PALETTE: three or four colours that dominate the frame.',
        'TEXTURE: how cloth, hair, water, steam, dust or smoke behave in this shot.',
        'SOUND: the diegetic sound effects and ambience this shot produces — an impact has a crash,',
        'feet land with a footfall, a door has a creak, a room has its own quiet hum — named plainly,',
        'not left to be inferred from the picture; omit only if the shot is genuinely silent.',
        'MOOD: the feeling in three or four words.',
        'Carry the same subject, costume, location and palette across every scene, in the same words, so the scenes read as one piece rather than three unrelated shots.',
        'The scenes must tell one story in order, and the last must land the point of the brief.',
        'Never ask for on screen text, captions, subtitles, logos or watermarks: they are composited later and a model that renders them ruins the frame.',
        'Keep every fact, name and number from the brief. Invent no claim, statistic or offer.',
        'Reply with JSON: {"scenes": string[]}, one entry per scene, 90 to 150 words each.',
      ].join(' '),
      maxOutputTokens: 2400,
      fallback: 'Scene {{n}} of {{of}}, one continuous eight second shot.',
    },
    voiceover: {
      // One line per scene, which is also one caption segment: the voice times the captions,
      // so the two cannot drift apart (invariant 13).
      system: [
        'You write the voiceover for a short vertical reel, one line per scene, in order.',
        'Each line is spoken over its own eight second shot, so it must be sayable in about six seconds at a natural pace: roughly eighteen words, never more than twenty two.',
        'Write as a person talks to one other person: plain words, short sentences, no slogans and no hashtags.',
        'Match the emotional tone of each line to what is actually happening in that scene and to the',
        'mood of the piece as a whole — tense and urgent in danger, hushed and wary when something is',
        'being watched or hidden from, warm and unhurried in a quiet or intimate moment, driven and',
        'focused when someone is working against time. Write it the way a person would really say it in',
        'that moment, not a neutral summary read in the same voice regardless of what is on screen.',
        'The first line earns the next eight seconds. The last line says what to do or what to take away.',
        'Say nothing the footage already shows; add what it cannot.',
        'Keep every fact, name and number from the brief, and invent no claim, statistic or offer.',
        'No stage directions, no speaker labels, no emoji, no text that is meant to be read rather than heard.',
        'Reply with JSON: {"lines": string[]}, exactly one line per scene.',
      ].join(' '),
      maxOutputTokens: 600,
      wordsPerScene: 18,
    },
  },
};

/**
 * The Simplified Chinese profiles (`*.zh`). The instructions to the model stay in English,
 * which every model follows best; what changes is what comes back. Everything read or heard
 * (scripts, hooks, titles, captions, the voiceover) is written in Simplified Chinese, with
 * lengths counted in characters, since Chinese has no spaces to count words by. Everything a
 * picture or video model reads (image, thumbnail and shot prompts) stays in English, because
 * those models follow English descriptions far more faithfully, and nobody ever sees them.
 */
const IN_ENGLISH =
  'Write the prompt itself in English, whatever language the brief is written in: it is read by an image or video model, never shown to anyone.';

function withZhSystem(system: string, extra: string): string {
  return `${system} ${extra}`;
}

const en = COMPILER_PROFILES;

export const COMPILER_PROFILES_ZH: Record<OutputType, CompilerProfileConfig> = {
  script: {
    ...en.script,
    requirements: [
      ...COMMON_REQUIREMENTS,
      {
        key: 'durationSeconds',
        line: 'Length: about {{durationSeconds}} seconds spoken, {{wordBudget}} Chinese characters at most.',
      },
      { key: 'scriptShape', line: '{{scriptShape}}' },
    ],
    generation: {
      ...en.script.generation!,
      system:
        'You write short form video scripts for Chinese-speaking creators, in natural spoken Simplified Chinese (简体中文), the way people really talk on Douyin and Xiaohongshu, not translated English. Write only the words to be spoken, one short paragraph per beat, with no scene directions, labels or emoji.',
    },
  },
  hook: {
    ...en.hook,
    requirements: [
      ...COMMON_REQUIREMENTS,
      { key: 'hookCount', line: 'Give {{hookCount}} opening hooks and {{hookCount}} titles.' },
      {
        key: 'maxHookWords',
        line: 'Each hook short enough to say in one breath: about {{maxHookWords}} words, which in Chinese is at most twice that many characters.',
      },
      { key: 'outputShape', line: '{{outputShape}}' },
    ],
    generation: {
      ...en.hook.generation!,
      system:
        'You write scroll stopping hooks and titles for Chinese-speaking creators, in natural Simplified Chinese (简体中文), never translated English. Keep the JSON keys in English exactly as asked; only the values are Chinese.',
    },
  },
  caption: {
    ...en.caption,
    generation: {
      ...en.caption.generation!,
      system:
        'You write social captions for Chinese-speaking creators, in natural Simplified Chinese (简体中文) that sounds like a person, not a brand, and never like translated English. Use Chinese punctuation (，。！？). Hashtags may be Chinese. Keep the JSON keys and platform names in English exactly as asked; only the caption text is Chinese.',
    },
  },
  image: {
    ...en.image,
    rewrite: { ...en.image.rewrite, system: withZhSystem(en.image.rewrite.system, IN_ENGLISH) },
  },
  thumbnail: {
    ...en.thumbnail,
    rewrite: {
      ...en.thumbnail.rewrite,
      system: withZhSystem(en.thumbnail.rewrite.system, IN_ENGLISH),
    },
  },
  video: {
    ...en.video,
    rewrite: { ...en.video.rewrite, system: withZhSystem(en.video.rewrite.system, IN_ENGLISH) },
    scenes: {
      ...en.video.scenes!,
      system: withZhSystem(
        en.video.scenes!.system,
        'Write every shot specification in English, whatever language the brief is in: it is read by the video model only.',
      ),
    },
    voiceover: {
      ...en.video.voiceover!,
      system: [
        'You write the voiceover for a short vertical reel, one line per scene, in order, in natural spoken Simplified Chinese (简体中文), never translated English.',
        'Each line is spoken over its own eight second shot, so it must be sayable in about six seconds at a natural pace: roughly twenty four Chinese characters, never more than thirty.',
        'Write as a person talks to one other person: plain words, short sentences, no slogans and no hashtags.',
        'Match the emotional tone of each line to what is actually happening in that scene and to the',
        'mood of the piece as a whole — tense and urgent in danger, hushed and wary when something is',
        'being watched or hidden from, warm and unhurried in a quiet or intimate moment, driven and',
        'focused when someone is working against time.',
        'The first line earns the next eight seconds. The last line says what to do or what to take away.',
        'Say nothing the footage already shows; add what it cannot.',
        'Keep every fact, name and number from the brief, and invent no claim, statistic or offer.',
        'No stage directions, no speaker labels, no emoji, no text that is meant to be read rather than heard.',
        'Reply with JSON: {"lines": string[]}, exactly one line per scene, keys in English.',
      ].join(' '),
      // Characters, not words: the unit Chinese is counted in (packages/orchestration/language.ts).
      wordsPerScene: 24,
    },
  },
};

/** Every language's profiles, by the suffix its compiler profile keys carry. */
export const COMPILER_PROFILES_BY_LANGUAGE = { en: COMPILER_PROFILES, zh: COMPILER_PROFILES_ZH };

export interface TemplateSeed {
  slug: string;
  title: string;
  description: string;
  outputType: OutputType;
  /** Template source directives: they beat the output type's defaults, and nothing else. */
  styleParams: Record<string, string | number | boolean>;
  costBand: string;
}

/**
 * The gallery (WP19, FR-TP). Ten templates, each a real difference in the compiled prompt
 * rather than a label: the angle and the shape parameters below land as template source
 * directives, which the safety policy, the platform and an explicit user instruction still
 * outrank. Curating these down, or adding to them, is this list and a seed.
 */
export const TEMPLATE_SEEDS: TemplateSeed[] = [
  {
    slug: 'myth-buster',
    title: 'Myth buster',
    description: 'Name the belief, break it, leave the better rule.',
    outputType: 'script',
    styleParams: {
      angle: 'correct a belief the audience holds, without mocking anyone for holding it',
      scriptShape:
        'State the myth in the first sentence, say plainly that it is wrong, give the evidence in one beat, then the rule to follow instead.',
    },
    costBand: 'standard',
  },
  {
    slug: 'how-i-do-it',
    title: 'How I do it',
    description: 'Your method, in the order you actually do it.',
    outputType: 'script',
    styleParams: {
      angle: 'walk through your own method step by step, in the order you do it',
      scriptShape:
        'Say what the result is first, then three numbered steps, then the one step people skip.',
      durationSeconds: 45,
    },
    costBand: 'standard',
  },
  {
    slug: 'behind-the-scenes',
    title: 'Behind the scenes',
    description: 'The unglamorous middle of the work.',
    outputType: 'script',
    styleParams: {
      angle: 'show the unglamorous part of the work that the finished post never shows',
      scriptShape:
        'Open inside the moment, no preamble. Keep it to one scene, and end on what it cost or taught.',
    },
    costBand: 'standard',
  },
  {
    slug: 'customer-story',
    title: 'Customer story',
    description: 'One person, one change, one number.',
    outputType: 'script',
    styleParams: {
      angle: 'tell one customer’s change, in their words where possible, without inventing quotes',
      scriptShape:
        'Where they started, what changed, where they are now. One concrete detail in each beat.',
      durationSeconds: 45,
    },
    costBand: 'standard',
  },
  {
    slug: 'listicle-hooks',
    title: 'Listicle hooks',
    description: 'Numbered openers that promise a payoff.',
    outputType: 'hook',
    styleParams: {
      angle: 'promise a specific, countable payoff',
      hookCount: 6,
      maxHookWords: 10,
    },
    costBand: 'standard',
  },
  {
    slug: 'question-hooks',
    title: 'Question hooks',
    description: 'Open on the question they are already asking.',
    outputType: 'hook',
    styleParams: {
      angle: 'open on the question the audience is already asking themselves',
      hookCount: 6,
      maxHookWords: 12,
    },
    costBand: 'standard',
  },
  {
    slug: 'launch-captions',
    title: 'Launch captions',
    description: 'Announce something new, once, clearly.',
    outputType: 'caption',
    styleParams: {
      angle: 'announce something new and say plainly what to do about it',
      hashtagsMax: 8,
    },
    costBand: 'standard',
  },
  {
    slug: 'story-captions',
    title: 'Story captions',
    description: 'A small story, then the point.',
    outputType: 'caption',
    styleParams: {
      angle: 'open with a two line story from the day, then the point it makes',
      hashtagsMax: 3,
    },
    costBand: 'standard',
  },
  {
    slug: 'product-on-surface',
    title: 'Product on a surface',
    description: 'The thing itself, lit like a catalogue.',
    outputType: 'image',
    styleParams: {
      angle: 'the product alone, close, as the hero of the frame',
      style: 'soft daylight, matte surface, shallow depth of field, uncluttered background',
    },
    costBand: 'standard',
  },
  {
    slug: 'slow-product-reel',
    title: 'Slow product reel',
    description: 'The thing doing its job, close and unhurried.',
    outputType: 'video',
    styleParams: {
      angle: 'the product doing the one thing it is for, close and unhurried',
      tone: 'calm, confident, unhurried',
    },
    costBand: 'heavy',
  },
  {
    slug: 'day-in-the-work',
    title: 'A day in the work',
    description: 'A morning of it, in the order it happens.',
    outputType: 'video',
    styleParams: {
      angle: 'a morning of the work in the order it happens, hands and tools rather than faces',
      tone: 'warm, early, quiet',
    },
    costBand: 'heavy',
  },
  {
    slug: 'place-and-craft',
    title: 'Place and craft',
    description: 'Where it is made, and the hands that make it.',
    outputType: 'video',
    styleParams: {
      angle: 'the place this is made in and the hands that make it, with the city around it',
      tone: 'textured, local, proud',
    },
    costBand: 'heavy',
  },
  {
    slug: 'bold-face-thumbnail',
    title: 'Bold face thumbnail',
    description: 'One face, one emotion, room for a headline.',
    outputType: 'thumbnail',
    styleParams: {
      angle: 'one person reacting, filling the left of the frame',
      style: 'hard light, saturated colour, one clear subject, empty space on the right',
    },
    costBand: 'standard',
  },
];

/** Seeds compiler profiles, the default template per output type, and the gallery. */
export async function seedCatalogIn(tx: Drizzle): Promise<void> {
  for (const [outputType, config] of Object.entries(COMPILER_PROFILES) as Array<
    [OutputType, CompilerProfileConfig]
  >) {
    for (const [language, profiles] of Object.entries(COMPILER_PROFILES_BY_LANGUAGE)) {
      await tx
        .insert(compilerProfiles)
        .values({
          key: `${outputType}.${language}`,
          outputType,
          version: COMPILER_PROFILE_VERSION,
          config: language === 'en' ? config : profiles[outputType],
        })
        .onConflictDoNothing();
    }

    await seedTemplate(tx, {
      slug: `default-${outputType}`,
      title: `Plain ${outputType}`,
      description: 'No angle of its own: your intent, your profile, nothing added.',
      outputType,
      styleParams: {},
      costBand: 'standard',
    });
  }

  for (const seed of TEMPLATE_SEEDS) await seedTemplate(tx, seed);
}

/**
 * One template and its version 1. Idempotent: an existing template keeps its versions, because
 * compiled prompts point at them (invariant 8), but its name and description are refreshed,
 * since those are only ever shown to a person.
 */
async function seedTemplate(tx: Drizzle, seed: TemplateSeed): Promise<void> {
  const { slug, title, description, outputType } = seed;
  await tx
    .insert(templates)
    .values({ slug, outputType, currentVersion: 1, title, description })
    .onConflictDoUpdate({ target: templates.slug, set: { title, description } });
  const [template] = await tx.select().from(templates).where(eq(templates.slug, slug));
  if (!template) throw new Error(`Template ${slug} missing after insert`);
  const existing = await tx
    .select({ id: templateVersions.id })
    .from(templateVersions)
    .where(and(eq(templateVersions.templateId, template.id), eq(templateVersions.version, 1)));
  if (existing.length > 0) return;
  await tx.insert(templateVersions).values({
    templateId: template.id,
    version: 1,
    // Text has no frame; images and video take theirs from the target platform.
    aspectRatio: 'none',
    modelTier: 'standard',
    compilerProfileRef: outputType,
    styleParams: seed.styleParams,
    costBand: seed.costBand,
  });
}
