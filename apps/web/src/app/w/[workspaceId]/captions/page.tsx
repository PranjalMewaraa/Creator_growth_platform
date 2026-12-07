import { sourceVideos, type CaptionLanguage } from '@cgp/core';
import { currentMeteringRates, scoped, workspaceProfiles } from '@cgp/db';
import { Screen } from '@/components/screen';
import { getT } from '@/i18n/server';
import { getDb } from '@/server/runtime';
import { getProviders } from '@/server/providers';
import { requireWorkspace } from '@/server/session';
import { captionsPageMessages } from './captions.messages';
import { CaptionsWorkspace } from './captions-workspace';

export async function generateMetadata() {
  const t = await getT(captionsPageMessages);
  return { title: t('metaTitle') };
}

/** The language a workspace's own videos are most likely spoken in, from its content language. */
const DEFAULT_LANGUAGE: Record<string, CaptionLanguage> = { en: 'en-IN', zh: 'cmn-Hans-CN' };

/**
 * Captions (video captions, Phase 2): a creator's own uploaded videos on the left, the chosen
 * one's captions on the right — transcribe, edit, export, burn in. One route, list beside
 * editor, the way Storyboard lays out its boards.
 */
export default async function CaptionsPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  await requireWorkspace(workspaceId);
  const t = await getT(captionsPageMessages);
  const db = getDb();

  const [videos, rates, [profile]] = await Promise.all([
    sourceVideos({ db, store: getProviders().store }, workspaceId),
    currentMeteringRates(db),
    scoped(db, workspaceId).select(workspaceProfiles, {
      orderBy: (p, order) => order.desc(p.version),
      limit: 1,
    }),
  ]);

  return (
    <Screen title={t('title')} description={t('description')}>
      <CaptionsWorkspace
        workspaceId={workspaceId}
        initialVideos={videos}
        creditsPerMinute={rates.credits.video_captions_minute ?? null}
        defaultLanguage={DEFAULT_LANGUAGE[profile?.language ?? 'en'] ?? 'auto'}
      />
    </Screen>
  );
}
