import type { CSSProperties, ReactNode } from 'react';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { Hero } from '@/components/hero';
import { Lightbox } from '@/components/lightbox';
import { Orbit } from '@/components/orbit';
import { Shot } from '@/components/shot';
import { Icon, type IconName } from '@/components/icons';
import { Logo } from '@/components/logo';
import { Nav } from '@/components/nav';
import { Reveal } from '@/components/reveal';
import { signInUrl, signUpUrl } from '@/lib/links';
import { COPY, hasLocale, type Copy, type ShotKey } from './messages';

export default async function Landing({ params }: PageProps<'/[lang]'>) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const t = COPY[lang];
  return (
    <>
      <Nav t={t.nav} lang={lang} />
      <main>
        <Hero t={t.hero} shot={t.shots} />
        <Marquee t={t.marquee} />
        <Orbit
          t={t.orbit}
          f={t.features}
          hero={t.hero}
          pricing={t.pricing}
          local={t.local}
          shots={t.shots}
        />
        <Problem t={t.problem} />
        <How t={t.how} />
        <Features t={t.features} shots={t.shots} />
        <Pricing t={t.pricing} />
        <Local t={t.local} shots={t.shots} />
        <Audience t={t.audience} />
        <Faq t={t.faq} />
        <Final t={t.final} />
      </main>
      <Footer t={t.footer} nav={t.nav} lang={lang} />
      <Lightbox t={t.shots} />
    </>
  );
}

/* ——— Shared bits ——— */

function SectionHead({
  eyebrow,
  title,
  body,
  center,
}: {
  eyebrow: string;
  title: string;
  body?: string;
  center?: boolean;
}) {
  return (
    <Reveal className={center ? 'mx-auto max-w-2xl text-center' : 'max-w-2xl'}>
      <p
        className="flex items-center gap-2 text-sm text-accent"
        style={center ? { justifyContent: 'center' } : undefined}
      >
        <span className="h-px w-6 bg-accent/60" />
        {eyebrow}
      </p>
      <h2 className="mt-4 font-display text-section font-semibold text-balance text-ink">
        {title}
      </h2>
      {body && <p className="mt-5 text-lead text-pretty text-muted">{body}</p>}
    </Reveal>
  );
}

function Section({
  id,
  children,
  className,
}: {
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={`scroll-mt-20 px-6 py-24 sm:py-32 ${className ?? ''}`}>
      <div className="mx-auto max-w-6xl">{children}</div>
    </section>
  );
}

function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`rounded-3xl border border-white/[0.07] bg-surface p-6 sm:p-8 ${className ?? ''}`}
    >
      {children}
    </div>
  );
}

function PrimaryCta({ label }: { label: string }) {
  return (
    <a
      href={signUpUrl}
      className="group inline-flex h-12 items-center gap-2 rounded-full bg-accent px-6 text-base font-medium text-accent-ink transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      {label}
      <Icon name="arrowRight" className="transition-transform group-hover:translate-x-0.5" />
    </a>
  );
}

/* ——— Marquee ——— */

