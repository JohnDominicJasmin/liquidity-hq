/* THE ACCESSIBILITY AUDIT (PM, 2026-12-22): axe-core, keyboard, contrast and touch targets on /, /arena, /dashboard, /alerts, /settings, /upgrade, /login, /news, /liq at 390 and 1280, dark and light.
 * Personas: out = signed out (the LIVE site, via base_url mode), a = Pro fixture, b = Free fixture (the runner build, local database; AI stubbed; synthetic live feed).
 * Per cell one line:   [A11Y2] <who> <path> <width> <theme>: {json}
 *   axe       serious and critical violations of axe-core's default rules (which include color-contrast: 4.5:1 text, 3:1 large text): rule, impact, node count, up to 3 nodes (selector + text)
 *   icons     icon-only controls whose icon colour is under 3:1 against the background behind it (non-text contrast)
 *   touch     (390 only) visible controls under 44 x 44 CSS px: the count and the 14 smallest distinct ones (inline links inside a sentence are exempt and counted apart)
 *   kb        KEYBOARD ONLY, Tab from the top (up to 140 stops): the first stop, stops with no visible focus indicator (outline or box-shadow), a trap (same 4 elements for 12 stops), coverage (visible controls reached / found) and up to 10 never reached
 *   esc       every aria-expanded / aria-haspopup trigger that is safe to open (menus, language, account, filters; never delete, pay, sign out, upgrade): opens, then Escape must close it and put focus back on the trigger
 * Env: AUDIT_WHO (out | a | b; empty = out when E2E_BASE_URL is set, else a and b), AUDIT_W, AUDIT_THEME. Read-only: nothing is saved; the only clicks are menu triggers that open and close. */
import { test, type Page, type Browser } from '@playwright/test';
import { join } from 'node:path';
/* _auth is imported only for the signed-in personas: importing it with E2E_BASE_URL set and no fixtures THROWS (by design), which would kill the signed-out run on the live site. */

const DEPLOYED = !!process.env.E2E_BASE_URL;
test.skip(!DEPLOYED && !process.env.QA_SWEEP, 'dispatch-only: set E2E_BASE_URL (a deployed site) or a matrix_* input on local-db-e2e.yml');
const AXE = join(process.cwd(), 'node_modules', 'axe-core', 'axe.min.js');
const PAGES = ['/', '/arena', '/dashboard', '/alerts', '/settings', '/upgrade', '/login', '/news', '/liq'];
const WHOS = (process.env.AUDIT_WHO ? [process.env.AUDIT_WHO] : (DEPLOYED ? ['out'] : ['a', 'b'])) as Array<'out' | 'a' | 'b'>;
const WIDTHS = process.env.AUDIT_W ? [Number(process.env.AUDIT_W)] : [390, 1280];
const THEMES = (process.env.AUDIT_THEME ? [process.env.AUDIT_THEME] : ['dark', 'light']) as Array<'dark' | 'light'>;

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([type=hidden]):not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"]),[role="button"],[role="tab"],[role="switch"],[role="menuitem"],[role="checkbox"],[role="link"]';

async function ctxFor(browser: Browser, who: 'out' | 'a' | 'b', width: number, theme: 'dark' | 'light') {
  const viewport = { width, height: width < 500 ? 844 : 900 };
  const ctx = who === 'out' ? await browser.newContext({ viewport, colorScheme: theme }) : await (await import('./_auth')).signedInContext(browser, who, { viewport, theme });
  await ctx.addInitScript((t) => { try { localStorage.setItem('theme', t); localStorage.setItem('lhq_lang_v1', 'en'); localStorage.setItem('lhq_analytics_consent_v1', 'denied'); } catch { /* private */ } }, theme);
  return ctx;
}

