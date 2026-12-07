import { DEFAULT_CAPTION_STYLE, type CaptionStyle } from '../render/captions';

/**
 * The looks a creator can burn captions in with (video captions, Phase 2). Each is a full
 * ASS style, so the burned file matches the editor's preview on every machine. `classic` is
 * the style generated reels already use; `lime` is the brand's own colour on a box.
 */
export const CAPTION_STYLE_PRESETS = {
  classic: DEFAULT_CAPTION_STYLE,
  lime: { ...DEFAULT_CAPTION_STYLE, colour: '#18181C', outlineColour: '#B8F500', outline: 9, box: true },
  yellow: { ...DEFAULT_CAPTION_STYLE, colour: '#FFE14D', outline: 4 },
  minimal: { ...DEFAULT_CAPTION_STYLE, fontSize: 0.034, bold: false, colour: '#FFFFFF', outlineColour: '#000000', outline: 7, box: true, marginV: 0.12 },
} as const satisfies Record<string, CaptionStyle>;

export type CaptionStyleKey = keyof typeof CAPTION_STYLE_PRESETS;

export function isCaptionStyleKey(value: unknown): value is CaptionStyleKey {
  return typeof value === 'string' && value in CAPTION_STYLE_PRESETS;
}
