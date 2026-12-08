'use client';

import { LOOK_KEYS, LOOK_VOCABULARY, type LookKey, type TargetPlatform } from '@cgp/contracts';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from '@cgp/ui';
import { useT } from '@/i18n/client';
import type { TemplateCard } from './template-picker';
import { controlPanelMessages } from './control-panel.messages';

type ControlPanelKey = keyof (typeof controlPanelMessages)['en'];

// Every control in this bar maps to a real field the backend reads — no decorative chip that
// mutates nothing (WP66). A control that only exists to look full belongs in a mockup, not a
// product people spend credits through.

function StyleIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
      <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
      <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
      <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
      <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.563-2.512 5.563-5.563C22 6.5 17.5 2 12 2z" />
    </svg>
  );
}

function LightingIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      <circle cx="12" cy="12" r="4" />
    </svg>
  );
}

function CameraLookIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  );
}

function ChevronDownSmall() {
  return (
    <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="opacity-60">
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function ScriptIconSmall() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="16" y1="13" x2="8" y2="13" />
      <line x1="16" y1="17" x2="8" y2="17" />
      <polyline points="10 9 9 9 8 9" />
    </svg>
  );
}

function ImageIconSmall() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <circle cx="8.5" cy="8.5" r="1.5" />
      <path d="m21 15-5-5L5 21" />
    </svg>
  );
}

function VideoIconSmall() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="m22 8-6 4 6 4V8Z" />
      <rect x="2" y="6" width="14" height="14" rx="2" />
    </svg>
  );
}

function ThumbnailIconSmall() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="4" width="20" height="14" rx="2" />
      <path d="M12.5 7.5 11 9.8h2.3L11.8 12" strokeWidth="1.6" />
    </svg>
  );
}

function GridIconSmall() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
    </svg>
  );
}

function EyeIconSmall() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function AspectRatioIconSmall() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="4" width="16" height="16" rx="2" />
    </svg>
  );
}

function MicIconSmall() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
      <path d="M12 17.5v3.3M9 20.8h6" />
    </svg>
  );
}


function Spinner() {
  return (
    <span
      aria-hidden
      className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
    />
  );
}

function CheckSmall() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/**
 * A dropdown's menu, portaled to the document body (WP66 bugfix): every trigger in this bar
 * sits inside a horizontally-scrolling row (`overflow-x-auto`), and per the CSS overflow spec
 * that also clips the *vertical* axis — so a plain `position: absolute` panel popping up via
 * `bottom-full` was rendering, fully styled, completely invisible, clipped by its own row
 * before it ever reached the screen. Escaping to the body via a portal, positioned with fixed
 * coordinates computed from the trigger's own rect, sidesteps that clipping entirely.
 */
function Panel({
  anchor,
  className,
  children,
}: {
  anchor: DOMRect;
  className?: string;
  children: ReactNode;
}) {
  return createPortal(
    <div
      data-chip-panel
      style={{
        position: 'fixed',
        left: anchor.left,
        bottom: Math.max(8, window.innerHeight - anchor.top + 4),
        zIndex: 9999,
      }}
      className={
        className ??
        'min-w-44 rounded-xl border border-line bg-surface p-1 shadow-floating'
      }
    >
      {children}
    </div>,
    document.body,
  );
}

export interface ControlPanelProps {
  kind: string;
  onKindChange: (kind: string) => void;
  intent: string;
  onIntentChange: (intent: string) => void;
  onGenerate: (as?: string) => void;
  busy: 'compiling' | 'starting' | null;
  canGo: boolean;
  cost: { credits: number; videoSeconds: number } | null;
  storyboardCost: number | null;
  storyboardId: string | null;
  videoSecondsBalance: number;

  look: Partial<Record<LookKey, string>>;
  onLookChange: (key: LookKey, value: string | undefined) => void;

  platform: TargetPlatform | null;
  onPlatformChange: (p: TargetPlatform | null) => void;
  scriptLength: number | null;
  onScriptLengthChange: (len: number | null) => void;
  tone: string;
  onToneChange: (t: string) => void;
  profileTone: string | null;

  templates: TemplateCard[];
  selectedTemplateId: string | null;
  onSelectTemplate: (templateId: string | null) => void;
  onOpenTemplatesDialog: () => void;

