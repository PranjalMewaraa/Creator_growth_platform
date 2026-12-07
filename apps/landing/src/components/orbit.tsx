'use client';

import Image from 'next/image';
import { useEffect, useRef, type ReactNode } from 'react';
import type { Copy, ShotKey } from '@/app/[lang]/messages';
import { openShot } from '@/lib/shots';
import { Icon } from './icons';

type Slot = { shot: ShotKey; tall?: boolean } | { drawn: ReactNode };

const N = 21;
const GA = Math.PI * (3 - Math.sqrt(5));
const DEG = 180 / Math.PI;

/** 21 points spread evenly over a sphere, as unit vectors with the angles that face each one outwards. */
const POINTS = Array.from({ length: N }, (_, i) => {
  const y = 1 - (i / (N - 1)) * 2;
  const rad = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = i * GA;
  const x = Math.cos(theta) * rad;
  const z = Math.sin(theta) * rad;
  return { x, y, z, lat: Math.asin(y) * DEG, lon: Math.atan2(x, z) * DEG };
});

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * Everything one idea became, as a ball of cards around the line that names it: the page's own
 * generated pictures, and the script, captions, score, schedule and cost drawn in code. It turns
 * when dragged, drifts on its own, and scrolling pushes the camera in. The title sits on the
 * ball's centre point and turns against the ball, so it always faces the reader.
 */
