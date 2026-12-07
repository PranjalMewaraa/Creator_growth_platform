import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ffmpeg, type FfmpegOptions } from './ffmpeg';
import { fontDir } from './fonts';

/**
 * Burns an ASS caption file into a creator's own video, keeping its picture size and its
 * sound (video captions, Phase 1). One input, one filter: nothing is cropped or re-timed.
 * `input` may be an http(s) URL, so a large upload is streamed rather than held in memory.
 */
export async function burnCaptions(
  options: FfmpegOptions,
  request: { input: string; ass: string; hasAudio: boolean },
): Promise<{ data: Uint8Array; mimeType: 'video/mp4' }> {
  const dir = await mkdtemp(join(tmpdir(), 'cgp-burn-'));
  try {
    // Named relative to the working directory and with the fonts copied beside it, for the
    // same Windows filtergraph escaping reasons buildReel gives.
    await writeFile(join(dir, 'captions.ass'), request.ass, 'utf8');
    await cp(fontDir(), join(dir, 'fonts'), { recursive: true });
    const output = join(dir, 'captioned.mp4');
    await ffmpeg(
      options,
      'burn in the captions',
      [
        '-i',
        request.input,
        '-vf',
        'subtitles=captions.ass:fontsdir=fonts',
        '-map',
        '0:v:0',
        ...(request.hasAudio ? ['-map', '0:a:0'] : []),
        '-c:v',
        'libx264',
        '-preset',
        options.preset ?? 'medium',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        // Re-encoded rather than copied: a WebM's Opus or a phone's PCM does not always fit an
        // MP4, and AAC plays everywhere a caption file is posted.
        ...(request.hasAudio ? ['-c:a', 'aac', '-b:a', '160k'] : ['-an']),
        '-movflags',
        '+faststart',
        output,
      ],
      dir,
    );
    return { data: new Uint8Array(await readFile(output)), mimeType: 'video/mp4' };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
