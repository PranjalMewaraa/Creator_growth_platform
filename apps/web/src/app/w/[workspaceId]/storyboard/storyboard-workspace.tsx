'use client';

import {
  Badge,
  Button,
  ChevronDownIcon,
  CloseIcon,
  Dialog,
  EmptyState,
  PlusIcon,
  Progress,
  cx,
  useToast,
} from '@cgp/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Screen } from '@/components/screen';
import { useT } from '@/i18n/client';
import { storyboardWorkspaceMessages } from './storyboard-workspace.messages';

interface SceneReference {
  key: string;
  url: string;
  mimeType: string;
}

type SceneStatus = 'draft' | 'generating' | 'complete' | 'failed';

interface SceneView {
  id: string;
  index: number;
  prompt: string;
  references: SceneReference[];
  status: SceneStatus;
  jobId: string | null;
  outputId: string | null;
  videoUrl: string | null;
  error: string | null;
}

interface BoardSummary {
  id: string;
  name: string;
  sceneCount: number;
  createdAt: string;
}

interface BoardDetail {
  id: string;
  name: string;
  baseScript: string | null;
  scenes: SceneView[];
  finalVideoUrl: string | null;
  finalJobId: string | null;
}

const VIDEO_REFERENCE_CAP = 10;
const SCENE_DURATION_SECONDS = 8;