function Marquee({ t }: { t: Copy['marquee'] }) {
  const items = [...t.items, ...t.items];
  return (
    <section aria-label={t.label} className="relative border-y border-white/[0.06] py-6">
      <div className="overflow-hidden [mask-image:linear-gradient(90deg,transparent,black_12%,black_88%,transparent)]">
        <ul className="flex w-max animate-marquee gap-10 hover:[animation-play-state:paused]">
          {items.map((item, i) => (
            <li
              key={i}
              aria-hidden={i >= t.items.length}
              className="flex items-center gap-10 text-lg whitespace-nowrap text-muted"
            >
              {item}
              <span className="size-1.5 rounded-full bg-accent/70" />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ——— Problem: five tools collapse into one ——— */

function Problem({ t }: { t: Copy['problem'] }) {
  const offsets = ['8rem', '4rem', '0rem', '-4rem', '-8rem'];
  return (
    <Section>
      <div className="grid items-center gap-16 lg:grid-cols-2">
        <SectionHead eyebrow={t.eyebrow} title={t.title} body={t.body} />
        <Reveal className="relative mx-auto h-[23rem] w-full max-w-md">
          <ul className="absolute inset-0 flex flex-col justify-center gap-3">
            {t.tools.map((tool, i) => (
              <li
                key={tool}
                className="tool-chip flex items-center justify-between rounded-2xl border border-white/[0.07] bg-surface px-5 py-3.5"
                style={{ '--i': i, '--to-y': offsets[i] } as CSSProperties}
              >
                <span className="text-ink">{tool}</span>
                <span className="font-mono text-xs text-faint tabular-nums">{t.perMonth}</span>
              </li>
            ))}
          </ul>
          <div className="tool-merged absolute inset-0 flex items-center justify-center">
            <div className="w-full rounded-3xl border border-accent/40 bg-surface p-7 text-center shadow-[0_0_80px_-20px_rgba(184,245,0,0.45)]">
              <Logo className="justify-center" />
              <p className="mt-4 text-muted">{t.afterNote}</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {(['pen', 'image', 'film', 'captions', 'calendar'] as IconName[]).map((n) => (
                  <span
                    key={n}
                    className="flex size-9 items-center justify-center rounded-xl bg-white/[0.05] text-ink"
                  >
                    <Icon name={n} width={16} height={16} />
                  </span>
                ))}
              </div>
            </div>
          </div>
        </Reveal>
      </div>
    </Section>
  );
}

/* ——— How it works ——— */

function How({ t }: { t: Copy['how'] }) {
  const icons: IconName[] = ['globe', 'pen', 'film', 'calendar'];
  return (
    <Section id="how">
      <SectionHead eyebrow={t.eyebrow} title={t.title} center />
      <ol className="relative mt-16 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        {t.steps.map((step, i) => (
          <Reveal as="li" key={step.title} delay={i * 110} className="group relative">
            <Card className="h-full transition-colors duration-300 hover:border-white/15">
              <div className="flex items-center justify-between">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-accent/10 text-accent">
                  <Icon name={icons[i] ?? 'check'} width={20} height={20} />
                </span>
                <span className="font-mono text-sm text-faint tabular-nums">0{i + 1}</span>
              </div>
              <h3 className="mt-8 text-xl font-medium text-ink">{step.title}</h3>
              <p className="mt-3 leading-relaxed text-muted">{step.body}</p>
            </Card>
          </Reveal>
        ))}
      </ol>
    </Section>
  );
}

/* ——— Features bento ——— */

function Features({ t, shots }: { t: Copy['features']; shots: Copy['shots'] }) {
  const f = t.items;
  const label = (k: ShotKey) => `${shots.open}: ${shots.items[k].title}`;
  const scores = [9, 8, 9, 8];
  const posted = [1, 3, 4];
  return (
    <Section id="features">
      <SectionHead eyebrow={t.eyebrow} title={t.title} />
      <div className="mt-14 grid gap-4 lg:grid-cols-6">
        {/* Script with score card: the widest tile */}
        <Reveal className="lg:col-span-4">
          <Card className="h-full">
            <FeatureTitle icon="pen" title={f.script.title} body={f.script.body} />
            <div className="mt-8 grid gap-4 sm:grid-cols-[1.4fr_1fr]">
              <ol className="space-y-2.5">
                {t.scriptLines.map((line) => (
                  <li
                    key={line.part}
                    className="rounded-2xl border border-white/[0.06] bg-raised/60 px-4 py-3"
                  >
                    <div className="flex justify-between text-xs text-faint">
                      <span>{line.part}</span>
                      <span className="font-mono tabular-nums">{line.time}</span>
                    </div>
                    <p className="mt-1 text-sm text-ink">{line.text}</p>
                  </li>
                ))}
              </ol>
              <div className="rounded-2xl border border-white/[0.06] bg-raised/60 p-4">
                <ul className="space-y-4">
                  {t.scoreLabels.map((label, i) => (
                    <li key={label}>
                      <div className="flex justify-between text-sm">
                        <span className="text-muted">{label}</span>
                        <span className="font-mono text-ink tabular-nums">{scores[i]}/10</span>
                      </div>
                      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                        <div
                          className="bar-fill h-full rounded-full bg-accent"
                          style={{ '--value': (scores[i] ?? 0) / 10 } as CSSProperties}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Card>
        </Reveal>

        {/* Captions */}
        <Reveal delay={100} className="lg:col-span-2">
          <Card className="flex h-full flex-col">
            <FeatureTitle icon="captions" title={f.captions.title} body={f.captions.body} />
            <Shot
              id="story-3"
              label={label('story-3')}
              className="img-ring relative mt-8 flex min-h-56 w-full flex-1 items-end overflow-hidden rounded-2xl bg-raised p-5"
            >
              <Image
                src="/img/story-3.webp"
                alt=""
                fill
                sizes="(min-width: 1024px) 360px, 100vw"
                className="object-cover"
              />
              <span className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
              <span className="relative block w-full text-center font-display text-xl font-bold text-white">
                <span className="rounded-md bg-black/50 px-2 py-1 [box-decoration-break:clone]">
                  {t.captionSample}
                </span>
              </span>
            </Shot>
          </Card>
        </Reveal>

        {/* Storyboard */}
        <Reveal className="lg:col-span-3">
          <Card className="h-full">
            <FeatureTitle icon="film" title={f.storyboard.title} body={f.storyboard.body} />
            <div className="mt-8 flex items-center gap-2">
              {[1, 2, 3, 4].map((n, i) => (
                <div key={n} className="flex flex-1 items-center gap-2">
                  <Shot
                    id={`story-${n}` as ShotKey}
                    label={label(`story-${n}` as ShotKey)}
                    className="img-ring relative aspect-[4/5] flex-1 overflow-hidden rounded-xl transition-transform duration-500 hover:-translate-y-1"
                  >
                    <Image
                      src={`/img/story-${n}.webp`}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 120px, 22vw"
                      className="object-cover"
                    />
                  </Shot>
                  <Icon
                    name="arrowRight"
                    width={14}
                    height={14}
                    className={`shrink-0 text-faint ${i === 3 ? 'invisible' : ''}`}
                  />
                </div>
              ))}
            </div>
          </Card>
        </Reveal>

        {/* Images */}
        <Reveal delay={100} className="lg:col-span-3">
          <Card className="h-full">
            <FeatureTitle icon="image" title={f.images.title} body={f.images.body} />
            <div className="mt-8 grid grid-cols-3 gap-2">
              {t.imageLabels.map((label, i) => (
                <Shot
                  key={label}
                  id={IMAGE_TILES[i]!.file}
                  label={`${shots.open}: ${shots.items[IMAGE_TILES[i]!.file].title}`}
                  className="img-ring group relative aspect-square overflow-hidden rounded-xl bg-raised"
                >
                  <Image
                    src={`/img/${IMAGE_TILES[i]?.file}.webp`}
                    alt=""
                    fill
                    sizes="(min-width: 1024px) 320px, 60vw"
                    className="object-cover transition-transform duration-700 group-hover:!scale-[2.1]"
                    style={{ transform: 'scale(2)', transformOrigin: IMAGE_TILES[i]?.focus }}
                  />
                  <span className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
                  <span className="absolute bottom-2 left-2.5 font-display text-sm font-bold text-white">
                    {label}
                  </span>
                </Shot>
              ))}
            </div>
          </Card>
        </Reveal>

        {/* Calendar, insights, glass box */}
        <Reveal className="lg:col-span-2">
          <Card className="h-full">
            <FeatureTitle icon="calendar" title={f.calendar.title} body={f.calendar.body} />
            <div className="mt-6 grid grid-cols-7 gap-1.5">
              {t.calendarDays.map((d, i) => (
                <div key={d} className="text-center">
                  <p className="text-xs text-faint">{d}</p>
                  <div
                    className={`mt-1.5 h-10 rounded-lg ${posted.includes(i) ? 'bg-accent/80' : 'border border-dashed border-white/10'}`}
                  />
                </div>
              ))}
            </div>
          </Card>
        </Reveal>
        <Reveal delay={100} className="lg:col-span-2">
          <Card className="h-full">
            <FeatureTitle icon="chart" title={f.insights.title} body={f.insights.body} />
            <div className="mt-6 flex h-16 items-end gap-1.5">
              {[30, 42, 35, 48, 38, 92, 44].map((h, i) => (
                <div
                  key={i}
                  className={`flex-1 rounded-t-md ${i === 5 ? 'bg-accent' : 'bg-white/[0.12]'}`}
                  style={{ height: `${h}%` }}
                />
              ))}
            </div>
            <p className="mt-2 text-xs text-faint">{t.insightLabel}</p>
          </Card>
        </Reveal>
        <Reveal delay={200} className="lg:col-span-2">
          <Card className="h-full">
            <FeatureTitle icon="eye" title={f.glassBox.title} body={f.glassBox.body} />
            <dl className="mt-6 space-y-1 rounded-xl bg-raised/70 p-3 font-mono text-[0.6875rem] leading-relaxed">
              {t.glass.map(([k, v], i) => (
                <div key={k} className="flex gap-2">
                  <dt className="text-faint">{k}:</dt>
                  <dd className={i === 1 ? 'text-accent' : 'text-muted'}>{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </Reveal>
      </div>
    </Section>
  );
}

// The pictures were drawn wide, in the whole kitchen; each tile zooms onto its subject.
const IMAGE_TILES: { file: ShotKey; focus: string }[] = [
  { file: 'thumb-myth', focus: '28% 78%' },
  { file: 'thumb-new', focus: '62% 76%' },
  { file: 'thumb-tips', focus: '55% 84%' },
];

function FeatureTitle({ icon, title, body }: { icon: IconName; title: string; body: string }) {
  return (
    <div>
      <span className="flex size-10 items-center justify-center rounded-xl bg-white/[0.05] text-ink">
        <Icon name={icon} />
      </span>
      <h3 className="mt-5 text-xl font-medium text-ink">{title}</h3>
      <p className="mt-2 leading-relaxed text-muted">{body}</p>
    </div>
  );
}

/* ——— Pricing ——— */

function Pricing({ t }: { t: Copy['pricing'] }) {
  return (
    <Section id="pricing">
      <div className="grid items-center gap-14 lg:grid-cols-2">
        <div>
          <SectionHead eyebrow={t.eyebrow} title={t.title} body={t.body} />
          <Reveal delay={150}>
            <p className="mt-6 text-sm text-faint">{t.plans}</p>
          </Reveal>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Reveal>
            <Card className="h-full">
              <span className="flex size-10 items-center justify-center rounded-xl bg-white/[0.05] text-ink">
                <Icon name="rupee" />
              </span>
              <p className="mt-6 text-sm text-faint">{t.estimate}</p>
              <p className="mt-1 text-lg text-ink">{t.estimateLine}</p>
              <p className="mt-4 rounded-xl bg-raised px-3 py-2 font-mono text-sm text-ink tabular-nums">
                {t.estimateValue}
              </p>
              <p className="mt-2 text-xs text-faint">{t.example}</p>
            </Card>
          </Reveal>
          <Reveal delay={120}>
            <Card className="h-full border-accent/25">
              <span className="flex size-10 items-center justify-center rounded-xl bg-accent/10 text-accent">
                <Icon name="check" />
              </span>
              <p className="mt-6 text-sm text-faint">{t.refund}</p>
              <p className="mt-1 text-lg text-ink">{t.refundLine}</p>
              <p className="mt-4 rounded-xl bg-accent/10 px-3 py-2 font-mono text-sm text-accent">
                {t.refundValue}
              </p>
            </Card>
          </Reveal>
        </div>
      </div>
    </Section>
  );
}

/* ——— India and Chinese ——— */

function Local({ t, shots }: { t: Copy['local']; shots: Copy['shots'] }) {
  const icons: IconName[] = ['rupee', 'mic', 'globe'];
  return (
    <Section>
      <div className="overflow-hidden rounded-[2rem] border border-white/[0.07] bg-surface">
        <div className="grid lg:grid-cols-[1.1fr_1fr]">
          <div className="p-8 sm:p-12">
            <SectionHead eyebrow={t.eyebrow} title={t.title} />
            <ul className="mt-10 space-y-6">
              {t.points.map((p, i) => (
                <Reveal as="li" key={p.title} delay={i * 100} className="flex gap-4">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.05] text-ink">
                    <Icon name={icons[i] ?? 'check'} />
                  </span>
                  <div>
                    <p className="font-medium text-ink">{p.title}</p>
                    <p className="mt-1 text-muted">{p.body}</p>
                  </div>
                </Reveal>
              ))}
            </ul>
          </div>
          <div className="relative min-h-96 bg-raised">
            <Shot
              id="creator"
              label={`${shots.open}: ${shots.items.creator.title}`}
              className="absolute inset-0 size-full"
            >
              <Image
                src="/img/creator.webp"
                alt=""
                fill
                sizes="(min-width: 1024px) 520px, 100vw"
                className="object-cover"
              />
            </Shot>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
            <div className="pointer-events-none absolute inset-x-8 bottom-14 grid text-center font-display text-2xl font-bold text-white sm:text-3xl">
              <p className="swap-a col-start-1 row-start-1 [text-shadow:0_2px_16px_rgba(0,0,0,0.6)]">
                {t.captionEn}
              </p>
              <p
                className="swap-b col-start-1 row-start-1 [text-shadow:0_2px_16px_rgba(0,0,0,0.6)]"
                lang="zh-CN"
              >
                {t.captionZh}
              </p>
            </div>
            <div className="pointer-events-none absolute top-6 left-6 flex gap-2">
              <span className="rounded-full bg-black/40 px-3 py-1 text-xs text-white/80 backdrop-blur">
                EN
              </span>
              <span className="rounded-full bg-black/40 px-3 py-1 text-xs text-white/80 backdrop-blur">
                中文
              </span>
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}

/* ——— Audience ——— */

function Audience({ t }: { t: Copy['audience'] }) {
  return (
    <Section>
      <SectionHead eyebrow={t.eyebrow} title={t.title} />
      <ul className="mt-14 grid gap-px overflow-hidden rounded-3xl border border-white/[0.07] bg-white/[0.07] sm:grid-cols-2">
        {t.items.map((item, i) => (
          <Reveal
            as="li"
            key={item.who}
            delay={i * 80}
            className="group bg-canvas p-8 transition-colors hover:bg-surface"
          >
            <p className="font-display text-2xl font-semibold text-ink">{item.who}</p>
            <p className="mt-3 max-w-sm text-muted">{item.what}</p>
          </Reveal>
        ))}
      </ul>
    </Section>
  );
}

/* ——— FAQ ——— */

function Faq({ t }: { t: Copy['faq'] }) {
  return (
    <Section id="faq">
      <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
        <SectionHead eyebrow={t.eyebrow} title={t.title} />
        <Reveal as="ul" className="divide-y divide-white/[0.07] border-y border-white/[0.07]">
          {t.items.map((item) => (
            <li key={item.q}>
              <details className="group">
                <summary className="flex cursor-pointer items-center justify-between gap-6 py-5 text-lg text-ink">
                  {item.q}
                  <Icon
                    name="plus"
                    className="faq-icon shrink-0 text-muted transition-transform duration-300"
                  />
                </summary>
                <p className="pb-6 leading-relaxed text-muted">{item.a}</p>
              </details>
            </li>
          ))}
        </Reveal>
      </div>
    </Section>
  );
}

/* ——— Final CTA ——— */

function Final({ t }: { t: Copy['final'] }) {
  return (
    <Section>
      <Reveal className="relative isolate overflow-hidden rounded-[2rem] border border-accent/25 bg-surface px-6 py-20 text-center sm:py-28">
        <div
          aria-hidden="true"
          className="absolute -bottom-40 left-1/2 -z-10 size-[36rem] -translate-x-1/2 animate-breathe rounded-full bg-[radial-gradient(closest-side,rgba(184,245,0,0.22),transparent)]"
        />
        <h2 className="mx-auto max-w-2xl font-display text-section font-semibold text-balance text-ink">
          {t.title}
        </h2>
        <p className="mx-auto mt-5 max-w-lg text-lead text-balance text-muted">{t.body}</p>
        <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
          <PrimaryCta label={t.cta} />
          <a href={signInUrl} className="text-base text-muted transition-colors hover:text-ink">
            {t.secondary}
          </a>
        </div>
      </Reveal>
    </Section>
  );
}

/* ——— Footer ——— */

function Footer({ t, nav, lang }: { t: Copy['footer']; nav: Copy['nav']; lang: string }) {
  const other = lang === 'en' ? 'zh' : 'en';
  return (
    <footer className="border-t border-white/[0.06] px-6 py-12">
      <div className="mx-auto flex max-w-6xl flex-col gap-8 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Logo />
          <p className="mt-3 text-sm text-faint">{t.line}</p>
        </div>
        <div className="flex flex-wrap items-center gap-6 text-sm text-muted">
          <a href="#how" className="hover:text-ink">
            {nav.how}
          </a>
          <a href="#features" className="hover:text-ink">
            {nav.features}
          </a>
          <a href="#faq" className="hover:text-ink">
            {nav.faq}
          </a>
          <a href={`/${other}`} aria-label={nav.languageLabel} className="hover:text-ink">
            {nav.language}
          </a>
          <span className="text-faint">{t.rights}</span>
        </div>
      </div>
    </footer>
  );
}
