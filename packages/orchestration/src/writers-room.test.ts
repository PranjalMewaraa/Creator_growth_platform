import {
  AdapterError,
  type ScriptDoc,
  type TextAdapter,
  type TextRequest,
  type WritersRoomConfig,
} from '@cgp/contracts';
import { describe, expect, it } from 'vitest';
import { dropRepeats, pickStructures, RoomError, runWritersRoom, stripBanned, type RoomStage } from './writers-room';

const step = (system: string) => ({ system, maxOutputTokens: 100 });
const config: WritersRoomConfig = {
  angles: step('angles'),
  hooks: { ...step('hooks'), count: 3, patterns: ['question', 'number', 'story'] },
  hookScore: step('hookScore'),
  drafts: { ...step('drafts'), structures: ['list', 'story', 'tutorial'], count: 2 },
  judge: step('judge'),
  rewrite: { ...step('rewrite'), checklist: ['One idea per beat.'] },
  fix: { ...step('fix'), maxAttempts: 2 },
};

/** A script of `words` spoken words in total: hook, two beats and the call to action. */
function scriptOf(words: number, extra = ''): ScriptDoc {
  const each = Math.max(1, Math.floor(words / 4));
  const say = (w: string) => Array.from({ length: each }, () => w).join(' ');
  return {
    title: 'Oven truths',
    angle: 'ovens lie',
    structure: 'list',
    hook: { spoken: `${say('hook')}${extra}`, onScreen: '' },
    beats: [
      { spoken: say('one'), onScreen: '', visual: 'oven', seconds: 5 },
      { spoken: say('two'), onScreen: '', visual: 'thermometer', seconds: 5 },
    ],
    cta: { spoken: say('follow'), onScreen: '' },
    caption: 'Ovens lie.',
  };
}

type Replies = Partial<Record<string, (request: TextRequest) => unknown>>;

/** Answers each step by its system instruction; records what it was asked. */
function scripted(key: string, replies: Replies, log: TextRequest[] = []): TextAdapter {
  return {
    key,
    async generate(request) {
      log.push(request);
      const reply = replies[request.system ?? ''];
      if (!reply) throw new Error(`no reply for ${request.system}`);
      const value = reply(request);
      return {
        text: typeof value === 'string' ? value : JSON.stringify(value),
        finishReason: 'stop',
        usage: { inputTokens: 10, outputTokens: 20 },
      };
    },
    // eslint-disable-next-line require-yield
    async *stream() {
      throw new Error('not used');
    },
  };
}

const rating = { hook: 8, pacing: 7, clarity: 9, brandFit: 6, notes: ['Name the oven brand.'] };
const cheapReplies = (draft: ScriptDoc): Replies => ({
  angles: () => ({ angles: [{ angle: 'ovens lie', why: 'surprise' }, { angle: 'b', why: '' }, { angle: 'c', why: '' }] }),
  hooks: () => ({
    hooks: [
      { text: 'Your oven lies about its heat, and here is the proof nobody shows you', pattern: 'story' },
      { text: 'Is your oven lying?', pattern: 'question' },
      { text: 'Three oven lies', pattern: 'number' },
    ],
  }),
  hookScore: () => ({
    ratings: [
      { index: 1, specificity: 10, curiosity: 10 },
      { index: 2, specificity: 6, curiosity: 7 },
      { index: 3, specificity: 8, curiosity: 8 },
    ],
  }),
  drafts: () => ({ drafts: [draft, { ...draft, structure: 'story' }] }),
  judge: (req) =>
    req.prompt.includes('Script 2')
      ? { ratings: [{ index: 1, ...rating }, { index: 2, ...rating, hook: 10 }] }
      : { ratings: [{ index: 1, ...rating }] },
});

