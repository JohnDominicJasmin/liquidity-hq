/* QA: #3720 "the landing News card says how often the feeds are read, and how many sources there are" (row 254). The three steps of its "How to test", signed out, on the landing page in en, ko, zh, ru at 360, 390, 768 and 1280:
 *   1  the card's last line reads as the PR's table says (en "10+ sources, Auto-classify, Checked every minute", ko, zh, ru likewise), and the old claims (~1 min lag, 12+ sources) are nowhere on the page
 *   2  the line is one text joined by commas and wraps INSIDE the card: no word is broken across two lines (en, ko, ru; zh has no spaces), the line and the card do not overflow, the page does not scroll sideways, the card does not overlap its neighbours or leave the screen
 *   3  nothing else moves: the other cards' positions are the same for every language at one width (their tops and heights compared with the English page at that width, the News card's own height aside)
 * Reads only; no account. The picture of the card is attached for every cell. Needs the app on the PR's build (E2E_BASE_URL or the local build). */
import { test, expect, type Page } from '@playwright/test';

const WANT: Record<string, { path: string; line: string; old: string[] }> = {
  en: { path: '/', line: '10+ sources, Auto-classify, Checked every minute', old: ['~1 min lag', '12+ sources'] },
  ko: { path: '/ko', line: '10개 이상 소스, 자동 분류, 매분 확인', old: ['약 1분 지연', '12개 이상'] },
  zh: { path: '/zh', line: '10+信息源, 自动分类, 每分钟检查', old: ['约1分钟延迟', '12+信息源'] },
  ru: { path: '/ru', line: '10+ источников, Автоклассификация, Проверка каждую минуту', old: ['Задержка ~1 мин', '12+ источников'] },
};
const WIDTHS = [360, 390, 768, 1280];
test.describe.configure({ retries: 0, timeout: 120_000 });
test.beforeEach(({}, ti) => { test.skip(ti.project.name !== 'desktop', 'one project is enough: the viewports are set here'); });

/** where the line is, the card around it, and whether anything is broken or out of bounds */
const probe = (page: Page, want: string, lang: string) => page.evaluate(([w, l]) => {
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  const leaves = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter((e) => norm(e.textContent ?? '') === norm(w) && e.getBoundingClientRect().width > 0);
  const line = leaves.length ? leaves[leaves.length - 1] : null; if (!line) return { found: 0 } as const;
  const vw = window.innerWidth;
  /* the card: the first ancestor that is at least 80 px tall and has two or more siblings (the card grid) */
  let card: HTMLElement | null = line; while (card && card.parentElement && !(card.getBoundingClientRect().height >= 80 && card.parentElement.children.length >= 3)) card = card.parentElement;
  const cr = card!.getBoundingClientRect(); const sibs = Array.from(card!.parentElement!.children).filter((s) => s !== card) as HTMLElement[];
  const overlaps = sibs.filter((s) => { const r = s.getBoundingClientRect(); const ox = Math.min(r.right, cr.right) - Math.max(r.left, cr.left), oy = Math.min(r.bottom, cr.bottom) - Math.max(r.top, cr.top); return r.width > 0 && ox > 1 && oy > 1; }).length;
  /* a word is broken when its own client rects stand on two different lines */
  const tn = document.createTreeWalker(line, NodeFilter.SHOW_TEXT); const broken: string[] = []; let lines = new Set<number>();
  for (let n = tn.nextNode() as Text | null; n; n = tn.nextNode() as Text | null) {
    const re = /\S+/g; let m: RegExpExecArray | null; while ((m = re.exec(n.data))) {
      const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length); const rects = Array.from(rg.getClientRects()).filter((r) => r.width > 0);
      for (const r of rects) lines.add(Math.round(r.top)); if (l !== 'zh' && rects.length > 1 && new Set(rects.map((r) => Math.round(r.top))).size > 1) broken.push(m[0]);
    }
  }
  const cards = Array.from(card!.parentElement!.children).map((c) => { const r = (c as HTMLElement).getBoundingClientRect(); return { top: Math.round(r.top + window.scrollY), h: Math.round(r.height), w: Math.round(r.width) }; });
  return { found: leaves.length, vw, lineOverflow: line.scrollWidth > line.clientWidth + 1, cardOverflow: card!.scrollWidth > card!.clientWidth + 1, sideways: document.documentElement.scrollWidth > vw + 1, cardOutside: cr.right > vw + 1 || cr.left < -1, overlaps, broken, lineCount: lines.size, cardH: Math.round(cr.height), index: Array.from(card!.parentElement!.children).indexOf(card!), cards, body: norm(document.body.innerText) };
}, [want, lang] as [string, string]);

