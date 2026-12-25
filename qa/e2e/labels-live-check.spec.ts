/* THE LABEL CHECK, LIVE (PM 2026-12-25). The database's text wins over the code's default, so a changed default with no migration never reaches the visitor and nothing notices.
 * READ-ONLY, signed out, four GETs of /api/labels and one of /api/version, plus the deployed commit's lib/labelDefaults.en.json from the public repository (raw.githubusercontent.com, at the commit /api/version names).
 * Run it after every release and before every "ready" word:
 *   gh workflow run local-db-e2e.yml --ref <branch> -f spec=labels-live-check -f base_url=https://liquidity-hq.com -f project=desktop
 * REPORTS counts and key names only, so a public run log carries no label text:
 *   [LABELCHECK] commit=<sha> en: differences=<n> ... (locale, kind, key; explained ones with the migration file; db-only keys; counts of untranslated words)
 * RED when a difference is not explained in qa/labelCheckExplained.json (locale + key + kind + the held migration's file name). Stale explanations (no longer a difference) are printed as a warning.
 * LABELCHECK_SHOW_TEXT=1 prints the two texts too: LOCAL runs only, never in a public log. The rules are in qa/tools/labelCompare.mjs, unit-tested in __tests__/labelCompare.test.mts. */
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { compareLabels } from '../tools/labelCompare.mjs';

test.skip(!process.env.E2E_BASE_URL, 'dispatch-only: reads a deployed site (E2E_BASE_URL)');
test.describe.configure({ retries: 0 });

const LOCALES = ['en', 'ko', 'zh', 'ru'] as const;
const REPO = 'JohnDominicJasmin/liquidity-hq';

test('LC1. the live label table against the deployed commit\'s shipped defaults: only explained differences', async ({ request }) => {
  test.setTimeout(180_000);
  const ver = await request.get('/api/version'); expect(ver.ok(), `/api/version answered ${ver.status()}`).toBe(true);
  const commit = String(((await ver.json()) as { commit?: string }).commit ?? ''); expect(commit, 'the deployed commit').toMatch(/^[0-9a-f]{7,40}$/);
  const getJson = async (url: string, what: string) => {
    let last = '';
    for (let i = 0; i < 3; i++) {
      const r = await request.get(url, { timeout: 60_000 }).catch((e: Error) => { last = e.message; return null; });
      if (r?.ok()) { try { return await r.json() as Record<string, unknown>; } catch (e) { last = String((e as Error).message); } } else if (r) last = `status ${r.status()}`;
      await new Promise((x) => setTimeout(x, 3000));
    }
    throw new Error(`${what} could not be read (${last.slice(0, 80)})`);
  };
  const defaults = await getJson(`https://raw.githubusercontent.com/${REPO}/${commit}/lib/labelDefaults.en.json`, `the shipped defaults at ${commit}`) as Record<string, string>;
  const tables: Record<string, Record<string, string>> = {};
  for (const l of LOCALES) { const j = await getJson(`/api/labels?locale=${l}`, `/api/labels?locale=${l}`); tables[l] = (j.labels && typeof j.labels === 'object' ? j.labels : j) as Record<string, string>; }
  /* AN EMPTY ANSWER MUST NOT READ AS "NO DIFFERENCES": both sides have to be big first */
  expect(Object.keys(defaults).length, 'the shipped defaults file is far too small').toBeGreaterThan(3000);
  for (const l of LOCALES) expect(Object.keys(tables[l]).length, `/api/labels?locale=${l} answered far too few keys`).toBeGreaterThan(3000);
  const file = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'qa', 'labelCheckExplained.json'), 'utf8')) as { explained: Array<{ locale: string; key: string; kind: string; file?: string; exception?: string }> };
  const r = compareLabels({ defaults, tables, explained: file.explained }) as { differences: Array<{ locale: string; key: string; kind: string }>; explained: Array<{ locale: string; key: string; kind: string; file?: string; exception?: string }>; unexplained: Array<{ locale: string; key: string; kind: string }>; stale: Array<{ locale: string; key: string; kind: string }>; info: { enNotInTable: number; dbOnly: string[]; untranslated: Record<string, number> } };
  const show = process.env.LABELCHECK_SHOW_TEXT === '1';
  console.log(`[LABELCHECK] commit=${commit} keys: defaults=${Object.keys(defaults).length} en=${Object.keys(tables.en).length} ko=${Object.keys(tables.ko).length} zh=${Object.keys(tables.zh).length} ru=${Object.keys(tables.ru).length}`);
  for (const l of LOCALES) {
    const mine = r.differences.filter((d) => d.locale === l);
    console.log(`[LABELCHECK] ${l}: differences=${mine.length} unexplained=${r.unexplained.filter((d) => d.locale === l).length}${l === 'en' ? '' : ` untranslated-same-as-english=${r.info.untranslated[l]}`}`);
    for (const d of mine) {
      const ex = r.explained.find((e) => e.locale === d.locale && e.key === d.key && e.kind === d.kind);
      console.log(`[LABELCHECK]   ${d.kind} ${d.key} ${ex ? (ex.file ? `explained by ${ex.file}` : `EXCEPTION: ${ex.exception}`) : 'UNEXPLAINED'}${show ? ` | table: ${JSON.stringify(tables[l][d.key] ?? null)} | shipped: ${JSON.stringify(defaults[d.key] ?? null)}` : ''}`);
    }
  }
  console.log(`[LABELCHECK] en defaults the table has no row for (served from the defaults): ${r.info.enNotInTable}; rows only the table has (no component asks for them): ${r.info.dbOnly.length}${r.info.dbOnly.length ? ` ${r.info.dbOnly.join(' ')}` : ''}`);
  if (r.stale.length) console.log(`[LABELCHECK] WARNING stale explanations (no longer a difference, remove them): ${r.stale.map((s) => `${s.locale}:${s.key}:${s.kind}`).join(' ')}`);
  expect(r.unexplained.map((d) => `${d.locale}:${d.key}:${d.kind}`), 'differences between the live label table and the shipped defaults that no held migration explains (add the file to qa/labelCheckExplained.json only when one does)').toEqual([]);
});
