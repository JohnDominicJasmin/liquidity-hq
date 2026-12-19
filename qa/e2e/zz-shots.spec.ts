/* THROWAWAY (QA): before/after pictures for an owner-approval PR, on a runner build with the runner's own database, signed in as the Pro fixture. Nothing hosted.
 * QA_SHOT_SET=3416 (settings cog in the top bar: 390, 768, 800, 850, 900, 1280) or 3417 (Dashboard edge to edge: 1280, 1600, 1920), light and dark. QA_SHOT_LABEL names the build (before / after).
 * Each picture is the top bar clipped (3416) or the whole first screen plus the full page (3417); the measurements are printed as [SHOT] lines: sideways overflow, header height, whether the cog exists, and
 * any two header controls that overlap. The fixture address is blurred by the signed-in helper. */
import { test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { signedInContext } from './_auth';
import { settleForShot } from './_settle';

const SET = process.env.QA_SHOT_SET ?? '3416';
const LABEL = process.env.QA_SHOT_LABEL ?? 'build';
const WIDTHS = (process.env.QA_SHOT_WIDTHS ? process.env.QA_SHOT_WIDTHS.split(',').map(Number) : SET === '3417' ? [1280, 1600, 1920] : [390, 768, 800, 850, 900, 1280]);
const THEMES = (process.env.QA_SHOT_THEMES ? process.env.QA_SHOT_THEMES.split(',') : ['dark', 'light']) as Array<'dark' | 'light'>;
const OUT = 'qa/.shots';
const say = (s: string) => console.log(`[SHOT] ${s}`);

test.describe.configure({ timeout: 600_000 });

for (const theme of THEMES) {
  for (const w of WIDTHS) {
    test(`${SET} ${LABEL} ${w} ${theme}`, async ({ browser }) => {
      mkdirSync(OUT, { recursive: true });
      const h = w >= 1600 ? 1000 : w >= 1280 ? 900 : 844;
      const ctx = await signedInContext(browser, 'a', { viewport: { width: w, height: h }, theme });
      const page = await ctx.newPage();
      try {
        await page.goto('/dashboard', { waitUntil: 'load', timeout: 90_000 });
        await page.waitForSelector('[data-design="terminal"] .tnav, .tnav-mhead, header', { timeout: 60_000 }).catch(() => {});
        await settleForShot(page, `${SET}-${LABEL}-${w}-${theme}`).catch(() => {});
        await page.waitForTimeout(2500);
        const m = await page.evaluate(() => {
          const doc = document.documentElement;
          const hdr = (document.querySelector('.tnav-mhead') && getComputedStyle(document.querySelector('.tnav-mhead') as Element).display !== 'none' ? document.querySelector('.tnav-mhead') : document.querySelector('.tnav')) as HTMLElement | null;
          const cog = ([...document.querySelectorAll('.tnav-cog')] as HTMLElement[]).find((e) => e.getBoundingClientRect().width > 0) ?? (document.querySelector('.tnav-cog') as HTMLElement | null);
          const visCog = cog && cog.getBoundingClientRect().width > 0 ? cog.getBoundingClientRect() : null;
          const kids = hdr ? [...hdr.querySelectorAll('a, button')].filter((e) => (e as HTMLElement).getBoundingClientRect().width > 0) as HTMLElement[] : [];
          const rects = kids.map((e) => ({ t: (e.getAttribute('aria-label') || e.textContent || e.className || '').toString().trim().slice(0, 18), r: e.getBoundingClientRect() }));
          const overlaps: string[] = [];
          for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
            const a = rects[i].r, b = rects[j].r;
            const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (ox > 2 && oy > 2) overlaps.push(`${rects[i].t}|${rects[j].t}`);
          }
          const main = document.querySelector('main, .app-content') as HTMLElement | null;
          const clipped = rects.filter((x) => x.r.right > window.innerWidth + 1 || x.r.left < -1).map((x) => x.t);
          return {
            sideways: doc.scrollWidth - window.innerWidth,
            headerH: hdr ? Math.round(hdr.getBoundingClientRect().height) : -1,
            headerRows: hdr ? new Set(rects.map((x) => Math.round(x.r.top / 8))).size : -1,
            headerKind: hdr ? hdr.className.toString().slice(0, 30) : 'none',
            cog: visCog ? `${Math.round(visCog.width)}x${Math.round(visCog.height)} at x=${Math.round(visCog.left)}..${Math.round(visCog.right)} y=${Math.round(visCog.top)}` : cog ? 'present, 0 size' : 'absent',
            overlaps, clipped,
            mainW: main ? Math.round(main.getBoundingClientRect().width) : -1, mainLeft: main ? Math.round(main.getBoundingClientRect().left) : -1,
            navItems: rects.length,
          };
        });
        say(`${SET} ${LABEL} w=${w} ${theme}: sideways=${m.sideways}px header=${m.headerKind} h=${m.headerH}px rows=${m.headerRows} items=${m.navItems} cog=${m.cog} overlaps=${m.overlaps.join(',') || 'none'} clipped=${m.clipped.join(',') || 'none'} main=${m.mainW}px left=${m.mainLeft}`);
        if (SET === '3417') {
          const dump = await page.evaluate(() => {
            const info = (e: Element, name: string) => { const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); return { el: name, display: cs.display, gridTemplateColumns: cs.gridTemplateColumns, gridColumn: cs.gridColumn, gridRow: cs.gridRow, width: Math.round(r.width), left: Math.round(r.left), maxWidth: cs.maxWidth, minWidth: cs.minWidth, flexDirection: cs.flexDirection, gap: cs.gap }; };
            const out: unknown[] = [];
            for (const sel of ['.dashboard-grid', '.dash-main', '.dash-right']) { const e = document.querySelector(sel); out.push(e ? info(e, sel) : { el: sel, missing: true }); }
            const main = document.querySelector('.dash-main');
            if (main) [...main.children].forEach((c, i) => out.push(info(c, '.dash-main > #' + (i + 1) + ' ' + (c.id ? '#' + c.id : '') + '.' + (c.getAttribute('class') ?? '').trim().split(/\s+/).join('.'))));
            return out;
          });
          console.log('[SHOTJSON] ' + JSON.stringify({ set: SET, label: LABEL, width: w, theme, dump }));
        }
        if (SET === '3416') {
          await page.screenshot({ path: `${OUT}/${SET}-${LABEL}-${w}-${theme}.png`, clip: { x: 0, y: 0, width: w, height: 120 } });
        } else {
          await page.screenshot({ path: `${OUT}/${SET}-${LABEL}-${w}-${theme}.png` });
          await page.screenshot({ path: `${OUT}/${SET}-${LABEL}-${w}-${theme}-full.png`, fullPage: true });
        }
      } finally { await ctx.close(); }
    });
  }
}
