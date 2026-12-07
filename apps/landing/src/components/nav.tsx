'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import type { Copy, Locale } from '@/app/[lang]/messages';
import { signInUrl, signUpUrl } from '@/lib/links';
import { Logo } from './logo';

/** The top bar: transparent over the hero, a quiet surface once the page scrolls. */
export function Nav({ t, lang }: { t: Copy['nav']; lang: Locale }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // The open menu covers the page: hold the page still, and let Escape or a wider screen close it.
  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    root.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const wide = window.matchMedia('(min-width: 768px)');
    const onWide = () => wide.matches && setOpen(false);
    window.addEventListener('keydown', onKey);
    wide.addEventListener('change', onWide);
    return () => {
      root.style.overflow = '';
      window.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', onWide);
    };
  }, [open]);

  const links = [
    { href: '#how', label: t.how },
    { href: '#features', label: t.features },
    { href: '#pricing', label: t.pricing },
    { href: '#faq', label: t.faq },
  ];
  const other = lang === 'en' ? 'zh' : 'en';

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-colors duration-300 ${
          open
            ? 'border-b border-transparent'
            : scrolled
              ? 'border-b border-white/[0.06] bg-canvas/85 backdrop-blur-md'
              : 'border-b border-transparent'
        } pt-[env(safe-area-inset-top)]`}
      >
        <nav className="safe-x relative z-10 mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <a
            href={`/${lang}`}
            className="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            <Logo />
          </a>
          <ul className="hidden items-center gap-8 md:flex">
            {links.map((l) => (
              <li key={l.href}>
                <a href={l.href} className="text-sm text-muted transition-colors hover:text-ink">
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
          <div className="hidden items-center gap-5 md:flex">
            <a
              href={`/${other}`}
              hrefLang={other === 'zh' ? 'zh-CN' : 'en'}
              aria-label={t.languageLabel}
              className="text-sm text-muted transition-colors hover:text-ink"
            >
              {t.language}
            </a>
            <a href={signInUrl} className="text-sm text-muted transition-colors hover:text-ink">
              {t.signIn}
            </a>
            <a
              href={signUpUrl}
              className="inline-flex h-9 items-center rounded-full bg-accent px-4 text-sm font-medium text-accent-ink transition-transform hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {t.cta}
            </a>
          </div>
          <button
            type="button"
            className="menu-bars relative inline-flex size-11 items-center justify-center rounded-lg text-ink md:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? t.close : t.menu}
            onClick={() => setOpen((v) => !v)}
          >
            <span aria-hidden="true" className="relative block h-4 w-6">
              <i />
              <i />
            </span>
          </button>
        </nav>
      </header>
      {/* Mobile menu: wipes down over the whole screen, links rising in one after another. */}
      <div
        id="mobile-menu"
        inert={!open}
        data-open={open ? '' : undefined}
        className="menu-sheet fixed inset-0 z-40 flex flex-col bg-[#0b0b0d] px-6 pt-[calc(6rem+env(safe-area-inset-top))] pb-[calc(2rem+env(safe-area-inset-bottom))] md:hidden"
      >
        <ul className="flex flex-col gap-1">
          {links.map((l, i) => (
            <li key={l.href} className="menu-item" style={{ '--i': i } as CSSProperties}>
              <a
                href={l.href}
                onClick={() => setOpen(false)}
                className="block py-1 font-display text-[clamp(28px,9vw,54px)] leading-tight font-semibold text-ink/60 transition-colors hover:text-ink focus-visible:text-ink"
              >
                {l.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="menu-item mt-auto" style={{ '--i': links.length } as CSSProperties}>
          <div className="flex items-center gap-6 text-base text-muted">
            <a
              href={`/${other}`}
              hrefLang={other === 'zh' ? 'zh-CN' : 'en'}
              aria-label={t.languageLabel}
              className="hover:text-ink"
            >
              {t.language}
            </a>
            <a href={signInUrl} className="hover:text-ink">
              {t.signIn}
            </a>
          </div>
          <a
            href={signUpUrl}
            className="mt-6 flex h-12 items-center justify-center rounded-full bg-accent text-base font-medium text-accent-ink"
          >
            {t.cta}
          </a>
        </div>
      </div>
    </>
  );
}
