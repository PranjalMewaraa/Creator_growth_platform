import { listStoryboards } from '@cgp/db';
import type { Metadata } from 'next';
import { getT } from '@/i18n/server';
import { getDb } from '@/server/runtime';
import { requireWorkspace } from '@/server/session';
import { StoryboardWorkspace } from './storyboard-workspace';
import { storyboardWorkspaceMessages } from './storyboard-workspace.messages';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT(storyboardWorkspaceMessages);
  return { title: t('title') };
}

/** Storyboard (WP67 reskin): named, revisitable boards of independently-authored scenes, each
 *  filmed with Gemini Omni. A distinct screen from the AI-planned `storyboard` generator Studio's
 *  Video kind already offers — this is a board a creator builds shot by shot. */
export default async function StoryboardPage({
  params,
}: {
  params: Promise<{ workspaceId: string }>;
}) {
  const { workspaceId } = await params;
  await requireWorkspace(workspaceId);
  const boards = await listStoryboards(getDb(), workspaceId);

  return <StoryboardWorkspace workspaceId={workspaceId} initialBoards={boards} />;
}
