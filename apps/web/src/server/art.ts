import 'server-only';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Card art dropped into public/art, sorted by name; empty until images are added. */
export function listArt(): string[] {
  try {
    return readdirSync(join(process.cwd(), 'public', 'art'))
      .filter((file) => /\.(jpe?g|png|webp)$/i.test(file))
      .sort()
      .map((file) => `/art/${file}`);
  } catch {
    return [];
  }
}

/**
 * The art made for one Studio kind (public/art/kinds/<key>.webp): a picture of what that kind
 * is, rather than whichever card art happens to sort into its slot. Undefined when there is
 * none, so the caller falls back to the shared art.
 */
export function kindArt(key: string): string | undefined {
  return existsSync(join(process.cwd(), 'public', 'art', 'kinds', `${key}.webp`))
    ? `/art/kinds/${key}.webp`
    : undefined;
}
