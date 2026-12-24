'use client';
import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import type { Locale } from '@/lib/i18n/dictionaries';
import { saveLocalLocale } from '@/lib/labels';

const OPTIONS: Array<{ code: Locale; label: string; href: string }> = [
  { code: 'en', label: 'English',  href: '/' },
  { code: 'ko', label: '한국어',    href: '/ko' },
  { code: 'zh', label: '中文',      href: '/zh' },
  /* Russian has a live landing (/ru, SUPPORTED_LOCALES and AVAILABLE_LOCALES) and was missing here, so on /ru the picker read 'English' / 'EN' and never offered it (#1185, PM 2026-11-13). */
  { code: 'ru', label: 'Русский',   href: '/ru' },
  // العربية was here. Removed 2026-08-08 (#138): the translation is complete
  // but the layout does not mirror, so choosing it produced Arabic text in a
  // left-to-right layout. The dictionary is kept in lib/i18n/dictionaries.ts -
  // see the comment there for what putting it back needs.
];

export default function LanguageSwitcher({ locale }: { locale: Locale }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const current = OPTIONS.find(o => o.code === locale) ?? OPTIONS[0];

  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    /* Escape closes the menu and puts focus back on the button that opened it (#1185). */
    function onKey(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      setOpen(false);
      ref.current?.querySelector<HTMLElement>('.lp-lang-btn')?.focus();
    }
    document.addEventListener('mousedown', onClickOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClickOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} style={{ position: 'relative' }}>
      <button
        onClick={() => setOpen(v => !v)}
        aria-expanded={open}
        className="lp-lang-btn"
        style={{
          fontSize: 'var(--fs-caption)', fontWeight: 600, color: 'var(--txt2)',
          background: 'var(--bg2)', border: '0.5px solid var(--bdr)',
          padding: '6px 10px', cursor: 'pointer',
          display: 'inline-flex', alignItems: 'center', gap: 5,
        }}
      >
        <span className="lp-lang-full">{current.label}</span>
        <span className="lp-lang-short">{current.code.toUpperCase()}</span>
        <span aria-hidden="true" style={{ fontSize: '0.6875rem', opacity: 0.6 }}>▾</span>
      </button>
      {open && (
        <div className="lp-lang-menu" style={{
          position: 'absolute', top: 'calc(100% + 6px)', insetInlineEnd: 0, zIndex: 50,
          background: 'var(--bg1)',
          overflow: 'hidden', boxShadow: '0 8px 32px rgba(0,0,0,0.18)', minWidth: 120,
        }}>
          {OPTIONS.map(o => (
            <Link
              key={o.code}
              href={o.href}
              aria-current={o.code === locale ? 'true' : undefined}
              onClick={() => { saveLocalLocale(o.code); setOpen(false); }}
              style={{
                display: 'block', padding: '9px 14px', fontSize: 'var(--fs-label)', textDecoration: 'none',
                color: o.code === locale ? 'var(--accent-2)' : 'var(--txt2)',
                background: o.code === locale ? 'var(--accent-bg)' : 'transparent',
              }}
            >
              {o.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