  referenceImages: Array<{ key: string; url: string }>;
  onUploadReference: (file: File) => void;
  onRemoveReference: (index: number) => void;
  referenceUploading: boolean;

  aspectRatio: string;
  onAspectRatioChange: (ratio: string) => void;
  count: number;
  onCountChange: (count: number) => void;
  imageModel: string;
  onImageModelChange: (model: string) => void;

  videoModel: string;
  onVideoModelChange: (model: string) => void;
  scriptModel: string;
  onScriptModelChange: (model: string) => void;
  videoDuration: number;
  onVideoDurationChange: (duration: number) => void;
  voiceover: boolean;
  onVoiceoverChange: (voiceover: boolean) => void;
  refine: boolean;
  onRefineChange: (refine: boolean) => void;
  onStoryboardFirst?: () => void;

  onOpenPromptDisclosure: () => void;
  onOpenKindsDialog: () => void;
  onOpenMoreDialog: () => void;
}

const LOOK_LABELS: Record<LookKey, ControlPanelKey> = {
  camera: 'lookCamera',
  lens: 'lookLens',
  focalLength: 'lookFocalLength',
  aperture: 'lookAperture',
};

const SCRIPT_LENGTHS = [15, 30, 45, 60, 90];
const VIDEO_DURATIONS = [8, 16, 24, 32, 40, 48];
// Image draws any of these four (packages/core/src/generators/definitions.ts); video only
// ever films vertical or landscape — that's what the real models and the render pipeline
// support (packages/core/src/render/reel.ts), so its own list stays shorter (WP66).
const IMAGE_ASPECT_RATIOS = ['', '1:1', '4:5', '9:16', '16:9'];
const VIDEO_ASPECT_RATIOS = ['', '9:16', '16:9'];

// The value is what the API is sent (English, read by the prompt writer); the key is its label.
const DEFAULT_TONE = 'Default Profile Tone';
const SCRIPT_TONES: Array<{ value: string; label: ControlPanelKey }> = [
  { value: DEFAULT_TONE, label: 'toneDefaultProfile' },
  { value: 'Energetic & Punchy', label: 'toneEnergetic' },
  { value: 'Educational & Clear', label: 'toneEducational' },
  { value: 'Story-driven & Cinematic', label: 'toneStory' },
  { value: 'Casual & Friendly', label: 'toneCasual' },
  { value: 'Bold & Opinionated', label: 'toneBold' },
];

