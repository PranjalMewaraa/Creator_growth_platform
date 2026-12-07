/**
 * Chinese text, for the two places text is drawn rather than shown by a browser: the image
 * text layer and the burned-in captions (docs/i18n.md). Chinese has no spaces, so wrapping on
 * spaces leaves a whole sentence as one unbreakable "word"; it is broken between characters
 * instead, keeping closing punctuation off the start of a line (避头) the way Chinese
 * typesetting does. Neither Poppins nor Noto Sans Devanagari has Chinese glyphs, so text with
 * any Chinese in it is drawn in Noto Sans SC, which also carries Latin for mixed lines.
 */

/** The pinned face for Chinese text. Its files live in packages/core/fonts. */
export const CJK_FONT_FAMILY = 'Noto Sans SC';

/** Han ideographs, CJK punctuation, fullwidth forms, kana and Hangul. */
const CJK = /[⺀-⿿　-〿぀-ヿ㄀-ㇿ㐀-䶿一-鿿가-힯豈-﫿︰-﹏＀-￯]/u;
const CJK_CHAR = new RegExp(CJK.source, 'u');

/** Punctuation that must never open a line. */
const NO_LINE_START = new Set('，。、！？；：）」』》〉】〕”’…·,.!?;:)]}%'.split(''));
/** Punctuation that must never close a line. */
const NO_LINE_END = new Set('（「『《〈【〔“‘([{'.split(''));

export function hasCjk(text: string): boolean {
  return CJK.test(text);
}

/**
 * The unbreakable pieces of a paragraph, each with whether a space separated it from the one
 * before. Every Chinese character is its own piece; Latin words stay whole; punctuation sticks
 * to the piece it belongs to.
 */
export function breakTokens(paragraph: string): Array<{ text: string; spaced: boolean }> {
  const tokens: Array<{ text: string; spaced: boolean }> = [];
  let spaced = false;
  let word = '';
  const flush = () => {
    if (!word) return;
    tokens.push({ text: word, spaced });
    word = '';
    spaced = false;
  };
  for (const char of paragraph.trim()) {
    if (/\s/u.test(char)) {
      flush();
      spaced = tokens.length > 0;
      continue;
    }
    const previous = tokens.at(-1);
    if (NO_LINE_START.has(char) && !word && previous && !spaced) {
      previous.text += char;
      continue;
    }
    if (CJK_CHAR.test(char)) {
      flush();
      if (NO_LINE_START.has(char) && previous && !spaced) {
        previous.text += char;
        continue;
      }
      tokens.push({ text: char, spaced });
      spaced = false;
      continue;
    }
    word += char;
  }
  flush();
  // An opening bracket travels with what follows it.
  for (let i = tokens.length - 2; i >= 0; i--) {
    const token = tokens[i]!;
    const last = [...token.text].at(-1);
    if (last && NO_LINE_END.has(last) && token.text.length === 1) {
      const next = tokens[i + 1]!;
      next.text = token.text + next.text;
      next.spaced = token.spaced;
      tokens.splice(i, 1);
    }
  }
  return tokens;
}

/** Joins pieces back into a line, with the spaces that were there. */
export function joinTokens(tokens: Array<{ text: string; spaced: boolean }>): string {
  return tokens.map((token, i) => (i > 0 && token.spaced ? ` ${token.text}` : token.text)).join('');
}

/**
 * A caption line broken into balanced lines of at most `maxUnits` width units, where a Chinese
 * character is one unit and a Latin character about half of one. Balanced rather than greedy,
 * so a caption never ends on one lonely character.
 */
/**
 * How wide text reads, in units of one Chinese character: a Latin character is about half of
 * one, and fullwidth punctuation, which is mostly empty space, counts as half.
 */
export function textUnits(text: string): number {
  return [...text].reduce(
    (sum, char) =>
      sum +
      (/\s/u.test(char)
        ? 0.3
        : NO_LINE_START.has(char) || NO_LINE_END.has(char)
          ? 0.5
          : CJK_CHAR.test(char)
            ? 1
            : 0.55),
    0,
  );
}

export function balanceLines(text: string, maxUnits: number): string[] {
  const tokens = breakTokens(text);
  const width = (token: { text: string; spaced: boolean }) =>
    textUnits(token.text) + (token.spaced ? 0.3 : 0);
  const total = tokens.reduce((sum, token) => sum + width(token), 0);
  if (total <= maxUnits) return [joinTokens(tokens)];
  const target = total / Math.ceil(total / maxUnits);
  const lines: string[] = [];
  let line: typeof tokens = [];
  let used = 0;
  for (const token of tokens) {
    const w = width(token);
    if (line.length > 0 && (used + w > maxUnits || used >= target)) {
      lines.push(joinTokens(line));
      line = [];
      used = 0;
    }
    line.push(line.length === 0 ? { ...token, spaced: false } : token);
    used += w;
  }
  if (line.length > 0) lines.push(joinTokens(line));
  return lines;
}
