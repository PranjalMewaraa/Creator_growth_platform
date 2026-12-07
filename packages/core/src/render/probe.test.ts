import { describe, expect, it } from 'vitest';
import { parseProbe } from './probe';

const phone = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'clip.mov':
  Duration: 00:01:02.50, start: 0.000000, bitrate: 9000 kb/s
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv420p(tv, bt709), 1920x1080, 8000 kb/s, 30 fps
      Side data:
        displaymatrix: rotation of -90.00 degrees
  Stream #0:1[0x2](und): Audio: aac (LC) (mp4a / 0x6134706D), 48000 Hz, stereo, fltp, 128 kb/s`;

describe('parseProbe', () => {
  it('reads length, sound and the upright frame of a rotated phone clip', () => {
    expect(parseProbe(phone)).toEqual({ durationSeconds: 62.5, width: 1080, height: 1920, hasAudio: true });
  });

  it('reports a silent clip and an unreadable file', () => {
    const silent = phone.split('\n').filter((l) => !l.includes('Audio:') && !l.includes('rotation')).join('\n');
    expect(parseProbe(silent)).toMatchObject({ width: 1920, height: 1080, hasAudio: false });
    expect(parseProbe('clip.txt: Invalid data found when processing input')).toBeUndefined();
  });
});
