import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ffmpeg, type FfmpegOptions } from './ffmpeg';

const run = promisify(execFile);

/** What a video actually is, read off the file rather than taken from the browser's word. */
export interface VideoProbe {
  durationSeconds: number;
  /** As displayed, after any rotation a phone recorded in the file. */
  width: number;
  height: number;
  hasAudio: boolean;
}

/**
 * Reads `ffmpeg -i`'s stream list (the same trick as hasAudioStream: ffprobe is not always
 * installed beside ffmpeg). Pure, so the parsing can be tested on captured output.
 */
export function parseProbe(stderr: string): VideoProbe | undefined {
  const duration = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(stderr);
  const video = /Stream #\d+:\d+[^\n]*Video:[^\n]*?\b(\d{2,5})x(\d{2,5})\b/.exec(stderr);
  if (!duration || !video) return undefined;
  const durationSeconds = Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3]);
  let width = Number(video[1]);
  let height = Number(video[2]);
  // A phone films landscape pixels and records "rotate 90"; ffmpeg turns it upright when it
  // decodes, so the frame the captions are drawn on is the swapped one.
  const rotation =
    /displaymatrix: rotation of (-?\d+(?:\.\d+)?) degrees/.exec(stderr)?.[1] ??
    /rotate\s*:\s*(-?\d+)/.exec(stderr)?.[1];
  if (rotation && Math.abs(Math.round(Number(rotation))) % 180 === 90) {
    [width, height] = [height, width];
  }
  return {
    durationSeconds,
    width,
    height,
    hasAudio: /Stream #\d+:\d+[^\n]*Audio:/.test(stderr),
  };
}

/** Probes a file or an http(s) URL, without downloading what it does not need. */
export async function probeVideo(options: FfmpegOptions, input: string): Promise<VideoProbe> {
  let stderr = '';
  try {
    await run(options.bin, ['-hide_banner', '-nostdin', '-i', input], {
      timeout: 60_000,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
    });
  } catch (err) {
    // `-i` with no output always exits non-zero; the stream list is on stderr.
    stderr = (err as { stderr?: string }).stderr ?? '';
  }
  const probe = parseProbe(stderr);
  if (!probe) throw new Error('This file could not be read as a video');
  return probe;
}

/**
 * The speech track as 16 kHz mono FLAC: what speech recognisers are tuned for, and about a
 * tenth the size of the video's own audio, so a long clip goes up and across quickly.
 */
export async function extractSpeechAudio(
  options: FfmpegOptions,
  input: string,
  output: string,
): Promise<void> {
  await ffmpeg(options, 'extract the audio', [
    '-i',
    input,
    '-vn',
    '-ac',
    '1',
    '-ar',
    '16000',
    '-c:a',
    'flac',
    output,
  ]);
}
