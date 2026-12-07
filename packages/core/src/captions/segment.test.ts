import { describe, expect, it } from 'vitest';
import {
  cuesFromWords,
  joinWords,
  LANDSCAPE_SEGMENTS,
  segmentOptionsFor,
  VERTICAL_SEGMENTS,
} from './segment';
import { speechGuidance } from './guidance';
import { toSrt, toVtt } from './subtitles';

/** Words spoken evenly from `start`, 0.3s each with no gap. */
function speak(text: string, start = 0, each = 0.3) {
  return text.split(' ').map((word, i) => ({
    text: word,
    startSeconds: start + i * each,
    endSeconds: start + (i + 1) * each,
  }));
}

describe('caption segmentation', () => {
  it('breaks after a sentence ends', () => {
    const cues = cuesFromWords(speak('Hi there. How are you?'));
    expect(cues.map((c) => c.text.replace('\n', ' '))).toEqual(['Hi there.', 'How are you?']);
  });

  it('breaks at a pause even mid-sentence', () => {
    const words = [...speak('so the thing is'), ...speak('we waited', 3)];
    expect(cuesFromWords(words)).toHaveLength(2);
  });

  it('keeps every cue within two lines of the frame width', () => {
    const words = speak(
      'the quick brown fox jumps over the lazy dog and keeps running across the wide open field until night falls',
      0,
      0.2,
    );
    const cues = cuesFromWords(words, VERTICAL_SEGMENTS);
    expect(cues.length).toBeGreaterThan(2);
    for (const cue of cues) {
      const lines = cue.text.split('\n');
      expect(lines.length).toBeLessThanOrEqual(2);
      for (const line of lines) expect(line.length).toBeLessThanOrEqual(26);
    }
    // Nothing lost or reordered.
    expect(cues.map((c) => c.text.replace(/\n/g, ' ')).join(' ')).toBe(words.map((w) => w.text).join(' '));
  });

  it('splits a cue whose words would wrap onto a third line', () => {
    // Heard from a real reel: fits two lines by total width, but not with whole words.
    const cues = cuesFromWords(speak('Hey, the name is Pranjal and that is all you need to know for right now.', 0, 0.2));
    for (const cue of cues) expect(cue.text.split('\n').length).toBeLessThanOrEqual(2);
  });

  it('never holds a cue longer than the limit', () => {
    const cues = cuesFromWords(speak('one two three four five six seven eight nine ten', 0, 0.9));
    for (const cue of cues) expect(cue.endSeconds - cue.startSeconds).toBeLessThanOrEqual(5.5);
  });

  it('gives a short cue time to be read without overlapping the next', () => {
    const words = [
      { text: 'Yes.', startSeconds: 1, endSeconds: 1.2 },
      { text: 'Okay', startSeconds: 2.5, endSeconds: 2.8 },
    ];
    const [first, second] = cuesFromWords(words);
    expect(first!.endSeconds).toBeCloseTo(1.8);
    expect(second!.startSeconds).toBe(2.5);
  });

  it('closes a small gap so captions do not flicker', () => {
    const words = [...speak('First line here.'), ...speak('Second line.', 1.1)];
    const [first, second] = cuesFromWords(words);
    expect(first!.endSeconds).toBe(second!.startSeconds);
  });

  it('runs Chinese characters together and balances the lines', () => {
    const chars = '今天我们来做一个非常简单的家常面条大家一起学起来吧'.split('');
    const words = chars.map((text, i) => ({ text, startSeconds: i * 0.2, endSeconds: (i + 1) * 0.2 }));
    expect(joinWords(words.slice(0, 4))).toBe('今天我们');
    const cues = cuesFromWords(words);
    for (const cue of cues) {
      for (const line of cue.text.split('\n')) expect([...line].length).toBeLessThanOrEqual(13);
    }
  });

  it('chooses the wider line for a landscape frame', () => {
    expect(segmentOptionsFor({ width: 1920, height: 1080 })).toBe(LANDSCAPE_SEGMENTS);
    expect(segmentOptionsFor({ width: 720, height: 1280 })).toBe(VERTICAL_SEGMENTS);
  });
});

describe('subtitle files', () => {
  const cues = [
    { startSeconds: 0, endSeconds: 1.5, text: 'Hello\nworld' },
    { startSeconds: 61.25, endSeconds: 3725.001, text: 'a --> b' },
    { startSeconds: 4000, endSeconds: 4000, text: 'dropped' },
  ];

  it('writes SRT with commas and numbered cues', () => {
    expect(toSrt(cues)).toBe(
      '1\n00:00:00,000 --> 00:00:01,500\nHello\nworld\n\n2\n00:01:01,250 --> 01:02:05,001\na --> b\n',
    );
  });

  it('writes WebVTT with a header and no arrow inside a cue', () => {
    const vtt = toVtt(cues);
    expect(vtt.startsWith('WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nHello\nworld\n')).toBe(true);
    expect(vtt).toContain('a → b');
    expect(vtt).not.toContain('dropped');
  });
});

describe('speech guidance', () => {
  it('leads with the description and lists the expected names', () => {
    expect(speechGuidance('  A baker\nkneads dough. ', ['Lumex', 'Vixxen'])).toBe(
      'A baker kneads dough. Names and terms that may be spoken: Lumex, Vixxen.',
    );
    expect(speechGuidance(undefined, [])).toBeUndefined();
    expect(speechGuidance(undefined, ['Lumex'])).toBe('Names and terms that may be spoken: Lumex.');
  });
});

describe('caption style presets', () => {
  it('draws the lime look on a box and the classic one with an outline', async () => {
    const { buildAss } = await import('../render/captions');
    const { CAPTION_STYLE_PRESETS } = await import('./styles');
    const frame = { width: 720, height: 1280 };
    const style = (ass: string) => ass.split('\n').find((l) => l.startsWith('Style: '))!.split(',');
    const lime = style(buildAss([], frame, CAPTION_STYLE_PRESETS.lime));
    const classic = style(buildAss([], frame, CAPTION_STYLE_PRESETS.classic));
    // Index 14 is BorderStyle; index 4 the outline (box) colour as &HAABBGGRR.
    expect(lime[14]).toBe('3');
    expect(lime[4]).toBe('&H0000F5B8');
    expect(classic[14]).toBe('1');
  });
});
