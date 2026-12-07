'use client';
import { deadlineSignal } from '@/lib/deadlineSignal';
import { use, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { htmlLangFor } from '@/lib/htmlLang';
import { LabelsContext, Locale, loadLocalLocale, saveLocalLocale, saveLocaleCookie, interpolate } from '@/lib/labels';
import { offeredLocaleFromPath } from '@/lib/locales';
import type { LabelKey } from '@/lib/labelKeys';
// Public by construction: this file ships in every visitor's JS. The admin console's `OPS_*` copy
// is NOT in it - that is lib/labelDefaults.ops.en.json, imported only by server code (#1632 item 15).
// The whole English table is NOT imported here any more (#1185 slow-3G, option B, DRAFT): the public routes paint from the small
// critical subset below and the rest loads after first paint; every other route waits for the whole table (see the render below).
import CRITICAL_EN_LABELS from '@/lib/labelDefaults.critical.json';
import { loadFullEnglish, fullEnglishIfLoaded, type LabelTable } from '@/lib/labelsFull';
import { isCriticalLabelRoute } from '@/lib/labelCriticalRoutes';

// Not user-scoped (labels are public content, same for every visitor), so
// this mounts outside AuthProvider and doesn't wait on auth to hydrate -
// see components/AppShell.tsx. Mirrors SettingsProvider's localStorage-first
// pattern: the saved locale applies immediately on mount (no flash back to
// English on reload), then a fetch keeps the label map in sync with it.
//
// DEFAULT_EN_LABELS (a static build-time snapshot of the `en` locale - see
// "regenerating lib/labelDefaults.en.json" in pendings/I18N_MIGRATION.md for
// how/when to refresh it) seeds the initial `map` state instead of `{}`. Every
// full page load / hard navigation (typing a URL, refresh - not just a
// client-side Link click) server-renders this component from scratch with
// no access to localStorage, so without a real default the FIRST PAINT -
// including the server-rendered HTML itself, confirmed via curl - showed
// raw KEY_NAME strings for every label on the page until the post-mount
// effect below resolved. Seeding with real English text instead means the
// worst case is a brief flash of English before the user's real locale
// swaps in (same as any i18n framework's default-locale fallback), never a
// raw internal key. Hydration-safe: server and client run this exact same
// static import for the initial render, so there's no mismatch - the
// locale/live-data swap only happens in the effect, same as before.

const MAP_CACHE_PREFIX = 'lhq_labels_cache_v1_';

// Last-known-good label map per locale, so a repeat visit/navigation can
// paint real text immediately instead of raw KEY_NAME fallbacks for however
// long the network fetch takes. Never cache a fail-open {} - that would
// poison every future load with permanent raw keys.
function loadCachedMap(locale: Locale): Record<string, string> | null {
  try {
    const raw = localStorage.getItem(MAP_CACHE_PREFIX + locale);
    return raw ? JSON.parse(raw) as Record<string, string> : null;
  } catch { return null; }
}
function saveCachedMap(locale: Locale, map: Record<string, string>) {
  if (Object.keys(map).length === 0) return;
  try { localStorage.setItem(MAP_CACHE_PREFIX + locale, JSON.stringify(map)); } catch { /* ignore */ }
}

/** The saved table as stored text, to tell whether a fetched one differs from what is already on screen. */
function cachedText(locale: Locale): string | null {
  try { return localStorage.getItem(MAP_CACHE_PREFIX + locale); } catch { return null; }
}

export default function LabelsProvider({
  children,
  localeFromPath = false,
}: {
  children: React.ReactNode;
  /* Set by app/global-not-found.tsx only. When the URL's first segment is an
     offered locale (/ko/nope), use it instead of the saved preference. */
  localeFromPath?: boolean;
}) {
  const [locale, setLocaleState] = useState<Locale>('en');
  /* THE ENGLISH BASE AND THE LOCALE LAYER (#1185 slow-3G, option B, DRAFT). The map used to be `useState(DEFAULT_EN_LABELS)` with the whole table in the bundle. It is now base + overrides:
       base      = the whole English table when this route has it, else the critical subset (lib/labelDefaults.critical.json);
       overrides = what a fetched or cached locale table says, layered OVER the base exactly as `{ ...DEFAULT_EN_LABELS, ...data }` was.
     A public route (lib/labelCriticalRoutes.ts) starts on the subset and loads the whole table after first paint (effect below); the server render and the first client render both use the subset, so
     they match. Any other route cannot paint from a subset (it uses keys the subset does not hold), so it WAITS for the whole table with React `use` (conditional `use` is allowed): the server HTML is
     the same complete English as before and no route ever shows a raw key because a table had not arrived. */
  const pathname = usePathname();
  const lazy = localeFromPath || isCriticalLabelRoute(pathname);
  const [fullEn, setFullEn] = useState<LabelTable | null>(null);
  const full: LabelTable | null = lazy ? (fullEn ?? fullEnglishIfLoaded()) : use(loadFullEnglish());
  const base: LabelTable = full ?? (CRITICAL_EN_LABELS as LabelTable);
  const [overrides, setOverrides] = useState<LabelTable | null>(null);
  const map = useMemo<LabelTable>(() => (overrides ? { ...base, ...overrides } : base), [base, overrides]);
  const [loading, setLoading] = useState(true);
  const reqId = useRef(0);
  /* THE TEXT OF THE TABLE NOW ON SCREEN (#2902 item 16). Every visit fetched the same table, parsed it, redrew the whole app with it and
     wrote it back to storage. When the reply is that same text there is nothing to do. Kept here rather than re-read from storage, which
     another tab may have changed. */
  const shownText = useRef<string | null>(null);

  const fetchLabels = useCallback((l: Locale) => {
    const id = ++reqId.current;
    // With a saved table already on screen nothing is waiting, and flipping this redrew every part of the app twice.
    if (shownText.current === null) setLoading(true);
    // No `cache: 'no-store'` any more. The route now sends
    // `max-age=0, s-maxage=60`, which already forces the browser to revalidate
    // while letting Cloudflare serve the response from an edge PoP. Keeping
    // no-store here would have opted this request out of that entirely, which
    // is the whole point of the change.
    fetch(`/api/labels?locale=${encodeURIComponent(l)}`, { signal: deadlineSignal(20_000) })
      .then(r => r.text())
      .then(text => {
        if (reqId.current !== id) return; // a newer locale switch has since started
        if (text === shownText.current) return; // the table on screen is this one
        const data = JSON.parse(text);

        /* Two guards, and neither is paranoia - both failure modes are live.
         *
         * 1. EMPTY PAYLOAD. app/api/labels deliberately answers `200 {}` on any
         *    DB error, trusting the client to fall back. This used to call
         *    setMap(data) unconditionally, which replaced all 2,570 seeded
         *    English defaults with nothing - and since t() is `map[key] ?? key`,
         *    every string on every page became its raw key: NAV_SIGN_IN,
         *    NAV_DASHBOARD, and so on. The .catch below covers a network
         *    failure but not a SUCCESSFUL response carrying an empty object.
         *    Each half was defensible alone; together they defeated the seed.
         *    Note saveCachedMap already refused to cache an empty map - the
         *    same suspicion, one line further down, never applied here.
         *
         * 2. PARTIAL PAYLOAD. Merging over the defaults rather than replacing
         *    them means a truncated response degrades to English instead of to
         *    raw keys. app/api/labels warns about PostgREST's db-max-rows cap
         *    for exactly this reason, and a locale that is only half-translated
         *    hits it too - missing keys now show English, which is a normal
         *    i18n fallback rather than a broken page.
         *
         * Found by QA, and found sideways: the e2e job running without Supabase
         * env produced an /arena overflow and /markets CLS 0.255, which read as
         * two layout bugs. The cause was raw keys being longer than their
         * English strings and widening the layout. */
        if (!data || typeof data !== 'object' || Array.isArray(data) || Object.keys(data).length === 0) {
          return; // keep whatever is on screen - defaults, or the last good map
        }
        setOverrides(data);
        saveCachedMap(l, data);
        shownText.current = text;
      })
      .catch(() => { /* keep last-known map on transient failure */ })
      .finally(() => { if (reqId.current === id) setLoading(false); });
  }, []);

  // Runs once, after hydration (avoids an SSR-vs-client text mismatch from
  // reading localStorage during render). Resolves the real saved locale and
  // fetches it directly - deliberately NOT two effects chained through a
  // `locale` state change, which used to fetch English first and then the
  // real locale a beat later (a wasted request, and a longer raw-key flash).
  useEffect(() => {
    /* The URL's locale is READ, never SAVED (no saveLocalLocale): following a
       mistyped /ko link must not change the language the rest of the app opens
       in. No locale segment, or one not offered, falls back to the saved
       preference, which itself falls back to English. The lang effect below
       then follows `locale`, so <html lang> matches the rendered copy. */
    const fromPath = localeFromPath ? offeredLocaleFromPath(window.location.pathname) : null;
    const real = fromPath ?? loadLocalLocale();
    // A visitor whose language was saved before the cookie existed gets it now, so their next /arena load is server-rendered in it (#1263). Never from the URL's locale, same rule as above.
    if (!fromPath) saveLocaleCookie(real);
    setLocaleState(real);
    const cached = loadCachedMap(real);
    /* Merged over the defaults, not substituted for them - a cache written
       by an older build, or for a locale that is only partly translated, would
       otherwise render its missing keys raw. Same reasoning as the fetch path
       above. */
    shownText.current = cached ? cachedText(real) : null;
    if (cached) { setOverrides(cached); setLoading(false); }
    fetchLabels(real);
  }, [fetchLabels, localeFromPath]);

  /* <html lang> and dir, set from HERE because this is the component that owns
     the locale (#164).

     It lived in a separate <HtmlLangSync /> mounted next to <AppShell> in the
     root layout, which is OUTSIDE LabelsProvider - so its useLabels() returned
     the context default and lang stayed 'en' on every route while the page
     rendered Korean. QA measured that in a browser; no source-level test could
     see it, because the hook really was being called.

     AppShell has four branches and every one of them wraps in LabelsProvider,
     so putting it here covers every route and cannot drift when a fifth branch
     is added - which mounting the component in each branch would not. */
  useEffect(() => {
    const { lang, dir } = htmlLangFor(pathname, locale);
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [pathname, locale]);
  /* The rest of the English table, once the page has painted (public routes only; other routes already have it). requestIdleCallback with a timeout, so a busy phone still gets it within a few seconds;
     the merge changes no visible text (every key the page rendered has the same value in both tables), it only supplies the keys a later screen, menu or dialog will ask for. */
  useEffect(() => {
    if (!lazy || fullEn) return;
    let cancelled = false;
    const go = () => { loadFullEnglish().then(t => { if (!cancelled) setFullEn(t); }).catch(() => { /* keeps the subset */ }); };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(go, { timeout: 2500 });
      return () => { cancelled = true; w.cancelIdleCallback?.(id); };
    }
    const id = setTimeout(go, 1500);
    return () => { cancelled = true; clearTimeout(id); };
  }, [lazy, fullEn]);
  const setLocale = useCallback((l: Locale) => {
    setLocaleState(l);
    saveLocalLocale(l);
    const cached = loadCachedMap(l);
    shownText.current = cached ? cachedText(l) : null;
    if (cached) setOverrides(cached);
    fetchLabels(l);
  }, [fetchLabels]);

  // `t` and the context value below are memoized, and the reason matters
  // beyond tidiness.
  //
  // Both used to be created fresh on every render of this provider - `t` a new
  // arrow function, the value a new object literal. Since this provider wraps
  // the entire app, that meant every consumer of useLabels() re-rendered
  // whenever LabelsProvider rendered for any reason at all.
  //
  // It also made `t` impossible to depend on honestly. Roughly a dozen effects
  // and callbacks across the app use `t` to build strings, and every one of
  // them had to omit it from its dependency list, because including an
  // identity that changes every render would have re-run data fetches in a
  // loop. So they all silently captured whichever `t` existed on first render
  // and kept using it - meaning text produced inside those effects never
  // re-translated when the user switched language.
  //
  // Keyed on `map`, `t` now changes identity exactly when the labels actually
  // change (locale switch, or a fetch landing) and at no other time. That makes
  // it a correct dependency AND a cheap one, which is what lets the callers be
  // fixed rather than suppressed.
  const t = useCallback(
    (key: LabelKey, vars?: Record<string, string | number>) => interpolate(map[key] ?? key, vars),
    [map],
  );

  const value = useMemo(
    () => ({ locale, setLocale, t, loading }),
    [locale, setLocale, t, loading],
  );

  return (
    <LabelsContext.Provider value={value}>
      {children}
    </LabelsContext.Provider>
  );
}