export function ControlPanel({
  kind,
  onKindChange,
  intent,
  onIntentChange,
  onGenerate,
  busy,
  canGo,
  cost,
  storyboardCost,
  storyboardId,
  videoSecondsBalance,
  look,
  onLookChange,
  platform,
  onPlatformChange,
  scriptLength,
  onScriptLengthChange,
  tone,
  onToneChange,
  profileTone,
  templates,
  selectedTemplateId,
  onSelectTemplate,
  onOpenTemplatesDialog,
  referenceImages,
  onUploadReference,
  onRemoveReference,
  referenceUploading,
  aspectRatio,
  onAspectRatioChange,
  count,
  onCountChange,
  imageModel,
  onImageModelChange,
  videoModel,
  onVideoModelChange,
  scriptModel,
  onScriptModelChange,
  videoDuration,
  onVideoDurationChange,
  voiceover,
  onVoiceoverChange,
  refine,
  onRefineChange,
  onStoryboardFirst,
  onOpenPromptDisclosure,
  onOpenKindsDialog,
  onOpenMoreDialog,
}: ControlPanelProps) {
  const [activeDropdown, setActiveDropdown] = useState<{ name: string; rect: DOMRect } | null>(
    null,
  );
  const t = useT(controlPanelMessages);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      const target = e.target as Node;
      // A click inside the portaled panel itself isn't "outside" even though it lives outside
      // containerRef in the DOM now (that's the whole point of the portal).
      if ((target as Element).closest?.('[data-chip-panel]')) return;
      if (containerRef.current && !containerRef.current.contains(target)) {
        setActiveDropdown(null);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  function toggleDropdown(name: string, trigger: HTMLElement) {
    setActiveDropdown((prev) =>
      prev?.name === name ? null : { name, rect: trigger.getBoundingClientRect() },
    );
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onUploadReference(file);
  }

  function optionLabel(option: { id: string; label: string }): string {
    const messageKey = `look_${option.id}`;
    return messageKey in controlPanelMessages.en
      ? t(messageKey as ControlPanelKey)
      : option.label;
  }

  function lookLabel(key: LookKey): string {
    const option = LOOK_VOCABULARY[key].find((o) => o.id === look[key]);
    return option ? optionLabel(option) : t(LOOK_LABELS[key]);
  }

  const toneKey = SCRIPT_TONES.find((o) => o.value === tone)?.label;

  const activeKindTemplates = templates.filter((tmpl) => {
    if (kind === 'script') return tmpl.outputType === 'script';
    if (kind === 'image') return tmpl.outputType === 'image' || tmpl.outputType === 'thumbnail';
    if (kind === 'video') return tmpl.outputType === 'video';
    return true;
  });
  const selectedTemplate = templates.find((tmpl) => tmpl.id === selectedTemplateId);

  const scriptModelLabel =
    scriptModel === 'gemini-3.1-pro'
      ? t('scriptModelPro')
      : scriptModel === 'gemini-3.5-flash'
        ? t('scriptModelFlash')
        : t('scriptModelLite');

  const currentModelLabel =
    kind === 'script'
      ? scriptModelLabel
      : kind === 'video'
      ? videoModel === 'gemini-omni-1.1-flash'
        ? 'Gemini Omni 1.1'
        : 'Veo 3.1 Lite'
      : imageModel === 'gemini-3-pro-image'
        ? 'Nano Banana Pro'
        : imageModel === 'gemini-nano-banana-2-1'
          ? 'Nano Banana 2.1'
          : 'Nano Banana 2 Lite';

  // Honest, not a placeholder dollar figure: nothing is shown until the server has actually
  // priced this request (WP66) — the debounced /estimate call studio.tsx already makes.
  const costDisplay =
    kind === 'video'
      ? cost?.videoSeconds
        ? t('seconds', { n: cost.videoSeconds })
        : '—'
      : cost
        ? t(cost.credits === 1 ? 'creditOne' : 'creditMany', { n: cost.credits })
        : '—';

  const placeholder =
    kind === 'video'
      ? t('placeholderVideo')
      : kind === 'thumbnail_set'
        ? t('placeholderThumbnail')
        : kind === 'image'
          ? t('placeholderImage')
          : t('placeholderScript');

  const visual = kind === 'image' || kind === 'thumbnail_set' || kind === 'video';
  const aspectRatioOptions = kind === 'video' ? VIDEO_ASPECT_RATIOS : IMAGE_ASPECT_RATIOS;

  return (
    <div
      ref={containerRef}
      className="relative flex w-full max-w-5xl flex-row items-stretch gap-2 rounded-2xl border border-line bg-surface p-2 shadow-floating"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={handleFileSelect}
      />

      <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5 pl-1 pr-0.5">
        {/* Top row: Template, then the real fields for this kind. */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {kind === 'script' ? (
            <>
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={(e) => toggleDropdown('scriptPlatform', e.currentTarget)}
                  className="tap-target h-8 px-2.5 rounded-lg bg-raised border border-line flex items-center gap-1.5 cursor-pointer hover:bg-line hover:border-faint/50 transition-colors select-none text-caption"
                >
                  <span className="text-faint font-medium">{t('platform')}</span>
                  <span className={`font-medium ${platform ? 'text-ink' : 'text-ink'}`}>
                    {platform ? platform.charAt(0).toUpperCase() + platform.slice(1) : t('anywhere')}
                  </span>
                  <ChevronDownSmall />
                </button>
                {activeDropdown?.name === 'scriptPlatform' ? (
                  <Panel anchor={activeDropdown.rect} className="min-w-36 rounded-xl border border-line bg-surface p-1 shadow-floating">
                    <button
                      type="button"
                      onClick={() => { onPlatformChange(null); setActiveDropdown(null); }}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${!platform ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                    >
                      {t('anywhere')}
                    </button>
                    <button
                      type="button"
                      onClick={() => { onPlatformChange('instagram'); setActiveDropdown(null); }}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${platform === 'instagram' ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                    >
                      Instagram
                    </button>
                    <button
                      type="button"
                      onClick={() => { onPlatformChange('linkedin'); setActiveDropdown(null); }}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${platform === 'linkedin' ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                    >
                      LinkedIn
                    </button>
                  </Panel>
                ) : null}
              </div>

              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={(e) => toggleDropdown('scriptLength', e.currentTarget)}
                  className="tap-target h-8 px-2.5 rounded-lg bg-raised border border-line flex items-center gap-1.5 cursor-pointer hover:bg-line hover:border-faint/50 transition-colors select-none text-caption"
                >
                  <span className="text-faint font-medium">{t('length')}</span>
                  <span className={`font-medium ${scriptLength ? 'text-ink' : 'text-ink'}`}>
                    {scriptLength ? t('seconds', { n: scriptLength }) : t('default')}
                  </span>
                  <ChevronDownSmall />
                </button>
                {activeDropdown?.name === 'scriptLength' ? (
                  <Panel anchor={activeDropdown.rect} className="min-w-32 rounded-xl border border-line bg-surface p-1 shadow-floating">
                    <button
                      type="button"
                      onClick={() => { onScriptLengthChange(null); setActiveDropdown(null); }}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${scriptLength === null ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                    >
                      {t('default')}
                    </button>
                    {SCRIPT_LENGTHS.map((len) => (
                      <button
                        key={len}
                        type="button"
                        onClick={() => { onScriptLengthChange(len); setActiveDropdown(null); }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${scriptLength === len ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                      >
                        {t('seconds', { n: len })}
                      </button>
                    ))}
                  </Panel>
                ) : null}
              </div>

              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={(e) => toggleDropdown('scriptTone', e.currentTarget)}
                  className="tap-target h-8 px-2.5 rounded-lg bg-raised border border-line flex items-center gap-1.5 cursor-pointer hover:bg-line hover:border-faint/50 transition-colors select-none text-caption"
                >
                  <span className="text-faint font-medium">{t('tone')}</span>
                  <span className={`font-medium truncate max-w-28 ${tone ? 'text-ink' : 'text-ink'}`}>
                    {(toneKey ? t(toneKey) : tone) || profileTone || t('defaultTone')}
                  </span>
                  <ChevronDownSmall />
                </button>
                {activeDropdown?.name === 'scriptTone' ? (
                  <DropdownList
                    anchor={activeDropdown.rect}
                    options={SCRIPT_TONES.map((o) => ({ value: o.value, label: t(o.label) }))}
                    selected={tone || DEFAULT_TONE}
                    onSelect={(value) => {
                      onToneChange(value === DEFAULT_TONE ? '' : value);
                      setActiveDropdown(null);
                    }}
                  />
                ) : null}
              </div>

              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={(e) => toggleDropdown('scriptTemplate', e.currentTarget)}
                  className="tap-target h-8 px-2.5 rounded-lg bg-raised border border-line flex items-center gap-1.5 cursor-pointer hover:bg-line hover:border-faint/50 transition-colors select-none text-caption"
                >
                  <span className="text-faint"><StyleIcon /></span>
                  <span className="text-faint font-medium">{t('template')}</span>
                  <span className={`font-medium truncate max-w-28 ${selectedTemplate ? 'text-ink' : 'text-ink'}`}>
                    {selectedTemplate ? selectedTemplate.title : t('default')}
                  </span>
                  <ChevronDownSmall />
                </button>
                {activeDropdown?.name === 'scriptTemplate' ? (
                  <Panel anchor={activeDropdown.rect} className="max-h-56 w-52 overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-floating no-scrollbar">
                    <button
                      type="button"
                      onClick={() => { onSelectTemplate(null); setActiveDropdown(null); }}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${!selectedTemplateId ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                    >
                      {t('default')}
                    </button>
                    {activeKindTemplates.map((tmpl) => (
                      <button
                        key={tmpl.id}
                        type="button"
                        onClick={() => { onSelectTemplate(tmpl.id); setActiveDropdown(null); }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${selectedTemplateId === tmpl.id ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                      >
                        {tmpl.title}
                      </button>
                    ))}
                  </Panel>
                ) : null}
              </div>

              <button
                type="button"
                onClick={onOpenMoreDialog}
                className="tap-target h-8 px-2.5 rounded-lg bg-raised border border-line flex items-center gap-1.5 cursor-pointer hover:bg-line hover:border-faint/50 transition-colors select-none text-caption text-faint hover:text-ink"
              >
                {t('more')}
              </button>
            </>
          ) : (
            <>
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={(e) => toggleDropdown('template', e.currentTarget)}
                  className="tap-target h-8 px-2.5 rounded-lg bg-raised border border-line flex items-center gap-1.5 cursor-pointer hover:bg-line hover:border-faint/50 transition-colors select-none text-caption"
                >
                  <span className="text-faint"><StyleIcon /></span>
                  <span className="text-faint font-medium">{t('template')}</span>
                  <span className={`font-medium truncate max-w-28 ${selectedTemplate ? 'text-ink' : 'text-ink'}`}>
                    {selectedTemplate ? selectedTemplate.title : t('default')}
                  </span>
                  <ChevronDownSmall />
                </button>
                {activeDropdown?.name === 'template' ? (
                  <Panel anchor={activeDropdown.rect} className="max-h-56 w-52 overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-floating no-scrollbar">
                    <button
                      type="button"
                      onClick={() => { onSelectTemplate(null); setActiveDropdown(null); }}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${!selectedTemplateId ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                    >
                      {t('default')}
                    </button>
                    {activeKindTemplates.map((tmpl) => (
                      <button
                        key={tmpl.id}
                        type="button"
                        onClick={() => { onSelectTemplate(tmpl.id); setActiveDropdown(null); }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${selectedTemplateId === tmpl.id ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                      >
                        {tmpl.title}
                      </button>
                    ))}
                    <div className="border-t border-line my-1" />
                    <button
                      type="button"
                      onClick={() => { onOpenTemplatesDialog(); setActiveDropdown(null); }}
                      className="w-full rounded-lg px-2.5 py-1.5 text-left text-label text-ink hover:bg-raised"
                    >
                      {t('browseAllTemplates')}
                    </button>
                  </Panel>
                ) : null}
              </div>

              {/* The real look (WP37/66): every visual kind, image or video, reads all four
                  of these from the compiler the same way — nothing here is kind-specific. */}
              {LOOK_KEYS.map((key) => (
                <div key={key} className="relative shrink-0">
                  <button
                    type="button"
                    onClick={(e) => toggleDropdown(`look-${key}`, e.currentTarget)}
                    className="tap-target h-8 px-2.5 rounded-lg bg-raised border border-line flex items-center gap-1.5 cursor-pointer hover:bg-line hover:border-faint/50 transition-colors select-none text-caption"
                  >
                    <span className="text-faint"><CameraLookIcon /></span>
                    <span className="text-faint font-medium">{t(LOOK_LABELS[key])}</span>
                    <span className={`font-medium truncate max-w-28 ${look[key] ? 'text-ink' : 'text-ink'}`}>
                      {look[key] ? lookLabel(key) : t('templateDecides')}
                    </span>
                    <ChevronDownSmall />
                  </button>
                  {activeDropdown?.name === `look-${key}` ? (
                    <Panel anchor={activeDropdown.rect} className="min-w-44 rounded-xl border border-line bg-surface p-1 shadow-floating">
                      <button
                        type="button"
                        onClick={() => { onLookChange(key, undefined); setActiveDropdown(null); }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${!look[key] ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                      >
                        {t('templateDecides')}
                      </button>
                      {LOOK_VOCABULARY[key].map((option) => (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() => { onLookChange(key, option.id); setActiveDropdown(null); }}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${look[key] === option.id ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                        >
                          {optionLabel(option)}
                        </button>
                      ))}
                    </Panel>
                  ) : null}
                </div>
              ))}

              <button
                type="button"
                onClick={onOpenMoreDialog}
                className="tap-target h-8 px-2.5 rounded-lg bg-raised border border-line flex items-center gap-1.5 cursor-pointer hover:bg-line hover:border-faint/50 transition-colors select-none text-caption text-faint hover:text-ink"
              >
                {t('more')}
              </button>
            </>
          )}
        </div>

        {/* The prompt. */}
        <div className="my-1 flex min-h-12 items-center gap-3">
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={referenceUploading || referenceImages.length >= 3}
              title={t('addReference')}
              aria-label={t('addReference')}
              className="tap-target size-10 sm:size-11 rounded-lg bg-raised border border-line flex items-center justify-center cursor-pointer hover:bg-line hover:border-faint/50 text-faint hover:text-ink transition-colors duration-base ease-standard disabled:opacity-40 disabled:cursor-not-allowed group"
            >
              {referenceUploading ? (
                <Spinner />
              ) : (
                <PlusIcon />
              )}
            </button>

            {referenceImages.map((ref, idx) => (
              <div
                key={ref.key}
                className="group relative size-10 sm:size-11 rounded-lg overflow-hidden border border-line shrink-0"
              >
                <img src={ref.url} alt="" className="size-full object-cover" />
                <button
                  type="button"
                  onClick={() => onRemoveReference(idx)}
                  className="absolute inset-0 flex items-center justify-center bg-canvas/80 text-ink opacity-0 transition-opacity duration-base ease-standard group-hover:opacity-100 focus-visible:opacity-100"
                  title={t('removeImage')}
                  aria-label={t('removeImage')}
                >
                  <CloseIcon width={16} height={16} aria-hidden />
                </button>
              </div>
            ))}
          </div>

          <input
            id="studio-intent"
            value={intent}
            onChange={(e) => onIntentChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                if (canGo) onGenerate();
              }
            }}
            maxLength={2000}
            placeholder={placeholder}
            className="min-w-0 flex-1 border-none bg-transparent py-1.5 text-subtitle text-ink outline-none placeholder:text-faint focus:ring-0"
          />

          <button
            type="button"
            onClick={onOpenPromptDisclosure}
            title={t('inspectPrompt')}
            aria-label={t('inspectPrompt')}
            className="tap-target size-9 rounded-lg bg-raised border border-line flex items-center justify-center text-faint hover:text-ink hover:border-faint/50 transition-colors shrink-0"
          >
            <EyeIconSmall />
          </button>
        </div>

        {/* Toolbar: what it's made with. */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
          <div className="flex items-center rounded-lg bg-canvas border border-line p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => onKindChange('script')}
              className={`tap-target px-2.5 py-1 rounded-md text-label font-medium flex items-center gap-1.5 transition-colors duration-base ease-standard ${kind === 'script'
                ? 'bg-line text-ink'
                : 'text-faint hover:text-ink'
                }`}
            >
              <ScriptIconSmall />
              <span>{t('kindScript')}</span>
            </button>
            <button
              type="button"
              onClick={() => onKindChange('image')}
              className={`tap-target px-2.5 py-1 rounded-md text-label font-medium flex items-center gap-1.5 transition-colors duration-base ease-standard ${kind === 'image'
                ? 'bg-line text-ink'
                : 'text-faint hover:text-ink'
                }`}
            >
              <ImageIconSmall />
              <span>{t('kindImage')}</span>
            </button>
            <button
              type="button"
              onClick={() => onKindChange('thumbnail_set')}
              className={`tap-target px-2.5 py-1 rounded-md text-label font-medium flex items-center gap-1.5 transition-colors duration-base ease-standard ${kind === 'thumbnail_set'
                ? 'bg-line text-ink'
                : 'text-faint hover:text-ink'
                }`}
            >
              <ThumbnailIconSmall />
              <span>{t('kindThumbnail')}</span>
            </button>
            <button
              type="button"
              onClick={() => onKindChange('video')}
              className={`tap-target px-2.5 py-1 rounded-md text-label font-medium flex items-center gap-1.5 transition-colors duration-base ease-standard ${kind === 'video'
                ? 'bg-line text-ink'
                : 'text-faint hover:text-ink'
                }`}
            >
              <VideoIconSmall />
              <span>{t('kindVideo')}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenKindsDialog}
            title={t('browseGenerators')}
            aria-label={t('browseGenerators')}
            className="tap-target size-8 rounded-lg bg-raised border border-line flex items-center justify-center text-faint hover:text-ink hover:border-faint/50 transition-colors shrink-0"
          >
            <GridIconSmall />
          </button>

          {visual || kind === 'script' ? (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={(e) => toggleDropdown('model', e.currentTarget)}
                title={kind === 'script' ? t('scriptModelHint') : undefined}
                className="tap-target h-8 px-2.5 rounded-lg bg-raised border border-line flex items-center gap-1.5 text-label font-medium text-ink hover:border-faint/50 transition-colors cursor-pointer select-none"
              >
                <span className="size-1.5 shrink-0 rounded-full bg-faint" aria-hidden />
                <span>{currentModelLabel}</span>
                <ChevronDownSmall />
              </button>
              {activeDropdown?.name === 'model' ? (
                <Panel anchor={activeDropdown.rect} className="min-w-48 rounded-xl border border-line bg-surface p-1 shadow-floating">
                  {kind === 'script' ? (
                    <>
                      {(
                        [
                          ['gemini-flash-lite', t('scriptModelLite'), t('scriptModelLiteNote')],
                          ['gemini-3.5-flash', t('scriptModelFlash'), t('scriptModelFlashNote')],
                          ['gemini-3.1-pro', t('scriptModelPro'), t('scriptModelProNote')],
                        ] as const
                      ).map(([value, label, note]) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => { onScriptModelChange(value); setActiveDropdown(null); }}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${scriptModel === value ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                        >
                          <span className="block">{label}</span>
                          <span className="block text-caption font-normal text-faint">{note}</span>
                        </button>
                      ))}
                    </>
                  ) : kind === 'video' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => { onVideoModelChange('veo-3.1-lite'); setActiveDropdown(null); }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${videoModel === 'veo-3.1-lite' ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                      >
                        <span>{t('modelCurrent', { name: 'Veo 3.1 Lite' })}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { onVideoModelChange('gemini-omni-1.1-flash'); setActiveDropdown(null); }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${videoModel === 'gemini-omni-1.1-flash' ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                      >
                        <span>Gemini Omni 1.1 Flash</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => { onImageModelChange('gemini-3-pro-image'); setActiveDropdown(null); }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${imageModel === 'gemini-3-pro-image' ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                      >
                        <span>Nano Banana Pro</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { onImageModelChange('gemini-nano-banana-2-1'); setActiveDropdown(null); }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${imageModel === 'gemini-nano-banana-2-1' ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                      >
                        <span>Nano Banana 2.1</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => { onImageModelChange('gemini-flash-lite-image'); setActiveDropdown(null); }}
                        className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${imageModel === 'gemini-flash-lite-image' ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                      >
                        <span>Nano Banana 2 Lite</span>
                      </button>
                    </>
                  )}
                </Panel>
              ) : null}
            </div>
          ) : null}

          {/* Aspect ratio, for image and video alike — each offers the shapes its own render
              path can actually produce (WP66). */}
          {kind === 'image' || kind === 'video' ? (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={(e) => toggleDropdown('ratio', e.currentTarget)}
                className="tap-target h-8 px-2.5 rounded-lg bg-raised border border-line flex items-center gap-1.5 text-label font-medium text-ink hover:border-faint/50 transition-colors cursor-pointer select-none"
              >
                <AspectRatioIconSmall />
                <span>{aspectRatio || t('platformDecides')}</span>
                <ChevronDownSmall />
              </button>
              {activeDropdown?.name === 'ratio' ? (
                <Panel anchor={activeDropdown.rect} className="min-w-36 rounded-xl border border-line bg-surface p-1 shadow-floating">
                  {aspectRatioOptions.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => { onAspectRatioChange(r); setActiveDropdown(null); }}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${aspectRatio === r ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                    >
                      {r || t('platformDecides')}
                    </button>
                  ))}
                </Panel>
              ) : null}
            </div>
          ) : null}

          {kind === 'video' ? (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={(e) => toggleDropdown('videoDuration', e.currentTarget)}
                className="tap-target h-8 px-2 rounded-lg bg-raised border border-line flex items-center gap-1 text-label font-medium text-ink hover:border-faint/50 transition-colors cursor-pointer select-none"
              >
                <span>{t('seconds', { n: videoDuration })}</span>
                <ChevronDownSmall />
              </button>
              {activeDropdown?.name === 'videoDuration' ? (
                <Panel anchor={activeDropdown.rect} className="min-w-28 rounded-xl border border-line bg-surface p-1 shadow-floating">
                  {VIDEO_DURATIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => { onVideoDurationChange(d); setActiveDropdown(null); }}
                      className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label ${videoDuration === d ? 'bg-raised text-ink font-medium' : 'text-muted hover:bg-raised hover:text-ink'}`}
                    >
                      {t('seconds', { n: d })}
                    </button>
                  ))}
                </Panel>
              ) : null}
            </div>
          ) : null}

          {kind === 'image' ? (
            <div className="h-8 px-1.5 rounded-lg bg-raised border border-line flex items-center gap-1 text-label font-medium text-ink shrink-0 select-none">
              <button
                type="button"
                onClick={() => onCountChange(Math.max(1, count - 1))}
                disabled={count <= 1}
                aria-label={t('decreaseCount')}
                className="px-1 text-faint hover:text-ink disabled:opacity-30 disabled:cursor-not-allowed font-medium"
              >
                −
              </button>
              <span className="tabular-nums px-0.5 font-medium">{count}/4</span>
              <button
                type="button"
                onClick={() => onCountChange(Math.min(4, count + 1))}
                disabled={count >= 4}
                aria-label={t('increaseCount')}
                className="px-1 text-faint hover:text-ink disabled:opacity-30 disabled:cursor-not-allowed font-medium"
              >
                +
              </button>
            </div>
          ) : null}

          <button
            type="button"
            onClick={() => onRefineChange(!refine)}
            title={
              refine
                ? t('refineOnTitle')
                : t('refineOffTitle')
            }
            className={`tap-target h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-label font-medium transition-colors duration-base ease-standard select-none shrink-0 ${refine
              ? 'border-faint/50 bg-line text-ink'
              : 'border-line bg-raised text-faint hover:text-ink'
              }`}
          >
            <span>{refine ? t('refinePrompt') : t('refineOff')}</span>
          </button>

          {kind === 'video' ? (
            <button
              type="button"
              onClick={() => onVoiceoverChange(!voiceover)}
              title={t('voiceoverTitle')}
              className={`tap-target h-8 px-2.5 rounded-lg border flex items-center gap-1.5 text-label font-medium transition-colors duration-base ease-standard select-none shrink-0 ${voiceover
                ? 'border-faint/50 bg-line text-ink'
                : 'border-line bg-raised text-faint hover:text-ink'
                }`}
            >
              <MicIconSmall />
              <span>{t('voiceover')}</span>
            </button>
          ) : null}

          {kind === 'video' && onStoryboardFirst ? (
            <button
              type="button"
              onClick={onStoryboardFirst}
              disabled={busy === 'starting' || !canGo}
              title={t('storyboardTitle')}
              className="tap-target h-8 px-2.5 rounded-lg border border-line bg-raised hover:bg-raised text-ink hover:text-ink flex items-center gap-1.5 text-label font-medium transition-colors shrink-0 disabled:opacity-40"
            >
              <span>{t('storyboard')}</span>
              {storyboardCost !== null && <span className="font-mono text-caption tabular-nums text-muted">{t('storyboardCost', { n: storyboardCost })}</span>}
            </button>
          ) : null}
        </div>
      </div>

      <button
        type="button"
        onClick={() => onGenerate()}
        disabled={
          !canGo ||
          busy !== null ||
          (kind === 'video' && videoSecondsBalance < (cost?.videoSeconds ?? 0))
        }
        className="flex w-24 shrink-0 cursor-pointer select-none flex-col items-center justify-center gap-1 self-stretch rounded-lg bg-accent text-accent-ink transition-[opacity,transform] duration-base ease-standard hover:opacity-90 active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40 sm:w-28"
      >
        {busy !== null ? <Spinner /> : null}
        <span className="text-body font-medium leading-tight">
          {busy === 'starting'
            ? t('starting')
            : busy === 'compiling'
              ? t('compiling')
              : kind === 'script'
                ? t('write')
                : kind === 'video'
                  ? storyboardId
                    ? t('filmStory')
                    : t('film')
                  : t('generate')}
        </span>
        <span className="font-mono text-caption leading-tight tabular-nums opacity-70">
          {costDisplay}
        </span>
      </button>
    </div>
  );
}

function DropdownList({
  anchor,
  options,
  selected,
  onSelect,
}: {
  anchor: DOMRect;
  options: Array<{ value: string; label: string }>;
  selected: string;
  onSelect: (option: string) => void;
}) {
  return (
    <Panel anchor={anchor} className="max-h-56 w-44 overflow-y-auto rounded-xl border border-line bg-surface p-1 shadow-floating no-scrollbar">
      {options.map((option) => {
        const isSelected = selected === option.value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onSelect(option.value)}
            className={`w-full px-2.5 py-1.5 rounded-lg text-left text-label transition-colors flex items-center justify-between ${isSelected
              ? 'bg-raised text-ink font-medium'
              : 'text-muted hover:bg-raised hover:text-ink'
              }`}
          >
            <span>{option.label}</span>
            {isSelected && <CheckSmall />}
          </button>
        );
      })}
    </Panel>
  );
}
