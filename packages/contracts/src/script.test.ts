import { describe, expect, it } from 'vitest';
import {
  checkScript,
  findBannedWords,
  fitsLength,
  scriptDocSchema,
  scriptText,
  spokenSeconds,
  spokenUnits,
  type ScriptDoc,
} from './script';

const doc: ScriptDoc = scriptDocSchema.parse({
  title: 'Three oven mistakes',
  hook: { spoken: 'Your oven is lying to you.' },
  beats: [
    { spoken: 'Most ovens run twenty degrees hot.', onScreen: '+20°', visual: 'thermometer' },
    { spoken: 'Buy a ten rupee thermometer.' },
  ],
  cta: { spoken: 'Follow for part two.' },
});

describe('script measures', () => {
  it('counts English in words and Chinese in characters', () => {
    expect(spokenUnits('one two  three', 'en')).toBe(3);
    expect(spokenUnits('整个城市还没醒', 'zh')).toBe(7);
    // A brand name inside Chinese counts as one unit, not five letters.
    expect(spokenUnits('用 Lumex 做视频', 'zh')).toBe(5);
    expect(spokenSeconds('word '.repeat(25), 'en')).toBe(10);
    expect(spokenSeconds('字'.repeat(40), 'zh')).toBe(10);
  });

  it('accepts a length within 15 percent of the target', () => {
    expect(fitsLength(30, 30)).toBe(true);
    expect(fitsLength(34, 30)).toBe(true);
    expect(fitsLength(35, 30)).toBe(false);
    expect(fitsLength(25, 30)).toBe(false);
    expect(fitsLength(80, null)).toBe(true);
  });

  it('joins the spoken parts into the plain script, one paragraph each', () => {
    expect(scriptText(doc).split('\n\n')).toEqual([
      'Your oven is lying to you.',
      'Most ovens run twenty degrees hot.',
      'Buy a ten rupee thermometer.',
      'Follow for part two.',
    ]);
  });
});

describe('banned words', () => {
  it('matches whole words, ignoring case', () => {
    expect(findBannedWords('Cheap tricks work', ['cheap', 'trick'])).toEqual(['cheap']);
    expect(findBannedWords('a cheapskate', ['cheap'])).toEqual([]);
    expect(findBannedWords('best-ever deal', ['best-ever'])).toEqual(['best-ever']);
  });

  it('matches Chinese as a substring, since it has no word boundaries', () => {
    expect(findBannedWords('这是最便宜的方法', ['便宜'])).toEqual(['便宜']);
  });

  it('checks on-screen text too, not only what is spoken', () => {
    const checks = checkScript(doc, { language: 'en', targetSeconds: 30, banned: ['+20°', 'oven'] });
    expect(checks.bannedFound).toEqual(['+20°', 'oven']);
    expect(checks.fitsLength).toBe(false);
    expect(checks.estimatedSeconds).toBe(Math.round(checks.spokenUnits / 2.5));
  });
});
