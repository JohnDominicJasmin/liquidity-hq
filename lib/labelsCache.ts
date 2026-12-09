/* The label table kept in the browser, per language (moved here from components/LabelsProvider.tsx so the translated home pages can fill it too, item 141).
 *
 * WHY THE HOME PAGES FILL IT: a visitor who reads /ko and presses into the app loads a fresh page, and the page paints in English until the words arrive (91 KB for Korean) and React has
 * taken over. Measured on production by QA (#1185, 2026-12-08): 310 to 920 ms after first paint on a fast line, and on that line the wait is the table. If the browser already holds the table
 * (the home page fetched it while the visitor was reading), the provider applies it the moment React takes over, and no download is waited for. It stores PUBLIC UI copy only, keyed by
 * language; it does not choose the visitor's language (that is still saved only when they press into the app: lib/labels.ts saveLocaleIfNoneChosen).
 *
 * Last-known-good per locale. Never cache a fail-open {}: that would poison every later load with raw keys. */
import type { Locale } from '@/lib/labels';

export const MAP_CACHE_PREFIX = 'lhq_labels_cache_v1_';

export function loadCachedMap(locale: Locale): Record<string, string> | null {
  try {
    const raw = localStorage.getItem(MAP_CACHE_PREFIX + locale);
    return raw ? JSON.parse(raw) as Record<string, string> : null;
  } catch { return null; }
}

export function saveCachedMap(locale: Locale, map: Record<string, string>) {
  if (Object.keys(map).length === 0) return;
  try { localStorage.setItem(MAP_CACHE_PREFIX + locale, JSON.stringify(map)); } catch { /* ignore */ }
}

/** Fetch one language's table and keep it, in idle time, so the next page load starts with it. Best effort: a failure changes nothing. */
export function prefetchLabels(locale: Locale): void {
  if (typeof window === 'undefined' || locale === 'en') return;
  const run = () => {
    fetch(`/api/labels?locale=${encodeURIComponent(locale)}`, { signal: AbortSignal.timeout?.(20_000) })
      .then(r => (r.ok ? r.json() : null))
      .then((data: unknown) => {
        if (data && typeof data === 'object' && !Array.isArray(data) && Object.keys(data as object).length > 0) saveCachedMap(locale, data as Record<string, string>);
      })
      .catch(() => { /* the app page asks for the words itself, as before */ });
  };
  const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
  if (typeof w.requestIdleCallback === 'function') w.requestIdleCallback(run, { timeout: 1500 });
  else setTimeout(run, 1000);
}
