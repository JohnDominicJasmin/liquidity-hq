import { expect, type Locator } from '@playwright/test';

/** ONE ROW means the shown children share a band: the lowest top is above the highest bottom (a second row starts at or below the first row's bottom). Measured by the children, not by a pixel limit: since #3570 (pictures 11 and 12) More, Layers and Fullscreen are 44 px tap boxes, so one row is 57 px (44 + 6 + 6 padding + 1 border; it was 49 before), and the old limit of 56 was an anchor that went stale (26 Dec, PM). The height is only a sanity limit: two rows are about 100 px. */
export async function expectOneRow(bar: Locator, what: string) {
  const m = await bar.evaluate((e) => { const kids = ([...e.children] as HTMLElement[]).map((k) => { const r = k.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, w: r.width, h: r.height, shown: getComputedStyle(k).display !== 'none' }; }).filter((k) => k.shown && k.w > 0 && k.h > 0); return { n: kids.length, maxTop: Math.max(...kids.map((k) => k.top)), minBottom: Math.min(...kids.map((k) => k.bottom)), height: Math.round(e.getBoundingClientRect().height) }; });
  expect(m.n, `${what}: no visible child in the toolbar`).toBeGreaterThan(0);
  expect(m.maxTop, `${what}: the children are not in one band (the lowest top ${Math.round(m.maxTop)} is not above the highest bottom ${Math.round(m.minBottom)})`).toBeLessThan(m.minBottom);
  expect(m.height, `${what}: the toolbar is ${m.height} px high`).toBeLessThanOrEqual(70);
}