describe("the writers' room", () => {
  it('runs every step in order and returns a measured, scored script', async () => {
    const asked: TextRequest[] = [];
    const stages: RoomStage[] = [];
    const cheap = scripted('cheap', cheapReplies(scriptOf(76)), asked);
    const final = scripted('strong', { rewrite: () => ({ critique: ['fine'], script: scriptOf(76) }) }, asked);

    const result = await runWritersRoom({
      prompt: 'A script about ovens.',
      config,
      language: 'en',
      targetSeconds: 30,
      banned: [],
      cheap,
      final,
      onStage: (s) => stages.push(s),
    });

    expect(asked.map((r) => r.system)).toEqual([
      'angles',
      'hooks',
      'hookScore',
      'drafts',
      'judge',
      'rewrite',
      'judge',
    ]);
    // The over-long hook is halved for not being sayable in three seconds; the short one wins.
    const drafts = asked.find((r) => r.system === 'drafts')!;
    expect(drafts.prompt).toContain('"Three oven lies"');
    expect(result.room.hooks[0]).toMatchObject({ sayable: false, score: 10 });
    // The judge preferred the second draft; its structure is recorded.
    expect(result.room.drafts.map((d) => d.total)).toEqual([30, 32]);
    expect(result.room.finalModel).toBe('strong');
    // The rewrite ran on the strong model with some thinking, not the cheap one.
    expect(asked.find((r) => r.system === 'rewrite')?.reasoning).toBe('low');
    expect(result.checks).toMatchObject({ fitsLength: true, fixes: 0, bannedFound: [], bannedStripped: [] });
    expect(result.score).toEqual(rating);
    expect(result.calls).toHaveLength(7);
    expect(stages.filter((s) => s.status === 'done').map((s) => s.key)).toEqual([
      'angles',
      'hooks',
      'drafts',
      'rewrite',
      'checks',
      'score',
    ]);
  });

  it('sends a too-long script back to be cut, with the range in words', async () => {
    const asked: TextRequest[] = [];
    const final = scripted(
      'strong',
      { rewrite: () => ({ critique: [], script: scriptOf(160) }), fix: () => scriptOf(76) },
      asked,
    );
    const result = await runWritersRoom({
      prompt: 'p',
      config,
      language: 'en',
      targetSeconds: 30,
      banned: [],
      cheap: scripted('cheap', cheapReplies(scriptOf(76))),
      final,
    });
    const fix = asked.find((r) => r.system === 'fix')!;
    expect(fix.prompt).toMatch(/between 64 and 86 words/);
    expect(fix.prompt).toContain('Cut words');
    expect(result.checks).toMatchObject({ fitsLength: true, fixes: 1 });
  });

  it('removes a banned word by hand when the rewrites will not drop it', async () => {
    const stubborn = scriptOf(76, ' cheap');
    const final = scripted('strong', {
      rewrite: () => ({ critique: [], script: stubborn }),
      fix: () => stubborn,
    });
    const result = await runWritersRoom({
      prompt: 'p',
      config,
      language: 'en',
      targetSeconds: null,
      banned: ['Cheap'],
      cheap: scripted('cheap', cheapReplies(scriptOf(76))),
      final,
    });
    expect(result.checks.fixes).toBe(2);
    expect(result.checks.bannedStripped).toEqual(['Cheap']);
    expect(result.checks.bannedFound).toEqual([]);
    expect(result.script.hook.spoken).not.toMatch(/cheap/i);
  });

  it('carries on without angles and hooks when those steps fail', async () => {
    const replies = cheapReplies(scriptOf(76));
    const cheap = scripted('cheap', {
      ...replies,
      angles: () => {
        throw new AdapterError({ code: 'X', message: 'down', category: 'retriable' });
      },
      hooks: () => 'not json',
      rewrite: () => ({ critique: [], script: scriptOf(76) }),
    });
    const result = await runWritersRoom({
      prompt: 'p',
      config,
      language: 'en',
      targetSeconds: 30,
      banned: [],
      cheap,
      final: cheap,
    });
    expect(result.room.angles).toEqual([]);
    expect(result.room.hooks).toEqual([]);
    expect(result.script.beats).toHaveLength(2);
  });

  it('keeps the draft when the rewrite cannot be read, and says which model wrote it', async () => {
    const final = scripted('strong', { rewrite: () => ({ critique: [], script: { beats: [] } }) });
    const result = await runWritersRoom({
      prompt: 'p',
      config,
      language: 'en',
      targetSeconds: 30,
      banned: [],
      cheap: scripted('cheap', cheapReplies(scriptOf(76))),
      final,
    });
    expect(result.room.finalModel).toBe('cheap');
    expect(result.script.structure).toBe('story');
  });

  it('fails when no draft can be read, rather than inventing one', async () => {
    const cheap = scripted('cheap', { ...cheapReplies(scriptOf(76)), drafts: () => ({ drafts: [{}] }) });
    await expect(
      runWritersRoom({
        prompt: 'p',
        config,
        language: 'en',
        targetSeconds: 30,
        banned: [],
        cheap,
        final: cheap,
      }),
    ).rejects.toBeInstanceOf(RoomError);
  });
});

describe('helpers', () => {
  it('picks the same structures for the same brief, and different ones across briefs', () => {
    const all = ['a', 'b', 'c', 'd', 'e'];
    expect(pickStructures(all, 'brief one', 2)).toEqual(pickStructures(all, 'brief one', 2));
    const seen = new Set(['x', 'y', 'z', 'w', 'v', 'u'].map((b) => pickStructures(all, b, 2)[0]));
    expect(seen.size).toBeGreaterThan(1);
    expect(pickStructures(['a'], 'x', 2)).toEqual(['a']);
  });

  it('strips banned words from Chinese without leaving gaps', () => {
    const doc = scriptOf(8);
    const zh = { ...doc, hook: { spoken: '这是最便宜的方法', onScreen: '便宜' } };
    const clean = stripBanned(zh, ['便宜']);
    expect(clean.hook).toEqual({ spoken: '这是最的方法', onScreen: '' });
  });

  it('drops a beat that repeats the hook, as Gemini 3.1 Pro once wrote', () => {
    const doc = scriptOf(16);
    const repeated = { ...doc, beats: [{ ...doc.beats[0]!, spoken: `${doc.hook.spoken}!` }, ...doc.beats] };
    expect(dropRepeats(repeated).beats).toEqual(doc.beats);
    expect(dropRepeats(doc)).toBe(doc);
  });
});
