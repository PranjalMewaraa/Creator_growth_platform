import type { TargetPlatform } from '@cgp/contracts';
import { ArrowUpRightIcon, cx } from '@cgp/ui';
import { firstRun, homeDigest, type HomeDay } from '@cgp/core';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { FirstRun } from '@/components/first-run';
import { artStyle } from '@/lib/art';
import { STUDIO_KINDS } from '@/lib/studio-kinds';
import { kindArt, listArt } from '@/server/art';
import { LANGUAGE_TAG } from '@/i18n/config';
import type { Translate } from '@/i18n/define';
import { getLocale, getT } from '@/i18n/server';
import { getDb } from '@/server/runtime';
import { requireWorkspace } from '@/server/session';
import { homeMessages } from './home.messages';

// Home, Swiss × cyberpunk. The Swiss half is the structure: one strict grid, hairline rules,
// numbered sections, a single oversized flush-left headline and uppercase micro-labels, so the
// page reads in the order it is laid out. The cyberpunk half is the surface: a HUD bar, neon on
// the one thing that is "now" (today, the balance), a chromatic split on the headline,
// scanlines over the art. Decoration never sits under body text, so no contrast ratio moves,
// and hover is colour only — no movement, no scale (docs/ui-overhaul.md §8).

type HomeT = Translate<(typeof homeMessages)['en']>;

const NAMES: Record<TargetPlatform, string> = { instagram: 'Instagram', linkedin: 'LinkedIn' };

const MICRO = 'font-mono text-[11px] uppercase tracking-[0.18em]';

/** Viewfinder corners: the HUD's frame around a thing that can be opened. */
function Corners({ className }: { className?: string }) {
  const corner = 'absolute size-3 border-current';
  return (
    <span aria-hidden className={cx('pointer-events-none absolute inset-2', className)}>
      <span className={cx(corner, 'left-0 top-0 border-l border-t')} />
      <span className={cx(corner, 'right-0 top-0 border-r border-t')} />
      <span className={cx(corner, 'bottom-0 left-0 border-b border-l')} />
      <span className={cx(corner, 'bottom-0 right-0 border-b border-r')} />
    </span>
  );
}

