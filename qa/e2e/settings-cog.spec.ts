/* #3416: the Settings cog in the top bar. Signed in: a link named "Settings" to /settings in the desktop bar and in the phone header, visible, one row, nothing overlapping or clipped,
 * keyboard focus drawn; signed out: no cog in either bar. Static half: __tests__/settingsCog3416.test.mts. */
import { test, expect } from '@playwright/test';
import { signedInContext } from './_auth';

const WIDTHS = [390, 768, 800, 850, 900, 1280];

test.describe('settings cog in the top bar (#3416)', () => {
  test.describe.configure({ timeout: 240_000 });

  for (const w of WIDTHS) {
    test(`signed in at ${w}: a visible link named Settings to /settings, no overlap, no sideways scroll, keyboard focus drawn`, async ({ browser }) => {
      const ctx = await signedInContext(browser, 'b', { viewport: { width: w, height: 844 } });
      const page = await ctx.newPage();
      try {
        await page.goto('/news', { waitUntil: 'load', timeout: 90_000 });
        const cog = page.getByRole('link', { name: 'Settings', exact: true }).and(page.locator('[data-testid="tnav-settings-cog"]'));
        await expect(cog.first()).toBeVisible({ timeout: 60_000 });
        expect(await cog.count(), 'the cog the visitor can see is one element (the other bar is hidden, not mounted visible)').toBeGreaterThanOrEqual(1);
        const visible = page.locator('[data-testid="tnav-settings-cog"]:visible');
        expect(await visible.count(), 'exactly one visible cog').toBe(1);
        await expect(visible).toHaveAttribute('href', '/settings');
        const box = (await visible.boundingBox())!;
        expect(box.width, 'a target at least 28 px wide').toBeGreaterThanOrEqual(28);
        expect(box.height).toBeGreaterThanOrEqual(28);
        if (w <= 767) expect(box.width, 'a 44 px target on the phone').toBeGreaterThanOrEqual(44);
        const sideways = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(sideways, 'no sideways scroll').toBeLessThanOrEqual(0);
        expect(box.x + box.width, 'inside the screen').toBeLessThanOrEqual(w + 1);
        /* nothing else in the bar overlaps it */
        const clash = await page.evaluate(() => {
          const c = document.querySelector('[data-testid="tnav-settings-cog"]:not([hidden])') as HTMLElement | null;
          const all = [...document.querySelectorAll('[data-testid="tnav-settings-cog"]')] as HTMLElement[];
          const me = all.find((e) => e.getBoundingClientRect().width > 0) ?? c; if (!me) return ['no cog'];
          const bar = me.closest('.tnav, .tnav-mhead'); const a = me.getBoundingClientRect(); const out: string[] = [];
          bar?.querySelectorAll('a, button').forEach((e) => { if (e === me) return; const b = (e as HTMLElement).getBoundingClientRect(); if (b.width === 0) return; const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top); if (ox > 2 && oy > 2) out.push((e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 20)); });
          return out;
        });
        expect(clash, 'overlaps another control').toEqual([]);
        /* keyboard focus: a Tab press first so the page is in keyboard mode, then the cog takes focus and shows the ring */
        await page.keyboard.press('Tab');
        await visible.focus();
        const ring = await visible.evaluate((e) => { const s = getComputedStyle(e); return { style: s.outlineStyle, width: s.outlineWidth, focusVisible: e.matches(':focus-visible') }; });
        expect(ring.focusVisible, 'keyboard focus counts as focus-visible').toBe(true);
        expect(ring.style, 'a focus ring is drawn').not.toBe('none');
        expect(parseFloat(ring.width)).toBeGreaterThanOrEqual(2);
        await visible.click();
        await page.waitForURL(/\/settings/, { timeout: 30_000 });
      } finally { await ctx.close(); }
    });
  }

  for (const w of [390, 1280]) {
    test(`signed out at ${w}: no cog in either bar`, async ({ browser }) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: 844 } });
      const page = await ctx.newPage();
      try {
        await page.goto('/news', { waitUntil: 'load', timeout: 90_000 });
        await expect(page.locator('.tnav, .tnav-mhead').first()).toBeAttached({ timeout: 60_000 });
        await page.waitForTimeout(3000);
        expect(await page.locator('[data-testid="tnav-settings-cog"]').count(), 'no Settings cog for a signed-out visitor').toBe(0);
      } finally { await ctx.close(); }
    });
  }
});
