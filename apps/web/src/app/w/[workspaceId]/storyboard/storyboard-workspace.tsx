'use client';

import { Badge, Button, CloseIcon, PlusIcon, cx, useToast } from '@cgp/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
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
  const [costPerScene, setCostPerScene] = useState<number | null>(null);
  const [pendingAssembly, setPendingAssembly] = useState(false);
  const [assembling, setAssembling] = useState(false);
  const [assembleJobId, setAssembleJobId] = useState<string | null>(null);
  const [newBoardName, setNewBoardName] = useState('');
  const [creating, setCreating] = useState(false);
  const [showNewBoardInput, setShowNewBoardInput] = useState(false);

  // Model, aspect ratio, duration dropdown options
  const [selectedModel, setSelectedModel] = useState<'gemini-omni-1.1-flash' | 'veo-3.1-lite'>('gemini-omni-1.1-flash');
  const [selectedAspectRatio, setSelectedAspectRatio] = useState<'16:9' | '9:16' | '1:1' | '4:5'>('16:9');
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
        r.ok ? ((await r.json()) as { estimate: { videoSeconds: number } }) : null,
      )
      .then((body) => setCostPerScene(body?.estimate.videoSeconds ?? null))
      .catch(() => setCostPerScene(null));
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
      { id: storyboard.id, name: storyboard.name, sceneCount: 0, createdAt: new Date().toISOString() },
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
    if (!board) return;
    const r = await fetch(`${base}/storyboards/${board.id}/scenes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(initialPrompt ? { prompt: initialPrompt } : {}),
    }).catch(() => null);
    if (!r?.ok) return;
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
        curr.map((b) => (b.id === board.id ? { ...b, sceneCount: data.storyboard.scenes.length } : b)),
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
      show({ tone: 'bad', message: body.error?.code
          ? t('clipUploadFailedCode', { code: body.error.code })
          : t('clipUploadFailed') });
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
    const empty = board.scenes.find((s) => !s.prompt.trim() && !s.videoUrl && s.references.length === 0);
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
          failed.length === 1
            ? t('scenesFailedOne')
            : t('scenesFailedOther', { n: failed.length }),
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

  // Approximate dollar cost matching the screenshot ($1.63 per scene, e.g. 3 * 1.63 = $4.89)
  const costDollars = (pendingCount * 1.63).toFixed(2);

  return (
    <div className="flex flex-col gap-5">
      {/* Page Title & Boards Counter */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{t('title')}</h1>
          <p className="mt-0.5 text-xs text-muted">{t('subtitle')}</p>
        </div>
        <div className="text-xs font-normal text-muted/70">
          {boards.length === 1 ? t('boardCountOne') : t('boardCountOther', { n: boards.length })}
        </div>
      </div>

      {/* Subheader: Folder Tab */}
      <div className="flex items-center gap-2 border-b border-line/40 pb-2">
        <button
          type="button"
          className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-ink transition-colors hover:bg-raised"
        >
          <span className="text-sm">📁</span>
          <span>{t('yourStoryboards')}</span>
        </button>
      </div>

      {/* Main Grid: Left Sidebar & Storyboard Canvas */}
      <div className="flex gap-6 items-start">
        {/* Left Sidebar */}
        <aside className="w-60 shrink-0 rounded-2xl border border-line/80 bg-[#121316] p-3 shadow-xl">
          <div className="flex items-center justify-between px-1 pb-2">
            <span className="text-xs font-medium tracking-wide text-muted">{t('storyboards')}</span>
            <button
              type="button"
              onClick={() => setShowNewBoardInput(!showNewBoardInput)}
              className="flex size-6 items-center justify-center rounded-md text-muted transition-colors hover:bg-raised hover:text-ink"
              aria-label={t('addStoryboardAria')}
              title={t('addStoryboardTitle')}
            >
              <PlusIcon width={14} height={14} />
            </button>
          </div>

          <div className="flex flex-col gap-1">
            {boards.map((b) => {
              const isActive = b.id === selectedId;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => selectBoard(b.id)}
                  className={cx(
                    'group flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs transition-colors',
                    isActive
                      ? 'bg-[#1e1f26] font-medium text-ink shadow-sm ring-1 ring-white/10'
                      : 'text-muted hover:bg-raised/60 hover:text-ink',
                  )}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span className="text-xs opacity-80">📁</span>
                    <span className="truncate">{b.name}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span
                      className={cx(
                        'rounded px-1.5 py-0.5 text-[10px] font-mono',
                        isActive ? 'bg-line/80 text-ink' : 'bg-canvas text-muted',
                      )}
                    >
                      {b.sceneCount}
                    </span>
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation();
                        void deleteBoard(b.id);
                      }}
                      className="hidden cursor-pointer text-faint hover:text-bad group-hover:inline-flex"
                      aria-label={t('deleteBoardAria', { name: b.name })}
                    >
                      <CloseIcon width={12} height={12} />
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {/* New Board Input */}
          {(showNewBoardInput || boards.length === 0) && (
            <div className="mt-3 flex items-center gap-1.5 border-t border-line/40 pt-3">
              <input
                value={newBoardName}
                onChange={(e) => setNewBoardName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void createBoard();
                }}
                placeholder={t('newBoardPlaceholder')}
                autoFocus
                className="h-8 w-full rounded-lg border border-line bg-canvas px-2.5 text-xs text-ink outline-none placeholder:text-faint focus:border-lime/80"
              />
              <Button
                variant="secondary"
                className="h-8 w-8 shrink-0 px-0"
                onClick={() => void createBoard()}
                disabled={creating || !newBoardName.trim()}
                aria-label={t('createBoardAria')}
              >
                <PlusIcon width={14} height={14} />
              </Button>
            </div>
          )}
        </aside>

        {/* Main Storyboard Canvas */}
        <section className="min-w-0 flex-1">
          {!board ? (
            <div className="flex h-64 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-xs text-muted">
              {loadingBoard ? (
                <span>{t('loadingBoard')}</span>
              ) : boards.length === 0 ? (
                <>
                  <span>{t('createFirst')}</span>
                  <Button variant="secondary" onClick={() => setShowNewBoardInput(true)}>
                    {t('createStoryboard')}
                  </Button>
                </>
              ) : (
                <span>{t('selectBoard')}</span>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              {/* Board Header & Controls Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Title */}
                <div className="flex items-center gap-2">
                  {isEditingTitle ? (
                    <input
                      value={boardTitleDraft}
                      onChange={(e) => setBoardTitleDraft(e.target.value)}
                      onBlur={() => void saveBoardTitle()}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void saveBoardTitle();
                        if (e.key === 'Escape') setIsEditingTitle(false);
                      }}
                      autoFocus
                      className="rounded border border-line bg-raised px-2 py-0.5 text-lg font-bold text-ink outline-none focus:border-lime"
                    />
                  ) : (
                    <h2
                      onClick={() => setIsEditingTitle(true)}
                      title={t('clickToRename')}
                      className="cursor-pointer text-lg font-bold text-ink hover:text-white"
                    >
                      {board.name}
                    </h2>
                  )}
                </div>

                {/* Right controls: Model, Aspect Ratio, Duration, Generate, Toggle, Timeline */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {/* Model Dropdown */}
                  <div className="relative">
                    <select
                      value={selectedModel}
                      onChange={(e) => setSelectedModel(e.target.value as typeof selectedModel)}
                      className="h-8 cursor-pointer rounded-lg border border-line bg-[#16171b] px-2.5 py-1 text-xs text-ink outline-none transition-colors hover:border-muted/60"
                    >
                      <option value="gemini-omni-1.1-flash">Seedance 2.5</option>
                      <option value="veo-3.1-lite">Veo 3.1 Lite</option>
                    </select>
                  </div>

                  {/* Aspect Ratio Dropdown */}
                  <div className="relative">
                    <select
                      value={selectedAspectRatio}
                      onChange={(e) => setSelectedAspectRatio(e.target.value as typeof selectedAspectRatio)}
                      className="h-8 cursor-pointer rounded-lg border border-line bg-[#16171b] px-2.5 py-1 text-xs text-ink outline-none transition-colors hover:border-muted/60"
                    >
                      <option value="16:9">▭ 16:9</option>
                      <option value="9:16">▯ 9:16</option>
                      <option value="1:1">□ 1:1</option>
                      <option value="4:5">▭ 4:5</option>
                    </select>
                  </div>

                  {/* Duration Dropdown */}
                  <div className="relative">
                    <select
                      value={selectedDuration}
                      onChange={(e) => setSelectedDuration(Number(e.target.value))}
                      className="h-8 cursor-pointer rounded-lg border border-line bg-[#16171b] px-2.5 py-1 text-xs text-ink outline-none transition-colors hover:border-muted/60"
                    >
                      <option value={8}>{t('durationSeconds', { n: 8 })}</option>
                      <option value={16}>{t('durationSeconds', { n: 16 })}</option>
                      <option value={24}>{t('durationSeconds', { n: 24 })}</option>
                    </select>
                  </div>

                  {/* Generate all Button - Vibrant Neon Green matching the screenshot */}
                  <button
                    type="button"
                    onClick={generateBoard}
                    disabled={pendingAssembly || assembling || totalScenes === 0}
                    className={cx(
                      'flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold shadow-md transition-all',
                      pendingAssembly || assembling
                        ? 'cursor-wait bg-lime/70 text-black'
                        : totalScenes === 0
                          ? 'cursor-not-allowed bg-raised text-faint'
                          : 'bg-lime text-black hover:bg-[#c9ff33] active:scale-95 shadow-lime/20',
                    )}
                  >
                    <span>▶</span>
                    <span>
                      {assembling
                        ? t('assembling')
                        : pendingAssembly
                          ? t('filming')
                          : pendingCount > 0
                            ? t('generateAll', { n: pendingCount })
                            : t('assemble')}
                    </span>
                    {!assembling && !pendingAssembly && pendingCount > 0 && (
                      <span className="font-mono text-[11px] opacity-80">· ${costDollars}</span>
                    )}
                  </button>

                </div>
              </div>

              {/* Google Flow Script to Follow & Director Bar */}
              <div className="rounded-xl border border-line/60 bg-[#141519] p-3 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm">📜</span>
                    <span className="font-medium text-ink">{t('scriptHeading')}</span>
                    {board.baseScript && <Badge tone="accent">{t('scriptActive')}</Badge>}
                  </div>
                  <button
                    type="button"
                    onClick={() => setScriptOpen(!scriptOpen)}
                    className="text-xs text-accent hover:underline"
                  >
                    {scriptOpen ? t('hideScript') : board.baseScript ? t('editScript') : t('followScript')}
                  </button>
                </div>

                {scriptOpen && (
                  <div className="mt-3 flex flex-col gap-2">
                    <p className="text-[11px] text-muted">{t('scriptHelp')}</p>
                    <textarea
                      value={scriptText}
                      onChange={(e) => setScriptText(e.target.value)}
                      placeholder={t('scriptPlaceholder')}
                      rows={3}
                      className="w-full resize-none rounded-lg border border-line bg-canvas p-2.5 text-xs text-ink outline-none placeholder:text-faint focus:border-accent/70"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[11px] text-faint">
                        <span>{t('continuityNote')}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          variant="secondary"
                          className="h-7 text-xs"
                          onClick={() => void saveBaseScript(scriptText)}
                        >
                          {t('saveScript')}
                        </Button>
                        <Button
                          variant="primary"
                          className="h-7 text-xs"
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

              {/* The whole process, left to right: what went in, what each scene became, and the
                  joined result. One row per scene keeps an input level with its own clip. */}
              <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(18rem,1fr)]">
                <div className="flex min-w-0 flex-col gap-3">
                  <div className="hidden grid-cols-[minmax(0,1fr)_1.75rem_minmax(0,1fr)] gap-2 px-1 md:grid">
                    <StageHeading step={1} title={t('stageInputs')} hint={t('stageInputsHint')} />
                    <span />
                    <StageHeading step={2} title={t('stageClips')} hint={t('stageClipsHint')} />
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
                    className="flex h-14 items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line/80 text-xs font-medium text-muted transition-colors hover:border-muted hover:bg-[#16171b] hover:text-ink"
                  >
                    <PlusIcon width={16} height={16} />
                    {t('addScene')}
                  </button>
                </div>

                <FinalStage
                  finalVideoUrl={board.finalVideoUrl}
                  readyCount={readyCount}
                  totalScenes={totalScenes}
                  assembling={assembling}
                  canAssemble={totalScenes > 0 && board.scenes.every((s) => s.videoUrl)}
                  onAssemble={() => void assembleBoard()}
                  onSendToTimeline={() =>
                    show({
                      tone: 'good',
                      message: t('sentToTimeline'),
                    })
                  }
                />
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function StageHeading({ step, title, hint }: { step: number; title: string; hint: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-raised font-mono text-[10px] text-muted">
        {step}
      </span>
      <span className="text-xs font-semibold uppercase tracking-wider text-ink">{title}</span>
      <span className="truncate text-[11px] text-faint">{hint}</span>
    </div>
  );
}

function ArrowRight() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 12h14m-5-5 5 5-5 5"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const STATUS_STYLE: Record<
  SceneStatus,
  { label: 'statusDraft' | 'statusGenerating' | 'statusComplete' | 'statusFailed'; dot: string; ring: string }
> = {
  draft: { label: 'statusDraft', dot: 'bg-faint', ring: 'border-line/80' },
  generating: { label: 'statusGenerating', dot: 'animate-pulse bg-amber-400', ring: 'border-amber-400/40' },
  complete: { label: 'statusComplete', dot: 'bg-lime', ring: 'border-lime/40' },
  failed: { label: 'statusFailed', dot: 'bg-red-400', ring: 'border-red-500/40' },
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

  return (
    <div className="grid grid-cols-1 items-stretch gap-2 md:grid-cols-[minmax(0,1fr)_1.75rem_minmax(0,1fr)]">
      {/* 1 · Input */}
      <div className="group flex gap-3 rounded-2xl border border-line/80 bg-[#121316] p-3">
        <div className={cx('relative shrink-0 overflow-hidden rounded-lg bg-black', frame)}>
          {uploaded && scene.videoUrl ? (
            <video src={scene.videoUrl} muted playsInline className="size-full object-contain" />
          ) : primaryImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={primaryImage.url} alt={t('sceneInputAlt', { n: scene.index + 1 })} className="size-full object-contain" />
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex size-full flex-col items-center justify-center gap-1 text-[10px] text-faint transition-colors hover:bg-raised hover:text-ink"
            >
              <PlusIcon width={14} height={14} />
              {t('image')}
            </button>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-ink">{t('sceneLabel', { n: scene.index + 1 })}</span>
            <button
              type="button"
              onClick={onRemove}
              className="flex size-5 items-center justify-center rounded text-faint opacity-0 transition-opacity hover:text-bad focus:opacity-100 group-hover:opacity-100"
              aria-label={t('removeSceneAria', { n: scene.index + 1 })}
            >
              <CloseIcon width={12} height={12} />
            </button>
          </div>

          {uploaded ? (
            <p className="text-[11px] text-muted">{t('uploadedClipNote')}</p>
          ) : (
            <textarea
              value={scene.prompt}
              onChange={(e) => onPromptChange(e.target.value)}
              onBlur={(e) => onPromptSave(e.target.value)}
              placeholder={t('scenePromptPlaceholder')}
              rows={3}
              className="w-full flex-1 resize-none rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink outline-none placeholder:text-faint focus:border-accent/70"
            />
          )}

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
            {uploaded ? (
              <button type="button" onClick={onRemoveClip} className="text-accent hover:underline">
                {t('removeClip')}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-faint transition-colors hover:text-ink"
                >
                  {primaryImage ? t('replaceImage') : t('addImage')}
                </button>
                {primaryImage && (
                  <button
                    type="button"
                    onClick={() => onRemoveReference(primaryImage.key)}
                    className="text-faint transition-colors hover:text-bad"
                  >
                    {t('removeImage')}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => clipInputRef.current?.click()}
                  className="text-faint transition-colors hover:text-ink"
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

      {/* 2 · Clip */}
      <div className={cx('flex gap-3 rounded-2xl border bg-[#121316] p-3', status.ring)}>
        <div className={cx('relative shrink-0 overflow-hidden rounded-lg bg-black', frame)}>
          {scene.videoUrl ? (
            <video key={scene.videoUrl} src={scene.videoUrl} controls playsInline className="size-full object-contain" />
          ) : (
            <div className="flex size-full items-center justify-center p-2 text-center text-[10px] text-faint">
              {scene.status === 'generating' ? (
                <span className="animate-pulse text-amber-300">{t('filming')}</span>
              ) : (
                t('noClipYet')
              )}
            </div>
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex items-center gap-1.5">
            <span className={cx('size-2 rounded-full', status.dot)} />
            <span className="text-xs font-semibold text-ink">{t(status.label)}</span>
          </div>
          <p className="text-[11px] leading-snug text-muted">{source}</p>
          {/* Mirrors sceneVideoInput: a scene filmed from a picture lands on the next scene's own
              keyframe, so the cut between them is seamless. */}
          {!uploaded && endsOnNext ? (
            <p className="text-[11px] leading-snug text-accent">
              {t('endsOnNext', { n: scene.index + 2 })}
            </p>
          ) : null}
          {scene.error && <p className="text-[11px] text-bad">{scene.error}</p>}

          {!uploaded && (
            <button
              type="button"
              onClick={onGenerate}
              disabled={scene.status === 'generating'}
              className={cx(
                'mt-auto h-7 w-full rounded-lg text-xs font-medium transition-colors disabled:cursor-wait disabled:opacity-60',
                scene.status === 'complete'
                  ? 'bg-raised text-ink hover:bg-line'
                  : 'bg-accent text-accent-ink hover:opacity-90',
              )}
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

/** 3 · The joined result, kept in view while scenes are worked on. */
function FinalStage({
  finalVideoUrl,
  readyCount,
  totalScenes,
  assembling,
  canAssemble,
  onAssemble,
  onSendToTimeline,
}: {
  finalVideoUrl: string | null;
  readyCount: number;
  totalScenes: number;
  assembling: boolean;
  canAssemble: boolean;
  onAssemble: () => void;
  onSendToTimeline: () => void;
}) {
  const t = useT(storyboardWorkspaceMessages);
  const progress = totalScenes === 0 ? 0 : Math.round((readyCount / totalScenes) * 100);
  return (
    <aside className="flex flex-col gap-3 xl:sticky xl:top-4">
      <div className="px-1">
        <StageHeading step={3} title={t('stageFinal')} hint={t('stageFinalHint')} />
      </div>

      <div
        className={cx(
          'flex flex-col gap-3 rounded-2xl border bg-[#121316] p-4',
          finalVideoUrl ? 'border-lime/40' : 'border-line/80',
        )}
      >
        <div className="flex items-center justify-between text-[11px]">
          <span className="text-muted">
            {totalScenes === 1
              ? t('sceneReadyOfOne', { ready: readyCount })
              : t('scenesReady', { ready: readyCount, total: totalScenes })}
          </span>
          <span className="font-mono text-faint">{progress}%</span>
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-raised">
          <div className="h-full rounded-full bg-lime transition-all" style={{ width: `${progress}%` }} />
        </div>

        {finalVideoUrl ? (
          <video
            key={finalVideoUrl}
            src={finalVideoUrl}
            controls
            playsInline
            className="max-h-[70vh] w-full rounded-xl bg-black object-contain"
          />
        ) : (
          <div className="flex aspect-[9/16] max-h-[50vh] w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line/80 p-4 text-center">
            <span className="text-xs text-muted">
              {assembling ? t('joiningScenes') : t('finalAppearsHere')}
            </span>
            {!assembling && (
              <span className="text-[11px] text-faint">{t('finalHint')}</span>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={onAssemble}
          disabled={!canAssemble || assembling}
          className={cx(
            'h-9 rounded-lg text-xs font-semibold transition-colors',
            !canAssemble || assembling
              ? 'cursor-not-allowed bg-raised text-faint'
              : 'bg-lime text-black hover:bg-[#c9ff33]',
          )}
        >
          {assembling ? t('assembling') : finalVideoUrl ? t('reassemble') : t('assembleFinal')}
        </button>

        {finalVideoUrl && (
          <div className="grid grid-cols-2 gap-2">
            <a
              href={finalVideoUrl}
              download
              className="flex h-8 items-center justify-center rounded-lg bg-raised text-xs text-ink transition-colors hover:bg-line"
            >
              {t('download')}
            </a>
            <button
              type="button"
              onClick={onSendToTimeline}
              className="h-8 rounded-lg border border-line text-xs text-ink transition-colors hover:border-muted"
            >
              {t('sendToTimeline')}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
