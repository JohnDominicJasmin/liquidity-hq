'use client';

import { useEffect, useState } from 'react';

/* This screen renders when the root layout has already failed, so there is no label provider: four lines, in the visitor's stored language (#1185). English when nothing is stored. */
const COPY: Record<string, { title: string; body: string; again: string; home: string; dir?: 'rtl' }> = {
  en: { title: 'Something went wrong', body: "This page didn't load.", again: 'Try again', home: 'Go to the home page' },
  ko: { title: '문제가 발생했습니다', body: '페이지를 불러오지 못했습니다.', again: '다시 시도', home: '홈으로 가기' },
  zh: { title: '出了点问题', body: '页面未能加载。', again: '重试', home: '返回首页' },
  ru: { title: 'Что-то пошло не так', body: 'Страница не загрузилась.', again: 'Попробовать снова', home: 'На главную' },
  ar: { title: 'حدث خطأ ما', body: 'تعذّر تحميل الصفحة.', again: 'حاول مرة أخرى', home: 'الصفحة الرئيسية', dir: 'rtl' },
};

export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const [lang, setLang] = useState('en');
  useEffect(() => {
    try { const l = localStorage.getItem('lhq_lang_v1'); if (l && Object.hasOwn(COPY, l)) setLang(l); } catch { /* storage blocked: English */ }
  }, []);
  const c = COPY[lang];
  // This screen has its own document, so it chooses the theme itself, the way the app does before first paint: the saved choice, else the device's.
  const [light, setLight] = useState(false);
  useEffect(() => {
    try {
      const saved = localStorage.getItem('theme');
      setLight(saved === 'light' || (saved !== 'dark' && window.matchMedia('(prefers-color-scheme: light)').matches));
    } catch { /* storage blocked: dark */ }
  }, []);
  const ink = light ? { ground: '#f7f6f3', text: '#111827', quiet: '#4b5563' } : { ground: '#0d0d0d', text: '#e5e7eb', quiet: '#9ca3af' };

  useEffect(() => {
    /* Imported only when an error actually reaches this screen: a static import put the whole SDK in every page's first-load JavaScript (#2505, QA early-load fail). */
    import('@sentry/nextjs').then(S => S.captureException(error)).catch(() => { /* monitoring unavailable */ });
  }, [error]);

  return (
    <html lang={lang} dir={c.dir}>
      <body style={{ margin: 0, background: ink.ground, color: ink.text, fontFamily: 'Figtree, system-ui, sans-serif', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}>
        <div style={{ textAlign: 'center', padding: '2rem' }}>
          <h2 style={{ fontSize: 'var(--fs-section)', marginBottom: '0.5rem' }}>{c.title}</h2>
          <p style={{ color: ink.quiet, marginBottom: '1.5rem' }}>{c.body}</p>
          {/* #fff STAYS HERE, and it is the one exemption from #775.
              This screen renders when the root layout has already failed, so
              no stylesheet is guaranteed. If the tokens are missing,
              `var(--accent-solid)` resolves to nothing and the button falls
              back to transparent - on this file's own #0d0d0d body, where
              white text is the readable answer and var(--on-accent) would
              resolve to nothing at all, leaving the inherited colour.
              Everywhere else the token is strictly better; here the fallback
              behaviour is the whole point, which is also why eslint.config.mjs
              already allow-lists this file. Exempted by name in
              __tests__/onAccent.test.mts rather than silently skipped. */}
          {/* A real reload (142bh): `reset` only redrew what had just failed, so the words had to ask the visitor to reload. */}
          <button
            onClick={() => window.location.reload()}
            style={{ padding: '0.5rem 1.5rem', background: 'var(--accent-solid, #1d4ed8)', color: '#fff', border: 'none', borderRadius: '0.5rem', cursor: 'pointer', fontSize: 'var(--fs-card-title)' }}
          >
            {c.again}
          </button>
          {/* A plain link on purpose: a full load starts the app afresh, which the router that just failed cannot promise. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/" style={{ display: 'block', marginTop: '0.75rem', padding: '0.75rem 0', color: ink.quiet, textDecoration: 'underline' }}>{c.home}</a>
        </div>
      </body>
    </html>
  );
}