async function touchAndIcons(page: Page, width: number) {
  return page.evaluate(({ sel, w }) => {
    const parse = (c: string): [number, number, number, number] | null => { const m = c.match(/rgba?\(([^)]+)\)/); if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; } const s = c.match(/color\(srgb ([^)]+)\)/); if (s) { const p = s[1].split(/[ /]+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1]; } return null; };
    const lum = (r: number, g: number, b: number) => { const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const bgOf = (el: Element): [number, number, number] => { let e: Element | null = el; const stack: Array<[number, number, number, number]> = []; while (e) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c[3] > 0) { stack.push(c); if (c[3] >= 0.99) break; } e = e.parentElement; } let base: [number, number, number] = [255, 255, 255]; if (!stack.length || stack[stack.length - 1][3] < 0.99) { const dark = document.documentElement.getAttribute('data-theme') === 'dark'; base = dark ? [10, 10, 12] : [255, 255, 255]; } for (let i = stack.length - 1; i >= 0; i--) { const [r, g, b, a] = stack[i]; base = [r * a + base[0] * (1 - a), g * a + base[1] * (1 - a), b * a + base[2] * (1 - a)]; } return base; };
    const visible = (e: Element) => { const r = e.getBoundingClientRect(); if (r.width === 0 || r.height === 0) return false; const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false; if (e.closest('[aria-hidden="true"],[inert]')) return false; return true; };
    const label = (e: Element) => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).slice(0, 36)} "${((e as HTMLElement).innerText || e.getAttribute('aria-label') || e.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 30)}"`;
    const out: Record<string, unknown> = {};
    if (w < 600) {
      const small = new Map<string, { n: number; w: number; h: number }>(); let inline = 0, total = 0;
      for (const e of Array.from(document.querySelectorAll(sel))) { if (!visible(e)) continue; const r = e.getBoundingClientRect(); if (r.right < 0 || r.left > innerWidth) continue; if (r.width >= 44 && r.height >= 44) continue; if (e.tagName === 'A' && getComputedStyle(e).display === 'inline' && (e.parentElement?.textContent ?? '').trim().length > (e.textContent ?? '').trim().length + 20) { inline++; continue; } total++; const k = label(e); const cur = small.get(k); if (cur) cur.n++; else small.set(k, { n: 1, w: Math.round(r.width), h: Math.round(r.height) }); }
      out.touch = { smallCount: total, inlineExempt: inline, smallest: Array.from(small).sort((a, b) => a[1].w * a[1].h - b[1].w * b[1].h).slice(0, 14).map(([k, v]) => `${k} ${v.w}x${v.h}${v.n > 1 ? ' x' + v.n : ''}`) };
    }
    const icons: string[] = [];
    for (const e of Array.from(document.querySelectorAll('button,a,[role="button"]'))) { if (icons.length >= 10) break; if (!visible(e)) continue; if (((e as HTMLElement).innerText ?? '').trim().length > 0) continue; const svg = e.querySelector('svg'); if (!svg || !visible(svg)) continue; const sc = getComputedStyle(svg); const col = parse(sc.stroke !== 'none' && sc.stroke !== '' && parse(sc.stroke) ? sc.stroke : (parse(sc.fill) ? sc.fill : sc.color)); if (!col || col[3] === 0) continue; const bg = bgOf(e); const a = col[3] * Number(sc.opacity || 1); const fg: [number, number, number] = [col[0] * a + bg[0] * (1 - a), col[1] * a + bg[1] * (1 - a), col[2] * a + bg[2] * (1 - a)]; const l1 = lum(...fg), l2 = lum(...bg); const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); if (ratio < 3) icons.push(`${label(e)} ${ratio.toFixed(2)}:1`); }
    out.icons = icons;
    return out;
  }, { sel: FOCUSABLE, w: width });
}

async function keyboard(page: Page) {
  const found = await page.evaluate((sel) => { const vis = (e: Element) => { const r = e.getBoundingClientRect(); if (r.width === 0 || r.height === 0) return false; const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && !e.closest('[aria-hidden="true"],[inert]'); }; let n = 0; for (const e of Array.from(document.querySelectorAll(sel))) { if (!vis(e)) continue; if ((e as HTMLElement).tabIndex < 0) continue; (e as HTMLElement).dataset.a11yId = String(++n); } return n; }, FOCUSABLE);
  const stops: Array<{ id: string; label: string; ring: boolean; shown: boolean }> = []; const reached = new Set<string>();
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur?.(); scrollTo(0, 0); });
  const max = Math.min(140, Math.round(found * 1.15) + 12);
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const s = await page.evaluate(() => { const e = document.activeElement as HTMLElement | null; if (!e || e === document.body) return null; const cs = getComputedStyle(e); const r = e.getBoundingClientRect(); const ring = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow !== 'none' && cs.boxShadow !== '') || e.matches(':focus-visible') && (cs.borderStyle !== 'none' && false); return { id: e.dataset.a11yId ?? `x${e.tagName}${e.className}`.slice(0, 40), label: `${e.tagName.toLowerCase()}.${String(e.className).slice(0, 30)} "${(e.innerText || e.getAttribute('aria-label') || e.getAttribute('title') || '').replace(/\s+/g, ' ').trim().slice(0, 28)}"`, ring, shown: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth }; });
    if (!s) continue; stops.push(s); reached.add(s.id); if (stops.length >= 20 && new Set(stops.slice(-12).map((x) => x.id)).size <= 4) break;
  }
  const noFocus = Array.from(new Set(stops.filter((s) => !s.ring).map((s) => s.label))).slice(0, 12);
  const offscreen = Array.from(new Set(stops.filter((s) => !s.shown).map((s) => s.label))).slice(0, 6);
  const trap = stops.length >= 20 && new Set(stops.slice(-12).map((x) => x.id)).size <= 4;
  const unreached = await page.evaluate((r) => Array.from(document.querySelectorAll('[data-a11y-id]')).filter((e) => !(r as string[]).includes((e as HTMLElement).dataset.a11yId!)).slice(0, 10).map((e) => `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).slice(0, 28)} "${((e as HTMLElement).innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim().slice(0, 28)}"`), Array.from(reached));
  return { found, stops: stops.length, first: stops[0]?.label ?? null, noFocusRing: noFocus, offscreenFocus: offscreen, trap, coverage: found ? Math.round((reached.size / found) * 100) : 100, unreached };
}

async function escapeChecks(page: Page) {
  const triggers = await page.evaluate(() => { const bad = /delete|remove|cancel|sign out|log out|logout|buy|pay|upgrade|subscribe|reset|clear|disconnect/i; const out: Array<{ i: number; label: string }> = []; const els = Array.from(document.querySelectorAll('[aria-expanded],[aria-haspopup]')).filter((e) => { const r = e.getBoundingClientRect(); if (r.width === 0 || r.height === 0 || getComputedStyle(e).visibility === 'hidden' || e.closest('[aria-hidden="true"]')) return false; const t = `${(e as HTMLElement).innerText ?? ''} ${e.getAttribute('aria-label') ?? ''}`; return !bad.test(t) && e.getAttribute('aria-expanded') !== 'true'; }); els.slice(0, 6).forEach((e, i) => { (e as HTMLElement).dataset.a11yEsc = String(i); out.push({ i, label: `${e.tagName.toLowerCase()}.${String((e as HTMLElement).className).slice(0, 26)} "${(((e as HTMLElement).innerText || e.getAttribute('aria-label') || '')).replace(/\s+/g, ' ').trim().slice(0, 24)}"` }); }); return out; });
  const res: string[] = [];
  for (const t of triggers) {
    const loc = page.locator(`[data-a11y-esc="${t.i}"]`).first();
    try {
      await loc.focus({ timeout: 3000 }); await page.keyboard.press('Enter'); await page.waitForTimeout(500);
      const open = await loc.evaluate((e) => e.getAttribute('aria-expanded') === 'true' || !!document.querySelector('[role="dialog"]:not([aria-hidden="true"]),[role="menu"],[role="listbox"]'));
      if (!open) { res.push(`${t.label}: Enter did not open anything`); continue; }
      await page.keyboard.press('Escape'); await page.waitForTimeout(500);
      const after = await page.evaluate((i) => { const e = document.querySelector(`[data-a11y-esc="${i}"]`) as HTMLElement | null; return { expanded: e?.getAttribute('aria-expanded'), dialog: !!document.querySelector('[role="dialog"]:not([aria-hidden="true"]),[role="menu"],[role="listbox"]'), focusOnTrigger: document.activeElement === e }; }, t.i);
      res.push(`${t.label}: ${after.expanded === 'true' || after.dialog ? 'STILL OPEN after Escape' : 'closed'}${after.focusOnTrigger ? '' : ' (focus not returned to the trigger)'}`);
      if (after.expanded === 'true' || after.dialog) await page.reload({ waitUntil: 'domcontentloaded' }).catch(() => {});
    } catch (e) { res.push(`${t.label}: ${String(e).slice(0, 60)}`); }
  }
  return res;
}

test.describe.configure({ mode: 'parallel' });
for (const who of WHOS) for (const theme of THEMES) for (const width of WIDTHS) for (const path of PAGES) {
  test(`AY ${who} ${path} ${width} ${theme}`, async ({ browser }) => {
    test.setTimeout(240_000); test.skip(who !== 'out' && DEPLOYED, 'signed-in personas run on the runner build only');
    const ctx = await ctxFor(browser, who, width, theme); const page = await ctx.newPage();
    if (who !== 'out') { await (await import('./_no-paid-ai')).installPaidAiFence(page); await (await import('./_fixtures')).installSyntheticSocket(page); }
    try {
      if (who === 'out') await page.goto(path, { waitUntil: 'domcontentloaded', timeout: 90_000 }); else await (await import('./_auth')).gotoSignedIn(page, path);
      await page.waitForTimeout(9000);
      await page.addScriptTag({ path: AXE });
      const axe = await page.evaluate(async () => { const ax = (window as unknown as { axe: { run: (c: unknown, o: unknown) => Promise<{ violations: Array<{ id: string; impact: string; help: string; nodes: Array<{ target: unknown[]; html: string }> }> }> } }).axe; const r = await ax.run(document, { resultTypes: ['violations'] }); return r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => ({ id: v.id, impact: v.impact, n: v.nodes.length, help: v.help.slice(0, 70), nodes: v.nodes.slice(0, 3).map((n) => `${String(n.target.join(' ')).slice(0, 80)} | ${n.html.replace(/\s+/g, ' ').slice(0, 90)}`) })); });
      const ti = await touchAndIcons(page, width);
      const kb = await keyboard(page);
      const esc = await escapeChecks(page);
      console.log(`[A11Y2] ${who} ${path} ${width} ${theme}: ${JSON.stringify({ final: new URL(page.url()).pathname, axe, ...ti, kb, esc })}`);
    } finally { await ctx.close().catch(() => {}); }
  });
}
