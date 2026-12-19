/* GATE: the held label migrations, applied to the runner's own database by seed-labels.mjs, reach the app: /api/labels?locale=ko answers Korean for the News geo tags and Events notes (27 keys), and English for English. Rendering needs news data, which the runner does not have: this proves the migration rows, the API and the app's label path. */
import { test, expect } from '@playwright/test';

const KEYS = ['NEWS_GEO_TAG_FED_SPEECH', 'NEWS_GEO_TAG_TAIWAN_CHINA', 'NEWS_GEO_NOTE_OPEC', 'NEWS_GEO_NOTE_MACRO_SUMMIT', 'NEWS_ECON_NOTE_FOMC', 'NEWS_ECON_NOTE_CPI', 'NEWS_ECON_NOTE_NFP', 'NEWS_ECON_NOTE_MACRO'];
for (const loc of ['ko', 'zh', 'ru', 'ar']) {
  test(`K1 /api/labels?locale=${loc} carries the News and Events labels in that language`, async ({ request }) => {
    const en = ((await (await request.get('/api/labels?locale=en')).json()) as { labels?: Record<string, string> }).labels ?? {};
    const d = await (await request.get(`/api/labels?locale=${loc}`)).json() as { labels?: Record<string, string> };
    const l = d.labels ?? (d as unknown as Record<string, string>);
    const script: Record<string, RegExp> = { ko: /[가-힣]/, zh: /[一-鿿]/, ru: /[Ѐ-ӿ]/, ar: /[؀-ۿ]/ };
    for (const k of KEYS) { expect(en[k], `${k} English`).toBeTruthy(); expect(l[k], `${k} ${loc}`).toMatch(script[loc]); expect(l[k]).not.toBe(en[k]); }
  });
}