export function Orbit({
  t,
  f,
  hero,
  pricing,
  local,
  shots,
}: {
  t: Copy['orbit'];
  f: Copy['features'];
  hero: Copy['hero'];
  pricing: Copy['pricing'];
  local: Copy['local'];
  shots: Copy['shots'];
}) {
  const section = useRef<HTMLElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const headline = useRef<HTMLHeadingElement>(null);
  const dragged = useRef(false);

  const line = (i: number) => {
    const l = f.scriptLines[i];
    return l ? (
      <div className="flex h-full flex-col justify-between p-[0.9em]">
        <div className="flex justify-between text-[0.75em] text-faint">
          <span>{l.part}</span>
          <span className="font-mono tabular-nums">{l.time}</span>
        </div>
        <p className="text-[1.05em] leading-snug text-ink">{l.text}</p>
      </div>
    ) : null;
  };
  const posted = [1, 3, 4];
  const drawn: ReactNode[] = [
    line(0),
    <div key="score" className="flex h-full flex-col justify-between p-[0.9em]">
      <span className="flex items-center gap-[0.4em] text-[0.85em] text-ink">
        <Icon name="pen" width="1.1em" height="1.1em" className="text-muted" />
        {hero.scriptCard}
      </span>
      <div className="space-y-[0.35em]">
        {[92, 78, 88].map((w) => (
          <div key={w} className="h-[0.3em] rounded-full bg-white/[0.08]">
            <div className="h-full rounded-full bg-accent" style={{ width: `${w}%` }} />
          </div>
        ))}
      </div>
      <p className="font-mono text-[0.7em] text-accent tabular-nums">{hero.scriptScore}</p>
    </div>,
    <div
      key="cap"
      className="flex h-full items-end justify-center bg-[linear-gradient(160deg,#3a2216,#120c0a)] p-[0.8em]"
    >
      <p className="text-center font-display text-[1.2em] leading-tight font-bold text-white">
        <span className="rounded bg-black/55 px-[0.3em] [box-decoration-break:clone]">
          {f.captionSample}
        </span>
      </p>
    </div>,
    line(1),
    <div key="sched" className="flex h-full flex-col justify-between p-[0.9em]">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-[0.4em] text-[0.85em] text-ink">
          <Icon name="calendar" width="1.1em" height="1.1em" className="text-muted" />
          {hero.scheduleCard}
        </span>
        <span className="flex size-[1.3em] items-center justify-center rounded-full bg-accent text-accent-ink">
          <Icon name="check" width="0.8em" height="0.8em" strokeWidth={2.4} />
        </span>
      </div>
      <p className="font-mono text-[0.75em] text-muted tabular-nums">{hero.scheduleWhen}</p>
      <div className="flex gap-[0.4em] text-[0.7em] text-ink">
        <span className="rounded bg-white/[0.07] px-[0.5em] py-[0.2em]">Instagram</span>
        <span className="rounded bg-white/[0.07] px-[0.5em] py-[0.2em]">LinkedIn</span>
      </div>
    </div>,
    <div
      key="zh"
      lang="zh-CN"
      className="flex h-full items-end justify-center bg-[linear-gradient(200deg,#2a1d14,#0f0b0a)] p-[0.8em]"
    >
      <p className="text-center font-display text-[1.15em] font-bold text-white">
        {local.captionZh}
      </p>
    </div>,
    <div key="cal" className="flex h-full flex-col justify-between p-[0.9em]">
      <span className="text-[0.8em] text-muted">{f.items.calendar.title}</span>
      <div className="grid grid-cols-7 gap-[0.25em]">
        {f.calendarDays.map((d, i) => (
          <div key={d} className="text-center">
            <p className="text-[0.55em] text-faint">{d}</p>
            <div
              className={`mt-[0.2em] h-[1.6em] rounded-[0.25em] ${posted.includes(i) ? 'bg-accent/80' : 'border border-dashed border-white/15'}`}
            />
          </div>
        ))}
      </div>
    </div>,
    line(2),
    <div key="ins" className="flex h-full flex-col justify-between p-[0.9em]">
      <span className="text-[0.8em] text-muted">{f.insightLabel}</span>
      <div className="flex h-[3.2em] items-end gap-[0.25em]">
        {[30, 42, 35, 48, 38, 92, 44].map((h, i) => (
          <div
            key={i}
            className={`flex-1 rounded-t-[0.2em] ${i === 5 ? 'bg-accent' : 'bg-white/[0.14]'}`}
            style={{ height: `${h}%` }}
          />
        ))}
      </div>
    </div>,
    <dl
      key="glass"
      className="flex h-full flex-col justify-center gap-[0.2em] p-[0.9em] font-mono text-[0.72em]"
    >
      {f.glass.map(([k, v], i) => (
        <div key={k} className="flex gap-[0.5em]">
          <dt className="text-faint">{k}:</dt>
          <dd className={i === 1 ? 'text-accent' : 'text-muted'}>{v}</dd>
        </div>
      ))}
    </dl>,
    line(3),
    <div key="cost" className="flex h-full flex-col justify-between p-[0.9em]">
      <span className="flex items-center gap-[0.4em] text-[0.8em] text-muted">
        <Icon name="rupee" width="1.1em" height="1.1em" />
        {pricing.estimate}
      </span>
      <p className="text-[0.8em] leading-snug text-ink">{pricing.estimateLine}</p>
      <p className="rounded-[0.35em] bg-white/[0.06] px-[0.5em] py-[0.25em] font-mono text-[0.8em] text-ink tabular-nums">
        {pricing.estimateValue}
      </p>
    </div>,
  ];
  const pictures: Slot[] = [
    { shot: 'story-1' },
    { shot: 'thumb-myth' },
    { shot: 'story-3' },
    { shot: 'hero-reel', tall: true },
    { shot: 'thumb-tips' },
    { shot: 'creator' },
    { shot: 'story-2' },
    { shot: 'thumb-new' },
    { shot: 'story-4' },
  ];
  // Pictures on the even points and drawn cards between them, so neither clumps on one side.
  const slots: Slot[] = [];
  for (let i = 0, a = 0, b = 0; i < N; i++) {
    const pic = i % 2 === 0 && a < pictures.length ? pictures[a++] : undefined;
    slots.push(pic ?? { drawn: drawn[b++] ?? null });
  }

  useEffect(() => {
    const sec = section.current;
    const st = stage.current;
    const w = world.current;
    const h = headline.current;
    if (!sec || !st || !w || !h) return;
    const cards = Array.from(st.querySelectorAll<HTMLElement>('[data-card]'));
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let R = 300;
    let persp = 1150;
    let lastW = 0;
    let lastH = 0;
    const layout = (force = false) => {
      const vw = st.clientWidth;
      const vh = st.clientHeight;
      if (!force && Math.abs(vw - lastW) < 20 && Math.abs(vh - lastH) < 20) return;
      lastW = vw;
      lastH = vh;
      const hr = vw <= 380 ? 0.38 : vw <= 640 ? 0.42 : 0.46;
      const wr = vw <= 380 ? 0.48 : vw <= 640 ? 0.52 : 0.58;
      const floor = vw <= 380 ? 108 : vw <= 640 ? 120 : 155;
      R = Math.max(floor, Math.min(480, vh * hr, vw * wr));
      const scale = vw <= 380 ? 0.44 : vw <= 640 ? 0.46 : 0.47;
      const cw = Math.round(Math.max(72, R * scale));
      persp = vw <= 380 ? 620 : vw <= 640 ? 760 : vw <= 900 ? 920 : 1150;
      st.style.perspective = `${persp}px`;
      st.style.setProperty('--cw', `${cw}px`);
      cards.forEach((card, i) => {
        const pt = POINTS[i]!;
        const tall = card.dataset.tall !== undefined;
        const ch = tall ? cw * 1.25 : cw / 1.5;
        card.style.width = `${cw}px`;
        card.style.height = `${ch}px`;
        card.style.marginLeft = `${-cw / 2}px`;
        card.style.marginTop = `${-ch / 2}px`;
        card.style.fontSize = `${cw / 13}px`;
        card.style.transform = `translate3d(${pt.x * R}px, ${-pt.y * R}px, ${pt.z * R}px) rotateY(${pt.lon}deg) rotateX(${pt.lat}deg)`;
      });
    };
    layout(true);

    // Camera state. The ball only drifts slowly; a drag adds momentum that fades out.
    const tilt = -4;
    let spin = 0;
    let dragX = 0;
    let dragY = 0;
    let velX = 0;
    let velY = 0;
    let camZ = 0;
    let dragging = false;
    const last: { o: number[]; d: number[] } = { o: [], d: [] };

    const frame = () => {
      const lit = document.documentElement.dataset.lit !== undefined;
      if (!dragging && !lit) {
        if (!reduced) spin += 0.045;
        dragX += velX;
        dragY += velY;
        velX *= 0.94;
        velY *= 0.94;
        if (Math.abs(velX) < 0.002) velX = 0;
        if (Math.abs(velY) < 0.002) velY = 0;
      }
      dragY = clamp(tilt + dragY, -32, 32) - tilt;

      const rect = sec.getBoundingClientRect();
      const run = Math.max(1, rect.height - window.innerHeight);
      const p = reduced ? 0 : clamp(-rect.top / run, 0, 1);
      camZ += (p * Math.min(150, R * 0.32) - camZ) * 0.075;

      const sx = tilt + dragY;
      const sy = spin + dragX + p * 55;
      w.style.transform = `translateZ(${camZ}px) rotateY(${sy}deg) rotateX(${sx}deg)`;
      h.style.transform = `rotateX(${-sx}deg) rotateY(${-sy}deg) translateZ(${R * 0.62}px)`;
      h.style.opacity = String(Math.max(0, 1 - p * 0.55));

      const ax = sx / DEG;
      const ay = sy / DEG;
      const shade = 1 - Math.min(0.5, p);
      const near = persp * 0.66;
      cards.forEach((card, i) => {
        const pt = POINTS[i]!;
        const Y = -pt.y;
        const z1 = Y * Math.sin(ax) + pt.z * Math.cos(ax);
        const zf = -pt.x * Math.sin(ay) + z1 * Math.cos(ay);
        const base = 0.14 + 0.86 * Math.pow((zf + 1) / 2, 0.85);
        const d = Math.round(shade * (1 - base) * 100) / 100;
        const absZ = zf * R + camZ;
        const o = absZ > near ? Math.round(Math.max(0, 1 - (absZ - near) / 190) * 100) / 100 : 1;
        if (last.d[i] !== d) {
          card.style.setProperty('--d', String(d));
          last.d[i] = d;
        }
        if (last.o[i] !== o) {
          card.style.setProperty('--o', String(o));
          last.o[i] = o;
        }
      });
    };

    let raf = 0;
    let running = false;
    const loop = () => {
      frame();
      raf = requestAnimationFrame(loop);
    };
    frame();
    const io = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting && !running) {
        running = true;
        raf = requestAnimationFrame(loop);
      } else if (!entry?.isIntersecting && running) {
        running = false;
        cancelAnimationFrame(raf);
      }
    });
    io.observe(sec);

    // Dragging: horizontal turns, vertical tilts (on touch, vertical is left to the page scroll).
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastY = 0;
    let pointer: PointerEvent['pointerType'] = 'mouse';
    let id = -1;
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      id = e.pointerId;
      pointer = e.pointerType;
      startX = lastX = e.clientX;
      startY = lastY = e.clientY;
      dragged.current = false;
      velX = velY = 0;
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      const slop = pointer === 'touch' ? 14 : 6;
      if (!dragging) {
        const mx = Math.abs(e.clientX - startX);
        const my = Math.abs(e.clientY - startY);
        if (Math.max(mx, my) < slop) return;
        if (pointer === 'touch' && my > mx * 1.15) {
          id = -1;
          return;
        }
        dragging = true;
        dragged.current = true;
        st.setPointerCapture(e.pointerId);
        st.dataset.dragging = '';
      }
      const dx = (e.clientX - lastX) * 0.13;
      const dy = pointer === 'touch' ? 0 : -(e.clientY - lastY) * 0.13;
      lastX = e.clientX;
      lastY = e.clientY;
      dragX += dx;
      dragY += dy;
      velX = reduced ? 0 : dx;
      velY = reduced ? 0 : dy;
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      dragging = false;
      delete st.dataset.dragging;
      // Let the click that follows a drag see the flag, then clear it.
      window.setTimeout(() => (dragged.current = false), 0);
    };
    st.addEventListener('pointerdown', onDown);
    st.addEventListener('pointermove', onMove);
    st.addEventListener('pointerup', onUp);
    st.addEventListener('pointercancel', onUp);

    const ro = new ResizeObserver(() => layout());
    ro.observe(st);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      st.removeEventListener('pointerdown', onDown);
      st.removeEventListener('pointermove', onMove);
      st.removeEventListener('pointerup', onUp);
      st.removeEventListener('pointercancel', onUp);
    };
  }, []);

  return (
    <section ref={section} aria-label={t.label} className="orbit relative h-[190vh]">
      <div className="sticky top-0 h-svh overflow-hidden">
        <div
          aria-hidden="true"
          className="orbit-vignette pointer-events-none absolute inset-0 z-10"
        />
        <p className="absolute inset-x-0 top-24 z-20 flex items-center justify-center gap-2 text-sm text-accent">
          <span className="h-px w-6 bg-accent/60" />
          {t.eyebrow}
          <span className="h-px w-6 bg-accent/60" />
        </p>
        <div ref={stage} className="orbit-stage absolute inset-0">
          <div ref={world} className="orbit-world">
            <div className="orbit-orb">
              {slots.map((slot, i) => (
                <div
                  key={i}
                  data-card=""
                  data-tall={'tall' in slot && slot.tall ? '' : undefined}
                  className="orbit-card"
                >
                  {'shot' in slot ? (
                    <button
                      type="button"
                      aria-label={`${shots.open}: ${shots.items[slot.shot].title}`}
                      aria-haspopup="dialog"
                      className="orbit-face cursor-zoom-in focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                      onClick={(e) => {
                        if (!dragged.current) openShot(slot.shot, e.currentTarget);
                      }}
                    >
                      <Image
                        src={`/img/${slot.shot}.webp`}
                        alt=""
                        fill
                        sizes="240px"
                        className="object-cover"
                        draggable={false}
                      />
                    </button>
                  ) : (
                    <div className="orbit-face bg-surface" aria-hidden="true">
                      {slot.drawn}
                    </div>
                  )}
                  <div className="orbit-back" aria-hidden="true" />
                </div>
              ))}
            </div>
            <h2 ref={headline} className="orbit-headline">
              <span className="inner">{t.title}</span>
            </h2>
          </div>
        </div>
        <p
          className="orbit-hint absolute inset-x-0 bottom-8 z-20 flex items-center justify-center gap-3 text-xs text-muted"
          aria-hidden="true"
        >
          <span className="cue-line" />
          {t.hint}
          <span className="cue-line" />
        </p>
      </div>
    </section>
  );
}