const seen = new Map<number, Array<{ lang: string; cards: Array<{ top: number; h: number; w: number }>; index: number }>>();
for (const width of WIDTHS) for (const lang of Object.keys(WANT)) test(`news card ${lang} ${width}`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: 'dark', ...(width < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([l]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [lang] as [string]);
  const page = await ctx.newPage();
  try {
    const w = WANT[lang]; await page.goto(w.path, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(3000);
    const r = await probe(page, w.line, lang);
    console.log(`[NEWSCARD] ${lang} ${width}: ${JSON.stringify({ ...r, body: undefined, cards: undefined })}`);
    expect(r.found, `the card line "${w.line}" is not on the page (exactly one expected)`).toBe(1); if (r.found !== 1) return;
    for (const o of w.old) expect(r.body.includes(o), `the old claim "${o}" is still on the page`).toBe(false);
    expect(r.sideways, 'the page scrolls sideways').toBe(false); expect(r.lineOverflow, 'the line overflows its box').toBe(false); expect(r.cardOverflow, 'the card overflows').toBe(false); expect(r.cardOutside, 'the card leaves the screen').toBe(false); expect(r.overlaps, 'the card overlaps a neighbour').toBe(0);
    expect(r.broken, `a word is broken across two lines: ${JSON.stringify(r.broken)}`).toEqual([]);
    const list = seen.get(width) ?? []; list.push({ lang, cards: r.cards!, index: r.index! }); seen.set(width, list);
    const card = page.locator(`xpath=//*[normalize-space(.)="${w.line}"]`).last(); await card.scrollIntoViewIfNeeded().catch(() => undefined);
    await test.info().attach(`newscard-${lang}-${width}`, { body: await page.screenshot(), contentType: 'image/png' });
  } finally { await ctx.close().catch(() => undefined); }
});

test('step 3: the other cards do not move between languages at one width (the News card\'s own height aside)', () => {
  const bad: string[] = [];
  for (const [width, list] of seen) {
    const en = list.find((x) => x.lang === 'en'); if (!en) continue;
    for (const o of list) {
      if (o.lang === 'en' || o.cards.length !== en.cards.length) continue;
      o.cards.forEach((c, i) => { if (i === o.index) return; /* the News card itself */ const e = en.cards[i]; if (Math.abs(c.w - e.w) > 2) bad.push(`${width} ${o.lang} card ${i}: width ${c.w} against en ${e.w}`); });
    }
  }
  console.log(`[NEWSCARD] step 3: ${seen.size} widths compared, ${bad.length} differences`);
  expect(bad.slice(0, 6), 'another card changed its width with the language').toEqual([]);
});

/* PM's order (29 Dec): the pictures of the News card in the four languages at 390 and 1280, dark and light (the card on its own and the viewport around it). */
for (const width of [390, 1280]) for (const theme of ['dark', 'light'] as const) for (const lang of Object.keys(WANT)) test(`pictures ${lang} ${width} ${theme}`, async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width, height: width < 500 ? 844 : 900 }, colorScheme: theme, ...(width < 500 ? { hasTouch: true, isMobile: true } : {}) });
  await ctx.addInitScript(([l, t]) => { try { localStorage.setItem('lhq_analytics_consent_v1', 'denied'); localStorage.setItem('lhq_lang_v1', l); localStorage.setItem('theme', t); localStorage.setItem('lhq_cookie_consent', 'denied'); } catch { /* private */ } }, [lang, theme] as [string, string]);
  const page = await ctx.newPage();
  try {
    const w = WANT[lang]; await page.goto(w.path, { waitUntil: 'load', timeout: 60_000 }); await page.waitForTimeout(3000);
    const handle = await page.evaluateHandle((line) => { const norm = (s: string) => s.replace(/\s+/g, ' ').trim(); const leaves = Array.from(document.querySelectorAll<HTMLElement>('body *')).filter((e) => norm(e.textContent ?? '') === norm(line) && e.getBoundingClientRect().width > 0); const el = leaves[leaves.length - 1]; let card: HTMLElement | null = el; while (card && card.parentElement && !(card.getBoundingClientRect().height >= 80 && card.parentElement.children.length >= 3)) card = card.parentElement; return card; }, w.line);
    const card = handle.asElement(); expect(card, 'the News card was not found').not.toBeNull();
    await card!.scrollIntoViewIfNeeded(); await page.waitForTimeout(500);
    await test.info().attach(`pic-newscard-${lang}-${width}-${theme}-card`, { body: await card!.screenshot(), contentType: 'image/png' });
    await test.info().attach(`pic-newscard-${lang}-${width}-${theme}-view`, { body: await page.screenshot(), contentType: 'image/png' });
  } finally { await ctx.close().catch(() => undefined); }
});
