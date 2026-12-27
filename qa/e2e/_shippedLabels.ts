import fs from 'node:fs';
import path from 'node:path';
import { expect, type Page } from '@playwright/test';

/** THE WORDS THAT SHIP. A label row reaches a customer through the labels table, and the verdict row's new words (migration 20261222c) are in no database yet, so the runner's /api/labels does not have them
 *  and every language reads English there. This reads the migration files themselves (every insert into lhq_labels, in file order) and lays them over what /api/labels answers, for the four offered languages:
 *  a row from a file dated 20261201 or later always wins (it is this release's), an older file's row only fills a key the table has no translation for. The page is served that merged table (see the route in the test). */
const SHIPPED_LOCALES = ['en', 'ko', 'zh', 'ru', 'ar'];
let shippedCache: Record<string, Record<string, string>> | null = null;
function shippedRows(): Record<string, Record<string, string>> {
  if (shippedCache) return shippedCache;
  const dir = path.join(process.cwd(), 'supabase', 'migrations'); const out: Record<string, Record<string, string>> = {}; for (const l of SHIPPED_LOCALES) out[l] = {};
  const files = fs.readdirSync(dir).filter((x) => /labels.*\.sql$/i.test(x)).sort();
  for (const file of files) {
    const recent = file >= '20261201'; const sql = fs.readFileSync(path.join(dir, file), 'utf8');
    for (const m of sql.matchAll(/\('([A-Z0-9_]+)'\s*,\s*'([a-zA-Z-]+)'\s*,\s*'((?:[^']|'')*)'\s*\)/g)) {
      const [, key, loc, raw] = m; if (!SHIPPED_LOCALES.includes(loc)) continue;
      const val = raw.replace(/''/g, "'"); const marked = out[loc]; if (recent) marked[key] = '\u0001' + val; else if (!(marked[key] ?? '').startsWith('\u0001')) marked[key] = '\u0002' + val;
    }
  }
  /* \u0001 = this release's row (wins), \u0002 = an older row (fills a gap only) */
  shippedCache = out; return out;
}

/** Serve the page the label table a customer will have once this checkout's label migrations are applied: what /api/labels answers for the language, with the migration rows laid over it (rule in shippedRows).
 *  Call it BEFORE the page loads. Returns the merged table. English needs no stub (its words are the shipped defaults) but is returned the same way. */
export async function serveShippedWords(page: Page, lang: string): Promise<Record<string, string>> {
  const fromApi = async (loc: string) => { const r = await page.request.get(`/api/labels?locale=${loc}`); expect(r.ok(), `/api/labels?locale=${loc} answered ${r.status()}`).toBe(true); const j = await r.json() as Record<string, unknown>; return { wrapped: !!j.labels && typeof j.labels === 'object', whole: j, table: ((j.labels as Record<string, string> | undefined) ?? j) as Record<string, string> }; };
  const apiLang = await fromApi(lang), apiEn = await fromApi('en'); const shipped = shippedRows()[lang]; const merged: Record<string, string> = { ...apiLang.table };
  for (const [k, v] of Object.entries(shipped)) { const win = v.startsWith('\u0001'); const val = v.slice(1); const noTranslation = merged[k] === undefined || (lang !== 'en' && merged[k] === apiEn.table[k]); if (win || noTranslation) merged[k] = val; }
  await page.route('**/api/labels**', async (r) => {
    if (new URL(r.request().url()).searchParams.get('locale') !== lang) return r.fallback();
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(apiLang.wrapped ? { ...apiLang.whole, labels: merged } : merged) });
  });
  return merged;
}

/** A signed-in account's saved language (user_settings.language) wins over the stored one on arrival (components/LanguageSync.tsx). To see the app in another language as a signed-in user, answer the page's own read of its settings with that language.
 *  The rewrite is on the response only: nothing is written to the database. */
export async function answerAccountLanguage(page: Page, lang: string): Promise<void> {
  await page.route(/\/rest\/v1\/[a-z_]*user_settings/, async (r) => {
    if (r.request().method() !== 'GET') return r.fallback();
    const res = await r.fetch(); let body: unknown; try { body = await res.json(); } catch { return r.fulfill({ response: res }); }
    const set = (row: unknown) => { if (row && typeof row === 'object') (row as Record<string, unknown>).language = lang; };
    if (Array.isArray(body)) body.forEach(set); else set(body);
    return r.fulfill({ response: res, body: JSON.stringify(body), contentType: 'application/json' });
  });
}
