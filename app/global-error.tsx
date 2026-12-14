'use client';

import { useEffect, useState } from 'react';
import localFont from 'next/font/local';
import './globals.css';
import { BrokenChart } from '@/components/StateArt';

/* THE APP'S OWN FONT AND LOOK (page 3 review, #3021): this screen used to be a bare document in Figtree-or-system with no logo and a hand-styled button, so it
   looked like another site. It now loads the same stylesheet, the same body face as the app (IBM Plex Sans, the terminal design's face), the brand mark and the app's
   primary button class. The theme is still chosen here before first paint, as global-not-found.tsx does. */
const plexSans = localFont({
  src: [{ path: './fonts/plex-sans-latin-var.woff2', weight: '400 700', style: 'normal' }],
  variable: '--font-sans-terminal',
  display: 'swap',
});

/* This screen renders when the root layout has already failed, so there is no label provider: four lines, in the visitor's stored language (#1185). English when nothing is stored. */
const COPY: Record<string, { title: string; body: string; again: string; home: string; report: string; dir?: 'rtl' }> = {
  en: { title: 'Something went wrong', body: "This page didn't load.", again: 'Try again', home: 'Go to Dashboard', report: 'Report a problem' },
  ko: { title: '문제가 발생했습니다', body: '페이지를 불러오지 못했습니다.', again: '다시 시도', home: '대시보드로 가기', report: '문제 신고' },
  zh: { title: '出了点问题', body: '页面未能加载。', again: '重试', home: '前往仪表板', report: '反馈问题' },
  ru: { title: 'Что-то пошло не так', body: 'Страница не загрузилась.', again: 'Попробовать снова', home: 'На панель', report: 'Сообщить о проблеме' },
  ar: { title: 'حدث خطأ ما', body: 'تعذّر تحميل الصفحة.', again: 'حاول مرة أخرى', home: 'الانتقال إلى لوحة المعلومات', report: 'الإبلاغ عن مشكلة', dir: 'rtl' },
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
  useEffect(() => {
    /* THE THEME IS CHOSEN HERE, AFTER THE SCREEN IS UP, TOO (page 3 review, #3021: it showed DARK in light mode). When an error reaches this screen after the app has loaded, React draws it on the client,
       and a <script> drawn by React is never run, so the theme-init script below only works for an error on the server-rendered first load. Same rule as that script: the stored choice, else the system's. */
    try {
      let th = localStorage.getItem('theme');
      if (th !== 'light' && th !== 'dark') th = window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', th);
    } catch { /* storage or matchMedia blocked: the dark default stays */ }
  }, []);
  useEffect(() => {
    /* Imported only when an error actually reaches this screen: a static import put the whole SDK in every page's first-load JavaScript (#2505, QA early-load fail). */
    import('@sentry/nextjs').then(S => S.captureException(error)).catch(() => { /* monitoring unavailable */ });
  }, [error]);

  return (
    <html lang={lang} dir={c.dir} data-theme="dark" data-design="terminal" className={plexSans.variable} suppressHydrationWarning>
      <head>
        {/* Keep identical to theme-init in components/RootDocument.tsx and app/global-not-found.tsx. */}
        <script id="theme-init" dangerouslySetInnerHTML={{ __html: `(function(){try{var t=localStorage.getItem('theme');if(t!=='light'&&t!=='dark'){t=window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';}document.documentElement.setAttribute('data-theme',t);}catch(e){}})();` }} />
      </head>
      <body style={{ margin: 0, background: 'var(--bg0)', color: 'var(--txt)', display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100dvh' }}>
        <div style={{ textAlign: 'center', padding: '2rem', maxWidth: 420 }}>
          <div style={{ marginBottom: 20 }}><BrokenChart /></div>
          <h1 style={{ fontSize: 'var(--fs-section)', fontWeight: 700, margin: '0 0 8px' }}>{c.title}</h1>
          <p style={{ color: 'var(--txt2)', margin: '0 0 24px', lineHeight: 1.5 }}>{c.body}</p>
          {/* A real reload (142bh): `reset` only redrew what had just failed. The app's primary button class (.login-email-btn), full width up to 280px. */}
          {/* The offline screen's button look, inline: the .login-email-btn class turns monospace under the terminal design. */}
          <button type="button" onClick={() => window.location.reload()} style={{ display: 'block', margin: '0 auto', padding: '12px 24px', minHeight: 48, boxSizing: 'border-box', border: 0, borderRadius: 8, background: 'var(--accent-solid)', color: 'var(--on-accent)', fontFamily: 'inherit', fontSize: 'var(--fs-body)', cursor: 'pointer' }}>
            {c.again}
          </button>
          {/* Plain links on purpose: a full load starts the app afresh, which the router that just failed cannot promise. */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, marginTop: 12 }}>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/dashboard" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, boxSizing: 'border-box', padding: '0 20px', border: '1px solid var(--txt3)', borderRadius: 8, color: 'var(--txt)', fontWeight: 600, textDecoration: 'none' }}>{c.home}</a>
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a href="/contact" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, color: 'var(--txt2)', fontSize: 'var(--fs-caption)', textDecoration: 'underline' }}>{c.report}</a>
          </div>
        </div>
      </body>
    </html>
  );
}