/** A numbered section head: index, title, a hairline, and whatever the section offers. */
function SectionHead({
  index,
  id,
  title,
  note,
  action,
}: {
  index: string;
  id: string;
  title: string;
  note?: string;
  action?: ReactNode;
}) {
  return (
    <div className="relative flex items-baseline gap-4 border-t border-white/15 pt-3">
      {/* A lime segment over the hairline: where each section starts, Swiss-poster style. */}
      <span aria-hidden className="absolute -top-px left-0 h-[3px] w-16 bg-lime" />
      <span className={cx(MICRO, 'text-lime')}>{index}</span>
      <div className="min-w-0 flex-1">
        <h2 id={id} className="font-display text-title font-bold uppercase tracking-tight text-ink">
          {title}
        </h2>
        {note ? <p className={cx(MICRO, 'mt-1 text-faint')}>{note}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** A day in the strip: what is on it, or a way to put something on it. */
function Day({
  day,
  base,
  timezone,
  t,
  tag,
}: {
  day: HomeDay;
  base: string;
  timezone: string;
  t: HomeT;
  tag: string;
}) {
  const clock = (iso: string) =>
    new Date(iso).toLocaleTimeString(tag, {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: timezone,
    });
  // An empty day is the primary action on this screen (S-04), so it is a link, not a gap.
  // Today goes without a time: its midnight has gone, and the composer would refuse a slot in
  // the past, so its own default of an hour from now is the useful answer.
  const href =
    day.posts.length > 0
      ? `${base}/calendar`
      : day.isToday
        ? `${base}/compose`
        : `${base}/compose?at=${encodeURIComponent(day.startsAt)}`;
  const filled = day.posts.length > 0;
  return (
    <li className="bg-canvas">
      <Link
        href={href}
        className={cx(
          'group relative flex h-full min-h-28 flex-col justify-between p-2.5 sm:p-3',
          'transition-colors duration-base ease-standard',
          // Today is the one acid-lime cell: charcoal ink on lime measures 13:1 (globals).
          day.isToday
            ? 'bg-lime text-lime-ink shadow-[0_0_32px_-8px_var(--color-lime)]'
            : 'text-ink hover:bg-white/[0.04]',
        )}
        title={
          day.posts.length === 0
            ? t('dayEmptyTitle')
            : day.posts
                .map((post) => `${clock(post.at)} ${post.text || t('noCaption')}`)
                .join(String.fromCharCode(10))
        }
      >
        <span
          className={cx(MICRO, 'text-[10px]', day.isToday ? 'text-lime-ink' : 'text-faint')}
        >
          {day.isToday
            ? t('today')
            : new Date(day.startsAt).toLocaleDateString(tag, {
                weekday: 'short',
                timeZone: timezone,
              })}
        </span>
        <span className="font-display text-3xl font-bold leading-none tabular-nums sm:text-4xl">
          {String(day.day).padStart(2, '0')}
        </span>
        {filled ? (
          <span className="flex gap-1" aria-label={t('dayScheduled', { n: day.posts.length })}>
            {day.posts.slice(0, 3).map((post) => (
              <span
                key={post.id}
                className={cx('h-1 w-3', day.isToday ? 'bg-lime-ink' : 'bg-lime')}
              />
            ))}
          </span>
        ) : (
          <span
            aria-label={t('nothingPlanned')}
            className={cx(
              'font-mono text-sm leading-none',
              day.isToday ? 'text-lime-ink' : 'text-faint group-hover:text-lime',
            )}
          >
            +
          </span>
        )}
      </Link>
    </li>
  );
}

export async function generateMetadata() {
  const t = await getT(homeMessages);
  return { title: t('metaTitle') };
}

export default async function HomePage({ params }: { params: Promise<{ workspaceId: string }> }) {
  const { workspaceId } = await params;
  const { workspace } = await requireWorkspace(workspaceId);
  const base = `/w/${workspace.id}`;
  const db = getDb();
  const art = listArt();
  const t = await getT(homeMessages);
  const tag = LANGUAGE_TAG[await getLocale()];
  const [digest, setup] = await Promise.all([
    homeDigest(db, workspaceId, workspace.timezone),
    firstRun(db, workspaceId),
  ]);
  const today = new Date().toLocaleDateString(tag, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    timeZone: workspace.timezone,
  });

  return (
    <div className="relative isolate flex flex-col gap-10 pb-8">
      {/* The blueprint the grid is drawn on, fading out before it reaches the fold. */}
      <div
        aria-hidden
        className="cyber-grid pointer-events-none absolute inset-x-0 -top-6 -z-10 h-[520px] [mask-image:linear-gradient(to_bottom,black,transparent)]"
      />

      {/* HUD: where you are, said the way a terminal says it. */}
      <div
        className={cx(
          MICRO,
          'flex flex-wrap items-center gap-x-5 gap-y-1 border-b border-t-2 border-b-white/15 border-t-lime py-2 text-muted',
        )}
      >
        <span className="flex items-center gap-2 text-lime">
          <span className="size-1.5 rounded-full bg-lime shadow-[0_0_8px_var(--color-lime)] [animation:blink_1.6s_steps(1)_infinite]" />
          {t('hudLive')}
        </span>
        <span>
          SYS<span className="text-faint">://</span>
          {t('hudSystem')}
        </span>
        <span className="truncate">
          <span className="text-faint">WS ▸ </span>
          {workspace.name}
        </span>
        <span>
          <span className="text-faint">TZ ▸ </span>
          {workspace.timezone}
        </span>
        <span className="ml-auto tabular-nums">{today}</span>
      </div>

      {/* Hero: one headline, one number. The 8/4 split is the grid every section below keeps. */}
      <section className="grid gap-8 lg:grid-cols-12 lg:gap-6">
        <div className="lg:col-span-8">
          <p className={cx(MICRO, 'text-lime')}>00 — {t('title')}</p>
          <h1 className="chroma mt-4 font-display text-[clamp(2.75rem,7.5vw,6.5rem)] font-bold leading-[0.92] tracking-[-0.045em] text-ink">
            {t('kindsHeading')}
          </h1>
          <p className="mt-5 max-w-[46ch] border-l-2 border-lime pl-4 text-body text-muted">
            {t('description')}
          </p>
          {/* The one solid lime control on the page: where the headline's question is answered.
              Charcoal on lime measures 13:1. */}
          <Link
            href={`${base}/studio`}
            className="mt-7 inline-flex h-12 items-center gap-3 bg-lime px-5 font-display text-subtitle font-bold uppercase tracking-tight text-lime-ink shadow-[0_0_32px_-10px_var(--color-lime)] transition-colors duration-base ease-standard hover:bg-white"
          >
            {t('startCreating')}
            <ArrowUpRightIcon aria-hidden className="size-5" />
          </Link>
        </div>

        {/* The balance, as a solid Acid Lime block (the primary), with a violet block in its
            corner. Charcoal on lime measures 13:1; the violet figure is 24px+, large text, at
            4.3:1. */}
        <div className="relative flex flex-col justify-end overflow-hidden bg-lime p-5 text-lime-ink lg:col-span-4">
          {/* A solid violet block in the corner: the secondary colour, set as a Swiss shape. */}
          <span aria-hidden className="pointer-events-none absolute right-0 top-0 size-16 bg-violet" />
          <Corners />
          <p className={cx(MICRO, "relative text-lime-ink/75")}>{t("balance")}</p>
          <p className="relative mt-2 font-mono text-[clamp(2.5rem,5vw,3.75rem)] font-semibold leading-none tabular-nums text-lime-ink">
            {workspace.creditBalance.toLocaleString(tag)}
          </p>
          <p className={cx(MICRO, "relative mt-1 text-lime-ink/75")}>{t("creditsUnit")}</p>
          <div className="relative mt-5 flex items-baseline justify-between border-t border-lime-ink/25 pt-3">
            <span className={cx(MICRO, "text-lime-ink/75")}>{t("videoSeconds")}</span>
            <span className="font-mono text-2xl font-semibold tabular-nums text-violet">
              {workspace.videoSecondsBalance.toLocaleString(tag)}
              <span className="ml-0.5 text-sm text-lime-ink/75">s</span>
            </span>
          </div>
          <p className="relative mt-3 text-caption text-lime-ink/75">{t("balanceNote")}</p>
        </div>
      </section>

      {/* Four steps rather than one banner (WP48): a workspace with no channel connected is
          told why nothing publishes. */}
      <FirstRun state={setup} base={base} workspaceId={workspaceId} />

      {/* 01 — the six real things the Studio can make (STUDIO_KINDS is the list Studio's own
          picker reads, so a tile here and the screen it opens never disagree). */}
      <section aria-labelledby="studio-kinds-heading" className="flex flex-col gap-4">
        <SectionHead
          index="01"
          id="studio-kinds-heading"
          title={t('sectionCreate')}
          note={t('sectionCreateNote')}
        />
        <ol className="grid grid-cols-2 gap-px border border-white/15 bg-white/15 sm:grid-cols-3 lg:grid-cols-6">
          {STUDIO_KINDS.map((k, i) => (
            <li key={k.key} className="bg-canvas">
              <Link
                href={`${base}/studio?kind=${k.key}`}
                title={t(`kind_${k.key}_hint` as 'kind_script_hint')}
                className="group relative flex aspect-[3/4] flex-col justify-between overflow-hidden p-3 text-white/0 transition-colors duration-base ease-standard hover:text-lime"
              >
                {/* The kind's own picture (generated for it, public/art/kinds), else the shared
                    card art. */}
                <span
                  aria-hidden
                  className="absolute inset-0 opacity-85 transition-opacity duration-base group-hover:opacity-100"
                  style={
                    kindArt(k.key)
                      ? {
                          backgroundImage: `url("${kindArt(k.key)}")`,
                          backgroundSize: 'cover',
                          backgroundPosition: 'center 35%',
                        }
                      : artStyle(i, art)
                  }
                />
                <span aria-hidden className="scanlines absolute inset-0" />
                {/* Keeps the label readable on any art; the subject above it stays clear. */}
                <span
                  aria-hidden
                  className="absolute inset-0 bg-gradient-to-t from-black via-black/30 via-30% to-transparent"
                />
                <Corners />
                {/* A lime bar along the foot of the card on hover: opacity, not movement. */}
                <span
                  aria-hidden
                  className="absolute inset-x-0 bottom-0 h-1 bg-lime opacity-0 transition-opacity duration-base group-hover:opacity-100"
                />
                <span className="relative flex items-start justify-between">
                  <span className="text-outline font-display text-4xl font-bold leading-none tabular-nums transition-colors duration-base group-hover:[-webkit-text-stroke-color:var(--color-lime)]">
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <ArrowUpRightIcon aria-hidden className="size-4" />
                </span>
                <span className="relative">
                  <span className="flex items-center gap-1.5 font-display text-subtitle font-bold uppercase tracking-tight text-white">
                    <k.Icon width={16} height={16} aria-hidden className="text-lime" />
                    {t(`kind_${k.key}_label` as 'kind_script_label')}
                  </span>
                  <span className="mt-1 block text-caption leading-4 text-white/75">
                    {t(`kind_${k.key}_hint` as 'kind_script_hint')}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ol>
      </section>

      {/* 02 — the week. */}
      <section aria-labelledby="week-heading" className="flex flex-col gap-4">
        <SectionHead
          index="02"
          id="week-heading"
          title={t('nextSevenDays')}
          action={
            <Link
              href={`${base}/calendar`}
              aria-label={t('openCalendar')}
              className={cx(
                MICRO,
                'tap-target flex items-center gap-1 text-muted transition-colors duration-base hover:text-lime',
              )}
            >
              {t('open')}
              <ArrowUpRightIcon aria-hidden className="size-4" />
            </Link>
          }
        />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <p className="font-display text-[clamp(1.75rem,3.2vw,2.5rem)] font-bold leading-[1.02] tracking-[-0.03em] text-lime">
              {digest.scheduled === 0
                ? t('nothingScheduled')
                : digest.scheduled === 1
                  ? t('postsScheduledOne')
                  : t('postsScheduled', { n: digest.scheduled })}
            </p>
            <p className="mt-3 max-w-[36ch] text-body text-muted">
              {digest.emptyDays === 0
                ? t('everyDayFilled')
                : digest.emptyDays === 1
                  ? t('emptyDaysOne')
                  : t('emptyDays', { n: digest.emptyDays })}
            </p>
          </div>
          <ol className="grid grid-cols-7 gap-px border border-white/15 bg-white/15 lg:col-span-8">
            {digest.days.map((day) => (
              <Day
                key={day.startsAt}
                day={day}
                base={base}
                timezone={workspace.timezone}
                t={t}
                tag={tag}
              />
            ))}
          </ol>
        </div>
      </section>

      {/* 03 — what could stop a post going out, and where this workspace lives. */}
      <section aria-labelledby="signals-heading" className="flex flex-col gap-4">
        <SectionHead index="03" id="signals-heading" title={t('sectionSignals')} />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <div className="flex items-center justify-between pb-2">
              <h3 className={cx(MICRO, 'text-faint')}>{t('accountHealth')}</h3>
              <Link
                href={`${base}/accounts`}
                className={cx(MICRO, 'tap-target text-muted transition-colors hover:text-lime')}
              >
                {t('manage')}
              </Link>
            </div>
            <ul className="border-t border-white/15">
              {digest.accounts.map((account) => {
                const state = !account.connected
                  ? 'off'
                  : account.needsAttention
                    ? 'bad'
                    : 'good';
                const label =
                  state === 'off'
                    ? t('notConnected')
                    : state === 'bad'
                      ? t('needsAttention')
                      : t('connected');
                const statusClass = cx(
                  MICRO,
                  'flex shrink-0 items-center gap-2',
                  state === 'good' ? 'text-lime' : state === 'bad' ? 'text-bad' : 'text-faint',
                );
                const dot = (
                  <span
                    aria-hidden
                    className={cx(
                      'size-1.5 rounded-full bg-current',
                      state === 'good' && 'shadow-[0_0_8px_currentColor]',
                    )}
                  />
                );
                return (
                  <li
                    key={account.platform}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 border-b border-white/15 py-3"
                  >
                    <span className="min-w-0">
                      <span className="block font-display text-subtitle font-bold text-ink">
                        {NAMES[account.platform]}
                      </span>
                      <span className="block truncate text-caption text-muted">
                        {account.connected
                          ? account.expiresInDays === null
                            ? account.displayName
                            : account.expiresInDays < 0
                              ? t('tokenExpired', { name: account.displayName ?? '' })
                              : t('daysLeft', {
                                  name: account.displayName ?? '',
                                  n: account.expiresInDays,
                                })
                          : t('connectFirst')}
                      </span>
                    </span>
                    {/* A state that needs doing something about is a link to where it is done;
                        one that does not is a label and nothing more (WP47). */}
                    {state === 'good' ? (
                      <span className={statusClass}>
                        {dot}
                        {label}
                      </span>
                    ) : (
                      <Link
                        href={`${base}/accounts`}
                        className={cx(statusClass, 'tap-target hover:underline')}
                      >
                        {dot}
                        {label}
                      </Link>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          <dl className="relative grid content-start gap-4 border border-lime/30 p-5 text-lime lg:col-span-4">
            <Corners />
            <p className={cx(MICRO, 'text-faint')}>{t('workspace')}</p>
            <div>
              <dt className={cx(MICRO, 'text-faint')}>{t('name')}</dt>
              <dd className="mt-1 truncate font-display text-title font-bold text-ink">
                {workspace.name}
              </dd>
            </div>
            <div>
              <dt className={cx(MICRO, 'text-faint')}>{t('timezone')}</dt>
              <dd className="mt-1 font-mono text-body text-ink">{workspace.timezone}</dd>
            </div>
          </dl>
        </div>
      </section>
    </div>
  );
}
