import type { CaptionCue } from './segment';

/** `00:01:02,345` for SRT, `00:01:02.345` for WebVTT. */
function clock(seconds: number, separator: ',' | '.'): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const rest = ms % 1000;
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(h)}:${two(m)}:${two(s)}${separator}${String(rest).padStart(3, '0')}`;
}

/** A cue's lines with blank lines removed: a blank line ends a cue in both formats. */
function body(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n');
}

const usable = (cues: readonly CaptionCue[]) =>
  cues.filter((cue) => body(cue.text) && cue.endSeconds > cue.startSeconds);

/** SubRip, the format every editor and platform upload accepts. */
export function toSrt(cues: readonly CaptionCue[]): string {
  return usable(cues)
    .map(
      (cue, i) =>
        `${i + 1}\n${clock(cue.startSeconds, ',')} --> ${clock(cue.endSeconds, ',')}\n${body(cue.text)}\n`,
    )
    .join('\n');
}

/** WebVTT, for the browser's own <track> and YouTube. `-->` cannot appear inside a cue. */
export function toVtt(cues: readonly CaptionCue[]): string {
  const blocks = usable(cues).map(
    (cue) =>
      `${clock(cue.startSeconds, '.')} --> ${clock(cue.endSeconds, '.')}\n${body(cue.text).replace(/-->/g, '→')}\n`,
  );
  return ['WEBVTT\n', ...blocks].join('\n');
}