export function StoryboardWorkspace({
  workspaceId,
  initialBoards,
}: {
  workspaceId: string;
  initialBoards: Array<{ id: string; name: string; sceneCount: number; createdAt: Date | string }>;
}) {
  const base = `/api/w/${workspaceId}`;
  const show = useToast();
  const t = useT(storyboardWorkspaceMessages);

  const [boards, setBoards] = useState<BoardSummary[]>(
    initialBoards.map((b) => ({ ...b, createdAt: String(b.createdAt) })),
  );
  // Default to first board if available
  const [selectedId, setSelectedId] = useState<string | null>(initialBoards[0]?.id ?? null);
  const [board, setBoard] = useState<BoardDetail | null>(null);
  const boardRef = useRef<BoardDetail | null>(null);
  useEffect(() => {
    boardRef.current = board;
  }, [board]);

  const [loadingBoard, setLoadingBoard] = useState(false);
  const [addingScene, setAddingScene] = useState(false);
  // What filming one scene costs at the current settings, from the server's own pricing.
  const [sceneCost, setSceneCost] = useState<{ credits: number; videoSeconds: number } | null>(
    null,
  );
  const [confirmDelete, setConfirmDelete] = useState<BoardSummary | null>(null);
  const [pendingAssembly, setPendingAssembly] = useState(false);
  const [assembling, setAssembling] = useState(false);
  const [assembleJobId, setAssembleJobId] = useState<string | null>(null);
  const [newBoardName, setNewBoardName] = useState('');
  const [creating, setCreating] = useState(false);
  const [showNewBoardInput, setShowNewBoardInput] = useState(false);

  // Model, aspect ratio, duration dropdown options
  const [selectedModel, setSelectedModel] = useState<'gemini-omni-1.1-flash' | 'veo-3.1-lite'>(
    'gemini-omni-1.1-flash',
  );
  const [selectedAspectRatio, setSelectedAspectRatio] = useState<'16:9' | '9:16' | '1:1' | '4:5'>(
    '16:9',
  );
  const [selectedDuration, setSelectedDuration] = useState<number>(8);

  // Script to follow & scene planning state
  const [scriptOpen, setScriptOpen] = useState(false);
  const [scriptText, setScriptText] = useState('');
  const [isPlanningScript, setIsPlanningScript] = useState(false);

  // Storyboard title editing state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [boardTitleDraft, setBoardTitleDraft] = useState('');

  const loadBoard = useCallback(
    async (id: string) => {
      setLoadingBoard(true);
      const r = await fetch(`${base}/storyboards/${id}`).catch(() => null);
      setLoadingBoard(false);
      if (r?.ok) {
        const { storyboard } = (await r.json()) as { storyboard: BoardDetail };
        setBoard(storyboard);
        setBoardTitleDraft(storyboard.name);
        setScriptText(storyboard.baseScript ?? '');
      }
    },
    [base],
  );

  // Initial load
  useEffect(() => {
    if (selectedId) void loadBoard(selectedId);
  }, [selectedId, loadBoard]);

  function selectBoard(id: string | null) {
    setSelectedId(id);
    setPendingAssembly(false);
    setAssembling(false);
    setAssembleJobId(null);
    if (id) void loadBoard(id);
    else setBoard(null);
  }

  // Cost estimation query
  useEffect(() => {
    void fetch(`${base}/generate/video/estimate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        intentText: 'placeholder',
        targetPlatform: 'instagram',
        aspectRatio: selectedAspectRatio,
        targetDurationSeconds: selectedDuration,
        voiceover: true,
        videoModel: selectedModel,
      }),
    })
      .then(async (r) =>
        r.ok
          ? ((await r.json()) as { estimate: { credits: number; videoSeconds?: number } })
          : null,
      )
      .then((body) =>
        setSceneCost(
          body
            ? { credits: body.estimate.credits, videoSeconds: body.estimate.videoSeconds ?? 0 }
            : null,
        ),
      )
      .catch(() => setSceneCost(null));
  }, [base, selectedAspectRatio, selectedDuration, selectedModel]);

  async function createBoard() {
    const name = newBoardName.trim();
    if (!name || creating) return;
    setCreating(true);
    const r = await fetch(`${base}/storyboards`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name }),
    }).catch(() => null);
    setCreating(false);
    if (!r?.ok) {
      show({ tone: 'bad', message: t('createBoardFailed') });
      return;
    }
    const { storyboard } = (await r.json()) as { storyboard: { id: string; name: string } };
    setBoards((current) => [
      {
        id: storyboard.id,
        name: storyboard.name,
        sceneCount: 0,
        createdAt: new Date().toISOString(),
      },
      ...current,
    ]);
    setNewBoardName('');
    setShowNewBoardInput(false);
    selectBoard(storyboard.id);
  }

  async function deleteBoard(id: string) {
    await fetch(`${base}/storyboards/${id}`, { method: 'DELETE' }).catch(() => null);
    setBoards((current) => current.filter((b) => b.id !== id));
    if (selectedId === id) {
      const remaining = boards.filter((b) => b.id !== id);
      selectBoard(remaining[0]?.id ?? null);
    }
  }

  async function saveBoardTitle() {
    if (!board) return;
    const trimmed = boardTitleDraft.trim();
    if (!trimmed || trimmed === board.name) {
      setIsEditingTitle(false);
      return;
    }
    setIsEditingTitle(false);
    setBoard((curr) => (curr ? { ...curr, name: trimmed } : curr));
    setBoards((curr) => curr.map((b) => (b.id === board.id ? { ...b, name: trimmed } : b)));
    await fetch(`${base}/storyboards/${board.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: trimmed }),
    }).catch(() => null);
  }

  async function addScene(initialPrompt?: string) {
    if (!board || addingScene) return;
    setAddingScene(true);
    const r = await fetch(`${base}/storyboards/${board.id}/scenes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(initialPrompt ? { prompt: initialPrompt } : {}),
    })
      .catch(() => null)
      .finally(() => setAddingScene(false));
    if (!r?.ok) {
      show({ tone: 'bad', message: t('addSceneFailed') });
      return;
    }
    const { scene } = (await r.json()) as { scene: SceneView };
    setBoard((current) => (current ? { ...current, scenes: [...current.scenes, scene] } : current));
    setBoards((current) =>
      current.map((b) => (b.id === board.id ? { ...b, sceneCount: b.sceneCount + 1 } : b)),
    );
  }

  async function removeScene(sceneId: string) {
    if (!board) return;
    await fetch(`${base}/storyboards/${board.id}/scenes/${sceneId}`, { method: 'DELETE' }).catch(
      () => null,
    );
    setBoard((current) =>
      current ? { ...current, scenes: current.scenes.filter((s) => s.id !== sceneId) } : current,
    );
    setBoards((current) =>
      current.map((b) =>
        b.id === board.id ? { ...b, sceneCount: Math.max(0, b.sceneCount - 1) } : b,
      ),
    );
  }

  function patchSceneLocal(sceneId: string, patch: Partial<SceneView>) {
    setBoard((current) =>
      current
        ? {
            ...current,
            scenes: current.scenes.map((s) => (s.id === sceneId ? { ...s, ...patch } : s)),
          }
        : current,
    );
  }

  async function saveScenePrompt(sceneId: string, prompt: string) {
    if (!board) return;
    await fetch(`${base}/storyboards/${board.id}/scenes/${sceneId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ prompt }),
    }).catch(() => null);
  }

  async function saveBaseScript(baseScript: string) {
    if (!board) return;
    setBoard((current) => (current ? { ...current, baseScript } : current));
    await fetch(`${base}/storyboards/${board.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ baseScript }),
    }).catch(() => null);
  }

  async function generateScenesFromScript() {
    if (!board || !scriptText.trim()) return;
    setIsPlanningScript(true);
    const r = await fetch(`${base}/storyboards/${board.id}/script-to-scenes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ script: scriptText, replaceExisting: true }),
    }).catch(() => null);
    setIsPlanningScript(false);
    if (!r?.ok) {
      show({ tone: 'bad', message: t('scriptToScenesFailed') });
      return;
    }
    const data = (await r.json()) as {
      storyboard: BoardDetail;
      generatedScenesCount: number;
      appended?: boolean;
    };
    if (data.storyboard) {
      setBoard(data.storyboard);
      setBoards((curr) =>
        curr.map((b) =>
          b.id === board.id ? { ...b, sceneCount: data.storyboard.scenes.length } : b,
        ),
      );
      show({
        tone: 'good',
        message: t(data.appended ? 'scenesAppended' : 'scenesCreated', {
          n: data.generatedScenesCount,
        }),
      });
    }
  }

  async function uploadReference(sceneId: string, file: File) {
    const scene = board?.scenes.find((s) => s.id === sceneId);
    if (!scene || scene.references.length >= VIDEO_REFERENCE_CAP) return;
    const form = new FormData();
    form.set('file', file);
    const r = await fetch(`${base}/references`, { method: 'POST', body: form }).catch(() => null);
    if (!r?.ok) {
      show({ tone: 'bad', message: t('imageUploadFailed') });
      return;
    }
    const { reference } = (await r.json()) as { reference: SceneReference };
    const references = [reference, ...scene.references];
    patchSceneLocal(sceneId, { references });
    if (board) {
      await fetch(`${base}/storyboards/${board.id}/scenes/${sceneId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ references }),
      }).catch(() => null);
    }
    show({ tone: 'good', message: t('imageUploaded') });
  }

  async function removeReference(sceneId: string, key: string) {
    const scene = board?.scenes.find((s) => s.id === sceneId);
    if (!scene || !board) return;
    const references = scene.references.filter((r) => r.key !== key);
    patchSceneLocal(sceneId, { references });
    await fetch(`${base}/storyboards/${board.id}/scenes/${sceneId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ references }),
    }).catch(() => null);
  }

  async function uploadClip(sceneId: string, file: File) {
    if (!board) return;
    const form = new FormData();
    form.set('file', file);
    const r = await fetch(`${base}/storyboards/${board.id}/scenes/${sceneId}/clip`, {
      method: 'POST',
      body: form,
    }).catch(() => null);
    const body = (await r?.json().catch(() => ({}))) as {
      scene?: { videoUrl: string };
      error?: { code: string };
    };
    if (!r?.ok || !body.scene) {
      show({
        tone: 'bad',
        message: body.error?.code
          ? t('clipUploadFailedCode', { code: body.error.code })
          : t('clipUploadFailed'),
      });
      return;
    }
    patchSceneLocal(sceneId, {
      videoUrl: body.scene.videoUrl,
      status: 'complete',
      outputId: null,
      jobId: null,
      error: null,
    });
    show({ tone: 'good', message: t('clipAttached') });
  }

  async function removeClip(sceneId: string) {
    if (!board) return;
    await fetch(`${base}/storyboards/${board.id}/scenes/${sceneId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ clearClip: true }),
    }).catch(() => null);
    patchSceneLocal(sceneId, {
      videoUrl: null,
      status: 'draft',
      outputId: null,
      jobId: null,
      error: null,
    });
  }

  async function generateScene(sceneId: string) {
    if (!board) return;
    patchSceneLocal(sceneId, { status: 'generating', error: null });
    const r = await fetch(`${base}/storyboards/${board.id}/scenes/${sceneId}/generate`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        aspectRatio: selectedAspectRatio,
        targetDurationSeconds: selectedDuration,
        videoModel: selectedModel,
      }),
    }).catch(() => null);
    const body = (await r?.json().catch(() => ({}))) as {
      job?: { id: string };
      error?: { code: string };
    };
    if (!r?.ok || !body.job) {
      patchSceneLocal(sceneId, {
        status: 'failed',
        error: body.error?.code ?? t('startGenerationFailed'),
      });
      return;
    }
    patchSceneLocal(sceneId, { jobId: body.job.id });
  }

  const sceneWaiters = useRef<Record<string, (status: string) => void>>({});

  function waitForSceneSettled(sceneId: string): Promise<string> {
    return new Promise((resolve) => {
      sceneWaiters.current[sceneId] = resolve;
    });
  }

  useEffect(() => {
    if (!board) return;
    for (const scene of board.scenes) {
      const waiter = sceneWaiters.current[scene.id];
      if (waiter && (scene.status === 'complete' || scene.status === 'failed')) {
        delete sceneWaiters.current[scene.id];
        waiter(scene.status);
      }
    }
  }, [board]);

  async function generateAll() {
    if (!board) return;
    const pending = [...board.scenes]
      .filter((s) => s.status !== 'complete' && s.status !== 'generating')
      .sort((a, b) => a.index - b.index);
    if (pending.length === 0) {
      if (board.scenes.every((s) => s.videoUrl)) {
        void assembleBoard();
      }
      return;
    }

    for (const scene of pending) {
      await generateScene(scene.id);
      const status = boardRef.current?.scenes.find((s) => s.id === scene.id)?.status;
      if (status === 'generating') await waitForSceneSettled(scene.id);
    }
  }

  async function onSceneComplete(sceneId: string, jobId: string) {
    const r = await fetch(`${base}/jobs/${jobId}/outputs`).catch(() => null);
    const body = (await r?.json().catch(() => ({}))) as {
      outputs?: Array<{ id: string; media: { url: string } | null }>;
    };
    const output = body.outputs?.[0];
    if (!r?.ok || !output?.media) {
      patchSceneLocal(sceneId, { status: 'failed', error: t('noClipCameBack') });
      return;
    }
    patchSceneLocal(sceneId, {
      status: 'complete',
      videoUrl: output.media.url,
      outputId: output.id,
      error: null,
    });
    if (board) {
      await fetch(`${base}/storyboards/${board.id}/scenes/${sceneId}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          outputId: output.id,
          videoUrl: output.media.url,
          durationSeconds: selectedDuration || SCENE_DURATION_SECONDS,
          status: 'complete',
        }),
      }).catch(() => null);
    }
  }

  function onSceneFailed(sceneId: string) {
    patchSceneLocal(sceneId, { status: 'failed', error: t('generationFailed') });
  }

  async function assembleBoard() {
    if (!board) return;
    setAssembling(true);
    const r = await fetch(`${base}/storyboards/${board.id}/assemble`, { method: 'POST' }).catch(
      () => null,
    );
    const body = (await r?.json().catch(() => ({}))) as {
      job?: { id: string };
      error?: { code: string; issues?: Array<{ message: string }> };
    };
    if (!r?.ok || !body.job) {
      setAssembling(false);
      show({
        tone: 'bad',
        message:
          body.error?.issues?.[0]?.message ??
          (body.error?.code
            ? t('assembleFailedCode', { code: body.error.code })
            : t('assembleFailed')),
      });
      return;
    }
    setAssembleJobId(body.job.id);
  }

  function generateBoard() {
    if (!board) return;
    const empty = board.scenes.find(
      (s) => !s.prompt.trim() && !s.videoUrl && s.references.length === 0,
    );
    if (empty) {
      show({
        tone: 'bad',
        message: t('sceneNeedsInput', { n: empty.index + 1 }),
      });
      return;
    }
    setPendingAssembly(true);
    void generateAll();
  }

  useEffect(() => {
    if (!pendingAssembly || !board) return;
    if (board.scenes.some((s) => s.status === 'generating')) return;
    setPendingAssembly(false);
    const failed = board.scenes.filter((s) => s.status === 'failed');
    if (failed.length > 0) {
      show({
        tone: 'bad',
        message:
          failed.length === 1 ? t('scenesFailedOne') : t('scenesFailedOther', { n: failed.length }),
      });
      return;
    }
    void assembleBoard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, pendingAssembly]);

  useEffect(() => {
    if (!assembleJobId) return;
    const events = new EventSource(`${base}/jobs/${assembleJobId}/events`);
    events.addEventListener('status', (e) => {
      const { job } = JSON.parse((e as MessageEvent<string>).data) as { job: { status: string } };
      if (job.status === 'COMPLETE') {
        events.close();
        void (async () => {
          const r = await fetch(`${base}/jobs/${assembleJobId}/outputs`).catch(() => null);
          const body = (await r?.json().catch(() => ({}))) as {
            outputs?: Array<{ id: string; media: { url: string } | null }>;
          };
          const output = body.outputs?.[0];
          setAssembling(false);
          if (!r?.ok || !output?.media || !board) {
            show({ tone: 'bad', message: t('finalNotBack') });
            return;
          }
          setBoard((current) =>
            current ? { ...current, finalVideoUrl: output.media!.url } : current,
          );
          await fetch(`${base}/storyboards/${board.id}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ finalOutputId: output.id, finalVideoUrl: output.media.url }),
          }).catch(() => null);
          show({ tone: 'good', message: t('finalAssembled') });
        })();
      } else if (['BLOCKED', 'FAILED', 'CANCELLED'].includes(job.status)) {
        events.close();
        setAssembling(false);
        show({ tone: 'bad', message: t('assemblingFailed') });
      }
    });
    return () => events.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, assembleJobId]);

  const readyCount = board?.scenes.filter((s) => s.status === 'complete').length ?? 0;
  const totalScenes = board?.scenes.length ?? 0;
  const pendingCount =
    board?.scenes.filter((s) => s.status !== 'complete' && s.status !== 'generating').length ?? 0;
  // Hidden when unknown or zero: "0 credits" reads as free when the rates simply are not loaded.
  const pendingCredits =
    sceneCost && sceneCost.credits > 0 ? pendingCount * sceneCost.credits : null;
  const busy = pendingAssembly || assembling;

  return (
    <Screen title={t('title')} description={t('subtitle')}>
      <div className="flex items-start gap-6">
        {/* Boards */}
        <aside className="w-60 shrink-0 rounded-2xl border border-line bg-surface p-2">
          <div className="flex h-9 items-center justify-between pl-2">
            <span className="text-label text-muted">{t('storyboards')}</span>
            <button
              type="button"
              onClick={() => setShowNewBoardInput(!showNewBoardInput)}
              className="flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
              aria-label={t('addStoryboardAria')}
              title={t('addStoryboardTitle')}
            >
              <PlusIcon width={16} height={16} />
            </button>
          </div>

          <ul className="mt-1 flex flex-col gap-0.5">
            {boards.map((b) => {
              const isActive = b.id === selectedId;
              return (
                <li key={b.id} className="group relative">
                  <button
                    type="button"
                    onClick={() => selectBoard(b.id)}
                    aria-current={isActive ? 'true' : undefined}
                    className={cx(
                      'flex h-9 w-full items-center justify-between gap-2 rounded-lg pr-9 pl-2 text-left text-label transition-colors focus-visible:outline-2 focus-visible:outline-accent',
                      isActive
                        ? 'bg-raised font-medium text-ink'
                        : 'text-muted hover:bg-raised/60 hover:text-ink',
                    )}
                  >
                    <span className="truncate">{b.name}</span>
                    <span className="font-mono text-caption text-faint tabular-nums">
                      {b.sceneCount}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(b)}
                    className="absolute top-1/2 right-1 flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-faint opacity-0 transition-[opacity,color] group-hover:opacity-100 hover:text-bad focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-accent"
                    aria-label={t('deleteBoardAria', { name: b.name })}
                  >
                    <CloseIcon width={14} height={14} />
                  </button>
                </li>
              );
            })}
          </ul>

          {(showNewBoardInput || boards.length === 0) && (
            <div className="mt-2 flex items-center gap-2 border-t border-line pt-2">
              <input
                value={newBoardName}
                onChange={(e) => setNewBoardName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void createBoard();
                  if (e.key === 'Escape') setShowNewBoardInput(false);
                }}
                placeholder={t('newBoardPlaceholder')}
                aria-label={t('newBoardPlaceholder')}
                autoFocus
                className="h-9 w-full rounded-lg border border-line bg-canvas px-3 text-label text-ink outline-none placeholder:text-faint focus:border-accent/70"
              />
              <Button
                variant="secondary"
                className="size-9 shrink-0 rounded-lg px-0"
                onClick={() => void createBoard()}
                disabled={creating || !newBoardName.trim()}
                aria-label={t('createBoardAria')}
              >
                <PlusIcon width={16} height={16} />
              </Button>
            </div>
          )}
        </aside>

        {/* The selected board */}
        <section className="min-w-0 flex-1">
          {!board ? (
            <div className="rounded-2xl border border-line bg-surface">
              {loadingBoard ? (
                <p className="px-5 py-8 text-body text-muted">{t('loadingBoard')}</p>
              ) : boards.length === 0 ? (
                <EmptyState
                  title={t('noBoardsTitle')}
                  description={t('createFirst')}
                  action={
                    <Button variant="secondary" onClick={() => setShowNewBoardInput(true)}>
                      {t('createStoryboard')}
                    </Button>
                  }
                />
              ) : (
                <EmptyState title={t('selectBoard')} description={t('selectBoardHint')} />
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Board name and the settings every scene is filmed with */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                {isEditingTitle ? (
                  <input
                    value={boardTitleDraft}
                    onChange={(e) => setBoardTitleDraft(e.target.value)}
                    onBlur={() => void saveBoardTitle()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') void saveBoardTitle();
                      if (e.key === 'Escape') setIsEditingTitle(false);
                    }}
                    aria-label={t('clickToRename')}
                    autoFocus
                    className="h-9 rounded-lg border border-line bg-raised px-3 text-title font-medium text-ink outline-none focus:border-accent/70"
                  />
                ) : (
                  <h2>
                    <button
                      type="button"
                      onClick={() => setIsEditingTitle(true)}
                      title={t('clickToRename')}
                      className="rounded-lg px-1 text-title font-medium text-ink transition-colors hover:bg-raised focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      {board.name}
                    </button>
                  </h2>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <ToolbarSelect
                    label={t('modelAria')}
                    value={selectedModel}
                    onChange={(v) => setSelectedModel(v as typeof selectedModel)}
                    options={[
                      { value: 'gemini-omni-1.1-flash', label: 'Gemini Omni Flash' },
                      { value: 'veo-3.1-lite', label: 'Veo 3.1 Lite' },
                    ]}
                  />
                  <ToolbarSelect
                    label={t('aspectAria')}
                    value={selectedAspectRatio}
                    onChange={(v) => setSelectedAspectRatio(v as typeof selectedAspectRatio)}
                    options={['16:9', '9:16', '1:1', '4:5'].map((r) => ({ value: r, label: r }))}
                  />
                  <ToolbarSelect
                    label={t('durationAria')}
                    value={String(selectedDuration)}
                    onChange={(v) => setSelectedDuration(Number(v))}
                    options={[8, 16, 24].map((n) => ({
                      value: String(n),
                      label: t('durationSeconds', { n }),
                    }))}
                  />
                  <button
                    type="button"
                    onClick={generateBoard}
                    disabled={busy || totalScenes === 0}
                    className={cx(
                      'flex h-9 items-center gap-2 rounded-lg px-4 text-label font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
                      busy
                        ? 'cursor-wait bg-ink/70 text-canvas'
                        : totalScenes === 0
                          ? 'cursor-not-allowed bg-raised text-faint'
                          : 'bg-ink text-canvas hover:bg-ink/90',
                    )}
                  >
                    <span>
                      {assembling
                        ? t('assembling')
                        : pendingAssembly
                          ? t('filming')
                          : pendingCount > 0
                            ? t(pendingCount === 1 ? 'generateAllOne' : 'generateAllOther', {
                                n: pendingCount,
                              })
                            : t('assemble')}
                    </span>
                    {!busy && pendingCount > 0 && pendingCredits !== null && (
                      <span className="font-mono text-caption tabular-nums opacity-70">
                        {t('costCredits', { n: pendingCredits })}
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {/* The story every scene is filmed against */}
              <div className="rounded-2xl border border-line bg-surface px-4 py-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-label font-medium text-ink">{t('scriptHeading')}</span>
                    {board.baseScript && <Badge>{t('scriptActive')}</Badge>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setScriptOpen(!scriptOpen)}
                    aria-expanded={scriptOpen}
                    className="rounded-md px-2 py-1 text-label text-muted transition-colors hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    {scriptOpen
                      ? t('hideScript')
                      : board.baseScript
                        ? t('editScript')
                        : t('followScript')}
                  </button>
                </div>

                {scriptOpen && (
                  <div className="mt-3 flex flex-col gap-3">
                    <p className="max-w-prose text-caption text-muted">{t('scriptHelp')}</p>
                    <textarea
                      value={scriptText}
                      onChange={(e) => setScriptText(e.target.value)}
                      placeholder={t('scriptPlaceholder')}
                      aria-label={t('scriptHeading')}
                      rows={4}
                      className="w-full resize-none rounded-lg border border-line bg-canvas p-3 text-label text-ink outline-none placeholder:text-faint focus:border-accent/70"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-caption text-faint">{t('continuityNote')}</span>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="quiet"
                          className="h-9 rounded-lg px-3 text-label"
                          onClick={() => void saveBaseScript(scriptText)}
                        >
                          {t('saveScript')}
                        </Button>
                        <Button
                          variant="secondary"
                          className="h-9 rounded-lg px-3 text-label"
                          disabled={isPlanningScript || !scriptText.trim()}
                          onClick={() => void generateScenesFromScript()}
                        >
                          {isPlanningScript ? t('breakingIntoScenes') : t('generateFromScript')}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Left to right: what went in, what each scene became, and the joined result. One
                  row per scene keeps an input level with its own clip. */}
              <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
                <div className="flex min-w-0 flex-col gap-3">
                  <div className="hidden grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)] gap-2 px-1 md:grid">
                    <StageHeading title={t('stageInputs')} hint={t('stageInputsHint')} />
                    <span />
                    <StageHeading title={t('stageClips')} hint={t('stageClipsHint')} />
                  </div>

                  {board.scenes.map((scene) => (
                    <SceneRow
                      key={scene.id}
                      base={base}
                      scene={scene}
                      // The same rule the server applies (scene-intent.ts): a start picture of its
                      // own, or the previous scene's last frame, plus a keyframe on the next scene.
                      endsOnNext={
                        (scene.references.length > 0 ||
                          board.scenes.some(
                            (s) => s.index === scene.index - 1 && Boolean(s.videoUrl),
                          )) &&
                        board.scenes.some(
                          (s) => s.index === scene.index + 1 && s.references.length > 0,
                        )
                      }
                      onPromptChange={(prompt) => patchSceneLocal(scene.id, { prompt })}
                      onPromptSave={(prompt) => void saveScenePrompt(scene.id, prompt)}
                      onUploadReference={(file) => void uploadReference(scene.id, file)}
                      onRemoveReference={(key) => void removeReference(scene.id, key)}
                      onUploadClip={(file) => void uploadClip(scene.id, file)}
                      onRemoveClip={() => void removeClip(scene.id)}
                      onGenerate={() => void generateScene(scene.id)}
                      onRemove={() => void removeScene(scene.id)}
                      onComplete={(jobId) => void onSceneComplete(scene.id, jobId)}
                      onFailed={() => onSceneFailed(scene.id)}
                    />
                  ))}

                  <button
                    type="button"
                    onClick={() => void addScene()}
                    disabled={addingScene}
                    className="flex h-12 items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-label text-muted transition-colors hover:border-faint hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-50"
                  >
                    <PlusIcon width={16} height={16} />
                    {t('addScene')}
                  </button>
                </div>

                <FinalStage
                  scenes={board.scenes}
                  finalVideoUrl={board.finalVideoUrl}
                  readyCount={readyCount}
                  totalScenes={totalScenes}
                  assembling={assembling}
                  canAssemble={totalScenes > 0 && board.scenes.every((s) => s.videoUrl)}
                  onAssemble={() => void assembleBoard()}
                />
              </div>
            </div>
          )}
        </section>
      </div>

      <Dialog
        open={confirmDelete !== null}
        onClose={() => setConfirmDelete(null)}
        title={t('deleteBoardTitle', { name: confirmDelete?.name ?? '' })}
        description={t('deleteBoardBody', { n: confirmDelete?.sceneCount ?? 0 })}
        footer={
          <>
            <Button variant="quiet" onClick={() => setConfirmDelete(null)}>
              {t('cancel')}
            </Button>
            <Button
              variant="secondary"
              className="text-bad"
              onClick={() => {
                const target = confirmDelete;
                setConfirmDelete(null);
                if (target) void deleteBoard(target.id);
              }}
            >
              {t('deleteConfirm')}
            </Button>
          </>
        }
      >
        {null}
      </Dialog>
    </Screen>
  );
}

/** A scene number set like a clapperboard slate: SC 01, SC 02. */
function slate(index: number) {
  return String(index + 1).padStart(2, '0');
}

function ToolbarSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <span className="relative inline-flex">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 cursor-pointer appearance-none rounded-lg border border-line bg-surface pr-8 pl-3 text-label text-ink outline-none transition-colors hover:border-faint focus:border-accent/70"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-faint"
      >
        <ChevronDownIcon width={14} height={14} />
      </span>
    </span>
  );
}

function StageHeading({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="text-label font-medium text-ink">{title}</span>
      <span className="truncate text-caption text-faint">{hint}</span>
    </div>
  );
}

function ArrowRight() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 12h14m-5-5 5 5-5 5"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const STATUS_STYLE: Record<
  SceneStatus,
  { label: 'statusDraft' | 'statusGenerating' | 'statusComplete' | 'statusFailed'; dot: string }
> = {
  draft: { label: 'statusDraft', dot: 'bg-faint' },
  // The only thing on the page that moves on its own, because it is live.
  generating: { label: 'statusGenerating', dot: 'animate-pulse bg-hot' },
  complete: { label: 'statusComplete', dot: 'bg-good' },
  failed: { label: 'statusFailed', dot: 'bg-bad' },
};

/** One scene, left to right: what the creator gave it, then the clip it became. */
function SceneRow({
  base,
  scene,
  onPromptChange,
  onPromptSave,
  onUploadReference,
  onRemoveReference,
  onUploadClip,
  onRemoveClip,
  onGenerate,
  onRemove,
  onComplete,
  onFailed,
  endsOnNext,
}: {
  base: string;
  scene: SceneView;
  /** This scene will be filmed to end on the next scene's keyframe. */
  endsOnNext: boolean;
  onPromptChange: (prompt: string) => void;
  onPromptSave: (prompt: string) => void;
  onUploadReference: (file: File) => void;
  onRemoveReference: (key: string) => void;
  onUploadClip: (file: File) => void;
  onRemoveClip: () => void;
  onGenerate: () => void;
  onRemove: () => void;
  onComplete: (jobId: string) => void;
  onFailed: () => void;
}) {
  const t = useT(storyboardWorkspaceMessages);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const clipInputRef = useRef<HTMLInputElement>(null);
  const jobId = scene.jobId;
  const uploaded = Boolean(scene.videoUrl) && !scene.outputId;
  const primaryImage = scene.references[0];
  // Fixed box, media fitted inside it uncropped: the clip's real shape, not the toolbar's.
  const frame = 'h-40 w-32';
  const status = STATUS_STYLE[scene.status];
  const sceneName = t('sceneLabel', { n: scene.index + 1 });

  useEffect(() => {
    if (!jobId || scene.status !== 'generating') return;
    const events = new EventSource(`${base}/jobs/${jobId}/events`);
    events.addEventListener('status', (e) => {
      const { job } = JSON.parse((e as MessageEvent<string>).data) as {
        job: { status: string };
      };
      if (job.status === 'COMPLETE') {
        events.close();
        onComplete(jobId);
      } else if (['BLOCKED', 'FAILED', 'CANCELLED'].includes(job.status)) {
        events.close();
        onFailed();
      }
    });
    return () => events.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, jobId, scene.status]);

  const source = uploaded
    ? t('sourceUploaded')
    : primaryImage
      ? t('sourceImage')
      : scene.index > 0
        ? t('sourceContinues', { n: scene.index })
        : t('sourceWords');

  const linkClass =
    'rounded text-caption text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent';

  return (
    <div className="grid grid-cols-1 items-stretch gap-2 md:grid-cols-[minmax(0,1fr)_2rem_minmax(0,1fr)]">
      {/* Input */}
      <div className="group flex gap-3 rounded-2xl border border-line bg-surface p-3">
        <div className={cx('relative shrink-0 overflow-hidden rounded bg-canvas', frame)}>
          {uploaded && scene.videoUrl ? (
            <video src={scene.videoUrl} muted playsInline className="size-full object-contain" />
          ) : primaryImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={primaryImage.url}
              alt={t('sceneInputAlt', { n: scene.index + 1 })}
              className="size-full object-contain"
            />
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex size-full flex-col items-center justify-center gap-1 text-caption text-faint transition-colors hover:bg-raised hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
            >
              <PlusIcon width={16} height={16} />
              {t('image')}
            </button>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex h-7 items-center justify-between">
            <span className="font-mono text-label text-muted tabular-nums" title={sceneName}>
              {t('slate', { n: slate(scene.index) })}
            </span>
            <button
              type="button"
              onClick={onRemove}
              className="flex size-7 items-center justify-center rounded-md text-faint opacity-0 transition-[opacity,color] group-hover:opacity-100 hover:text-bad focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-accent"
              aria-label={t('removeSceneAria', { n: scene.index + 1 })}
            >
              <CloseIcon width={14} height={14} />
            </button>
          </div>

          {uploaded ? (
            <p className="text-caption text-muted">{t('uploadedClipNote')}</p>
          ) : (
            <textarea
              value={scene.prompt}
              onChange={(e) => onPromptChange(e.target.value)}
              onBlur={(e) => onPromptSave(e.target.value)}
              placeholder={t('scenePromptPlaceholder')}
              aria-label={sceneName}
              rows={3}
              className="w-full flex-1 resize-none rounded-lg border border-line bg-canvas px-3 py-2 text-label text-ink outline-none placeholder:text-faint focus:border-accent/70"
            />
          )}

          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {uploaded ? (
              <button type="button" onClick={onRemoveClip} className={linkClass}>
                {t('removeClip')}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className={linkClass}
                >
                  {primaryImage ? t('replaceImage') : t('addImage')}
                </button>
                {primaryImage && (
                  <button
                    type="button"
                    onClick={() => onRemoveReference(primaryImage.key)}
                    className={cx(linkClass, 'hover:text-bad')}
                  >
                    {t('removeImage')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => clipInputRef.current?.click()}
                  className={linkClass}
                >
                  {t('useOwnClip')}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Connector */}
      <div className="hidden items-center justify-center text-faint md:flex">
        <ArrowRight />
      </div>

      {/* Clip */}
      <div className="flex gap-3 rounded-2xl border border-line bg-surface p-3">
        <div className={cx('relative shrink-0 overflow-hidden rounded bg-canvas', frame)}>
          {scene.videoUrl ? (
            <video
              key={scene.videoUrl}
              src={scene.videoUrl}
              controls
              playsInline
              className="size-full object-contain"
            />
          ) : (
            <div className="flex size-full items-center justify-center p-2 text-center text-caption text-faint">
              {scene.status === 'generating' ? t('filming') : t('noClipYet')}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex h-7 items-center gap-2">
            <span className={cx('size-2 rounded-full', status.dot)} aria-hidden />
            <span className="text-label font-medium text-ink">{t(status.label)}</span>
          </div>
          <p className="text-caption text-muted">{source}</p>
          {/* Mirrors sceneVideoInput: a scene filmed from a picture lands on the next scene's own
              keyframe, so the cut between them is seamless. */}
          {!uploaded && endsOnNext ? (
            <p className="text-caption text-muted">{t('endsOnNext', { n: scene.index + 2 })}</p>
          ) : null}
          {scene.error && <p className="text-caption text-bad">{scene.error}</p>}

          {!uploaded && (
            <button
              type="button"
              onClick={onGenerate}
              disabled={scene.status === 'generating'}
              className="mt-auto h-9 w-full rounded-lg border border-line bg-raised text-label font-medium text-ink transition-colors hover:border-faint focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-wait disabled:opacity-60"
            >
              {scene.status === 'generating'
                ? t('filming')
                : scene.status === 'complete'
                  ? t('regenerate')
                  : scene.status === 'failed'
                    ? t('tryAgain')
                    : t('generate')}
            </button>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUploadReference(file);
          e.target.value = '';
        }}
      />
      <input
        ref={clipInputRef}
        type="file"
        accept="video/mp4"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onUploadClip(file);
          e.target.value = '';
        }}
      />
    </div>
  );
}

/** The joined result, kept in view while scenes are worked on: the one place the lime lives. */
function FinalStage({
  scenes,
  finalVideoUrl,
  readyCount,
  totalScenes,
  assembling,
  canAssemble,
  onAssemble,
}: {
  scenes: SceneView[];
  finalVideoUrl: string | null;
  readyCount: number;
  totalScenes: number;
  assembling: boolean;
  canAssemble: boolean;
  onAssemble: () => void;
}) {
  const t = useT(storyboardWorkspaceMessages);
  const readyLabel =
    totalScenes === 1
      ? t('sceneReadyOfOne', { ready: readyCount })
      : t('scenesReady', { ready: readyCount, total: totalScenes });
  return (
    <aside className="flex flex-col gap-3 xl:sticky xl:top-4">
      <div className="px-1">
        <StageHeading title={t('stageFinal')} hint={t('stageFinalHint')} />
      </div>

      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-4">
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-caption">
            <span className="text-muted">{readyLabel}</span>
            <span className="font-mono text-faint tabular-nums">
              {readyCount}/{totalScenes}
            </span>
          </div>
          <Progress value={readyCount} max={Math.max(1, totalScenes)} label={readyLabel} />
        </div>

        {finalVideoUrl ? (
          <video
            key={finalVideoUrl}
            src={finalVideoUrl}
            controls
            playsInline
            className="max-h-[70vh] w-full rounded-lg bg-canvas object-contain"
          />
        ) : (
          <div className="flex aspect-[9/16] max-h-[50vh] w-full flex-col justify-between rounded-lg border border-dashed border-line p-4">
            {/* The strip the final will be cut from, one slate per scene. */}
            <ol className="flex flex-wrap gap-1.5">
              {scenes.map((s) => (
                <li
                  key={s.id}
                  className={cx(
                    'flex h-7 items-center gap-1.5 rounded-md border px-2 font-mono text-caption tabular-nums',
                    s.status === 'complete'
                      ? 'border-line bg-raised text-ink'
                      : 'border-line/60 text-faint',
                  )}
                >
                  <span
                    className={cx('size-1.5 rounded-full', STATUS_STYLE[s.status].dot)}
                    aria-hidden
                  />
                  {t('slate', { n: slate(s.index) })}
                </li>
              ))}
            </ol>
            <div>
              <p className="text-label text-muted">
                {assembling ? t('joiningScenes') : t('finalAppearsHere')}
              </p>
              {!assembling && <p className="mt-1 text-caption text-faint">{t('finalHint')}</p>}
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={onAssemble}
          disabled={!canAssemble || assembling}
          className={cx(
            'h-11 rounded-xl text-body font-medium transition-[background-color,color,filter] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
            !canAssemble || assembling
              ? 'cursor-not-allowed bg-raised text-faint'
              : 'bg-accent text-accent-ink hover:brightness-105',
          )}
        >
          {assembling ? t('assembling') : finalVideoUrl ? t('reassemble') : t('assembleFinal')}
        </button>

        {finalVideoUrl && (
          <a
            href={finalVideoUrl}
            download
            className="flex h-9 items-center justify-center rounded-lg border border-line text-label text-ink transition-colors hover:border-faint focus-visible:outline-2 focus-visible:outline-accent"
          >
            {t('download')}
          </a>
        )}
      </div>
    </aside>
  );
}
