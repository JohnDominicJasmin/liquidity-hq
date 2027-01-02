/* THE ARENA HEADER'S FIT AS ONE SELF-CONTAINED FUNCTION (PM, 2026-12-24: "the right shape has to be there at the first paint").
 *
 * The same function runs in two places: in the page's own script right after the Arena's HTML is swapped in (headFitBootScript below, before the browser paints it, so the header is drawn in its final shape), and
 * in components/ArenaHeadFit.tsx after hydration and whenever the header, the words or a font change. It reads only the DOM (the ghost row's cells, the header's own boxes) and the constants it is handed, and uses no
 * syntax that needs a helper from the bundler, because the script version is made from its source text (Function.prototype.toString). Keep it that way: no imports, no optional chaining, no `??`, no closures over module values.
 *
 * What it decides is described in components/ArenaHeadFit.tsx. The numbers: MIN_GAP, ONE_LINE_GAP, OWN_LINE_GAP are the gaps between the verdict cells; COIN_BLOCK_MAX is the coin block for the longest coin name (RENDER) with the
 * price block at its 140 px minimum; ICON_LINK is the "?" button's 24 px minimum target plus its padding; PHONE_GAP is the gap between the phone's verdict cells; TITLE_FALLBACK: the title block is 117 px in the fallback font and 129 px with the web font (English), so while the fallback is on screen its width is multiplied by this (TITLE_PENDING is the width under which the fallback is taken to be on screen), and a fit made before the font arrives decides what the fit after it will; the finished layout is unchanged. FALLBACK_SUM: the ghost row is 6.5% narrower in the fallback font (532 px against 569 px in English), so until the web font has loaded its width is multiplied by this. */
export const HEAD_FIT = { MIN_GAP: 12, ONE_LINE_GAP: 28, OWN_LINE_GAP: 26, COIN_BLOCK_MAX: 379, ICON_LINK: 28, PHONE_GAP: 6, TITLE_FALLBACK: 1.1, TITLE_PENDING: 124, FALLBACK_SUM: 1.07 };
export type HeadFitConsts = typeof HEAD_FIT;

/* RETURNS WHETHER IT MEASURED (PM, 2 Jan 2027): false when the header, the row or the ghost had no size yet, so nothing was decided. components/ArenaHeadFit.tsx takes over from the
 * first-paint script only after a fit that measured; taking over on a fit that measured nothing stopped that script and left the unfitted layout until the next resize. */
export function fitHeadPure(ghost: HTMLElement, ghostP: HTMLElement | null, C: HeadFitConsts, scale?: number, pscale?: number): boolean {
  const head = ghost.closest('.arena-head') as HTMLElement | null;
  if (!head) return false;
  const cs = getComputedStyle(head);
  const row = head.querySelector('.arena-verdicts') as HTMLElement | null;
  if (cs.display === 'contents') {
    head.removeAttribute('data-hfit'); head.style.removeProperty('--vgap');
    /* the phone row: the five cells go on two rows when their longest single words do not fit side by side */
    if (row && ghostP) {
      const rowW = row.clientWidth;
      const pcells = Array.from(ghostP.children);
      const psum = pcells.reduce((a, c) => a + c.getBoundingClientRect().width, 0) * (pscale || 1);
      if (rowW > 0 && psum > 0) {
        const need = psum + C.PHONE_GAP * Math.max(0, pcells.length - 1) + 2;
        /* WHILE A STRATEGY IS PICKED, THE WORDS THE CELLS SAY NOW (#1263, PM 2026-12-29). The Strategy cell can then say "Wait, last Buy <time>" or "Wait, last Sell <time>", and the row grew the moment it did (English at
         * 320 px: 54 to 86 px). components/ArenaVerdictRow.tsx draws a hidden copy of the row for that (.arena-vghost-l, only while a strategy is picked): the other four cells with the words they say now, Strategy with its own
         * word and both wait phrases stacked. It is laid out for a moment like the row in its mode, and the row keeps the larger of that height and the one it would keep anyway. For the same coin, time frame, strategy, language,
         * width and mode that height only goes up (data-fit-k, data-fit-h): a cell that gets a longer word may raise it once, it never goes back and forth. No copy (no strategy picked, or a first-paint prediction): exactly as before. */
        const live = row.parentElement ? (row.parentElement.querySelector('.arena-vghost-l') as HTMLElement | null) : null;
        const prediction = !!(pscale && pscale !== 1);
        const liveH = (lay: string, cols: string) => {
          if (!live || prediction) return 0;
          live.style.width = (rowW - 1) + 'px'; live.setAttribute('data-lay', lay); if (cols) live.style.gridTemplateColumns = cols;
          const lh = live.getBoundingClientRect().height;
          live.removeAttribute('data-lay'); live.style.removeProperty('width'); live.style.removeProperty('grid-template-columns');
          return lh;
        };
        const hold = (mode: string, base: number, lh: number) => {
          const rcs = getComputedStyle(row);
          const m = Math.max(base, lh);
          let h = m > 0 ? Math.ceil(m + parseFloat(rcs.paddingTop) + parseFloat(rcs.paddingBottom)) : 0;
          if (live && lh > 0) {
            const k = (live.getAttribute('data-k') || '') + '|' + rowW + '|' + mode;
            if (row.getAttribute('data-fit-k') === k) h = Math.max(h, Number(row.getAttribute('data-fit-h')) || 0); else row.setAttribute('data-fit-k', k);
            row.setAttribute('data-fit-h', String(h));
          } else { row.removeAttribute('data-fit-k'); row.removeAttribute('data-fit-h'); }
          if (h > 0) { const v = h + 'px'; if (row.style.getPropertyValue('--vrow-h') !== v) row.style.setProperty('--vrow-h', v); } else row.style.removeProperty('--vrow-h');
        };
        if (need <= rowW) { row.removeAttribute('data-vfit'); row.style.removeProperty('--vcols'); hold('line', 0, liveH('line', '')); return true; }
        if (row.getAttribute('data-vfit') !== 'wrap') row.setAttribute('data-vfit', 'wrap');
        /* THE TWO ROWS' HEIGHT AND COLUMNS, MEASURED (PM, 2026-12-25: "reserve exactly what the row needs"; it was a fixed 120 px, 70 px more than Russian used at 360). The ghost is laid out for a moment exactly like the row
         * in this mode (the same width, two rows of three columns, every phrase of a cell stacked in one place) and put back before anything paints. Its height is what the row needs when every cell says its longest phrase, and
         * its columns become the row's columns, so the cells stay where they are whatever they say and no phrase makes the row taller than what is kept. */
        ghostP.style.width = rowW + 'px'; ghostP.setAttribute('data-lay', 'wrap');
        let gh = ghostP.getBoundingClientRect().height;
        const gcs = getComputedStyle(ghostP);
        const cols = gcs.gridTemplateColumns;
        /* A PREDICTION (the first paint of a visitor whose language is only in this browser) is measured from the English words on the page, which take fewer lines than the words to come: every cell is then taken to need two lines
         * of words (the most any phrase takes at these widths: Russian measured 2 at 320 and 360 px), so the row does not grow when they arrive (it grew 7 px and moved the chart with it). */
        if (pscale && pscale !== 1) {
          const gc = Array.from(ghostP.children);
          const rows = gc.reduce((a, c, i) => (i === 0 || c.getBoundingClientRect().top > gc[i - 1].getBoundingClientRect().top + 1 ? a + 1 : a), 0);
          const pw = ghostP.querySelector('.arena-vghost-pw');
          const lh = pw ? parseFloat(getComputedStyle(pw).lineHeight) : 0;
          const lab = gc.length ? parseFloat(getComputedStyle(gc[0], '::before').lineHeight) : 0;
          if (lh > 0 && lab > 0) gh = Math.max(gh, rows * Math.max(44, lab + 2 * lh) + Math.max(0, rows - 1) * (parseFloat(gcs.rowGap) || 0));
        }
        ghostP.removeAttribute('data-lay'); ghostP.style.removeProperty('width');
        if (cols && cols !== 'none' && row.style.getPropertyValue('--vcols') !== cols) row.style.setProperty('--vcols', cols);
        hold('wrap', gh, liveH('wrap', cols && cols !== 'none' ? cols : ''));
        return true;
      }
    }
    return false;
  }
  if (row) { row.removeAttribute('data-vfit'); row.style.removeProperty('--vrow-h'); row.style.removeProperty('--vcols'); }
  const inner = head.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const colGap = parseFloat(cs.columnGap) || 16;
  const w = (el: Element | null) => (el ? el.getBoundingClientRect().width : 0);
  const cells = Array.from(ghost.children);
  /* THE FALLBACK FONT IS STILL ON SCREEN when the title block is narrower than any title in the web font (117 px against 129-133): document.fonts.status is not used, it goes back to 'loading' whenever a new glyph range is asked for. */
  const titleW = w(head.querySelector('[data-arena-part="title-howto"] > div > div:first-child'));
  const fontsPending = titleW > 0 && titleW < C.TITLE_PENDING;
  const sum = cells.reduce((a, c) => a + w(c), 0) * (scale || 1) * (fontsPending ? C.FALLBACK_SUM : 1);
  const gaps = Math.max(1, cells.length - 1);
  const link = head.querySelector('[data-arena-part="title-howto"] > div > span') as HTMLElement | null;
  /* the link's full width is its own, measured with its words showing (the icon mode hides them, so it is read from the attribute-free state) */
  const full = head.getAttribute('data-hfit') === 'one-icon' ? (link ? Number(link.getAttribute('data-full-w')) : 0) || 130 : w(link);
  if (link && head.getAttribute('data-hfit') !== 'one-icon' && full > C.ICON_LINK) link.setAttribute('data-full-w', String(Math.round(full)));
  const rest = titleW * (fontsPending ? C.TITLE_FALLBACK : 1) + Math.max(w(head.querySelector('[data-testid="scanner-trigger"]')), C.COIN_BLOCK_MAX) + 3 * colGap + 18;
  if (!(inner > 0) || !(sum > 0)) return false;
  const oneFull = Math.floor((inner - rest - full - sum - 2) / gaps);
  const oneIcon = Math.floor((inner - rest - C.ICON_LINK - sum - 2) / gaps);
  const own = Math.floor((inner - sum - 2) / gaps);
  const fitMode = oneFull >= C.MIN_GAP ? 'one' : oneIcon >= C.MIN_GAP ? 'one-icon' : own >= C.MIN_GAP ? 'two' : 'wrap';
  /* THE SHAPE IS KEPT WHEN THE FONT ARRIVES (PM, 3 Jan 2027, cls-arena-gate OUT at 1280 on the qa site: one load in six moved the verdict row from its own line up
   * into the title line at 2.9 s, layout shift 0.379). The fit before the web font measures the fallback font, and the guess that the font is still pending
   * (TITLE_PENDING) holds only where the fallback is narrower than the web font; where it is wider (a Linux fallback), the row goes on its own line and the fit
   * after the font moved it up. So for the same window and the same words (`data-hfit-k`: the window's width, the page language, the picked coin and timeframe,
   * every ghost cell's words and whether the wait words are counted) the header never goes to FEWER lines than the shape it already has: a new fit may only keep it or give it more room. A
   * resize, another language, another coin or timeframe (the person's own press; head[data-coin] and [data-tf], app/(main)/arena/page.tsx) or other words decide afresh. Written without optional chaining or `??`: this function also runs as the first-paint script. */
  const rank = (m: string | null) => (m === 'one' ? 0 : m === 'one-icon' ? 1 : m === 'two' ? 2 : m === 'wrap' ? 3 : -1);
  const de = document.documentElement;
  const fitKey = window.innerWidth + '|' + (de.getAttribute('lang') || '') + '|' + (head.getAttribute('data-coin') || '') + '|' + (head.getAttribute('data-tf') || '') + '|' + (de.getAttribute('data-sess') === '1' && !de.hasAttribute('data-strat-none') ? 'S' : '') + '|'
    + cells.map(c => (c.getAttribute('data-l') || '') + '~' + (c.getAttribute('data-w') || '') + '~' + (c.hasAttribute('data-wp-held') ? 'H' : '')).join('|');
  const heldMode = head.getAttribute('data-hfit-k') === fitKey ? head.getAttribute('data-hfit') : null;
  const mode = heldMode && rank(heldMode) > rank(fitMode) ? heldMode : fitMode;
  if (head.getAttribute('data-hfit-k') !== fitKey) head.setAttribute('data-hfit-k', fitKey);
  const gap = mode === 'one' ? Math.min(C.ONE_LINE_GAP, oneFull) : mode === 'one-icon' ? Math.min(C.ONE_LINE_GAP, oneIcon) : mode === 'two' ? Math.min(C.OWN_LINE_GAP, own) : C.MIN_GAP;
  /* the link's tooltip when only its "?" shows */
  const btn = head.querySelector('[data-page-hint]') as HTMLElement | null;
  if (btn) { if (mode === 'one-icon') btn.setAttribute('title', ((btn.lastElementChild ? btn.lastElementChild.textContent : '') || '').trim()); else btn.removeAttribute('title'); }
  if (head.getAttribute('data-hfit') !== mode) head.setAttribute('data-hfit', mode);
  const g = gap + 'px';
  if (head.style.getPropertyValue('--vgap') !== g) head.style.setProperty('--vgap', g);
  return true;
}

/* HOW MUCH WIDER THE LONGEST-WORD ROW IS IN A LANGUAGE THAN IN ENGLISH (the ghost row's total width, measured per language: ru 814 px, ko 512, zh 420, en 569). Used only for the first paint of a visitor whose language is stored in this browser but was not the one the server drew (see below). */
export const LANGUAGE_WIDTH: Record<string, number> = { ru: 1.43, ko: 0.9, zh: 0.74 };
/* THE SAME FOR THE PHONE ROW'S GHOST (its longest words with the phone labels, measured 2026-12-25 at 320, 360 and 390 px: ru 327 px, ko 135, zh 135, en 261). Without it the first paint of a Russian visitor whose language is only in this browser
 * kept the row on one line and the fit made it two rows 2.2 s later, when the Russian words came: everything below moved 66 px (layout shift 0.149 at 320 px and 0.219 at 360 px). */
export const PHONE_LANGUAGE_WIDTH: Record<string, number> = { ru: 1.25, ko: 0.52, zh: 0.52 };

/* THE SCRIPT THAT FITS THE HEADER BEFORE THE FIRST PAINT. The Arena's body arrives in the page as a streamed chunk: its HTML is parsed into a hidden box first and moved into place by React's own swap script, which is the moment
 * the header gets a size. A MutationObserver (its callback runs before the next paint) waits for that, finds the ghost row (the desktop one, or the phone's own from 980 px down, where the desktop one is not drawn), and runs the fit: with the fonts the page has at that moment (the fallback font is sized to match the
 * web font) and again when the fonts finish. It stops a few seconds after the page's load event, and at the latest 30 s after it started (a swap that never comes, a page that never finishes loading); every step is inside try/catch, so a failure leaves the page exactly as it is without the script; ArenaHeadFit takes over from hydration and finds nothing to change.
 * THE STORED LANGUAGE IS NOT THE DRAWN ONE: a visitor whose language is only in this browser (no cookie yet) gets English from the server. The words on the page are not theirs yet, so the fit is made from the English words
 * scaled by LANGUAGE_WIDTH of the stored language: a prediction for the first paint only. ArenaHeadFit then waits for the real words (it does not fit while the label table is loading) and its fit replaces the prediction.
 * `data-hfit-live` is set by ArenaHeadFit once its own fit has run from the visitor's words; from then on this script does nothing. */
export function headFitBootScript(rendered: string): string {
  return '(function(){try{var C=' + JSON.stringify(HEAD_FIT) + ',R=' + JSON.stringify(rendered) + ',W=' + JSON.stringify(LANGUAGE_WIDTH) + ',P=' + JSON.stringify(PHONE_LANGUAGE_WIDTH) + ',fit=' + fitHeadPure.toString() + ',done=false;'
    + 'function stored(){try{var s=localStorage.getItem("lhq_lang_v1");return s&&s!=="en"?s:"en"}catch(e){return "en"}}'
    + 'function run(){if(done)return;var g=document.querySelector(".arena-vghost"),gp=document.querySelector(".arena-vghost-p");if(!g||!(g.getClientRects().length||(gp&&gp.getClientRects().length)))return;var head=g.closest(".arena-head");if(!head||head.getAttribute("data-hfit-live"))return;if(!head.getClientRects().length&&getComputedStyle(head).display!=="contents")return;'
    + 'var s=stored(),o=s!==R&&s!=="en"&&R==="en";fit(g,document.querySelector(".arena-vghost-p"),C,o?W[s]:1,o?P[s]:1)}'
    + 'var mo=new MutationObserver(run);mo.observe(document.documentElement,{childList:true,subtree:true});'
    + 'if(document.fonts&&document.fonts.addEventListener)document.fonts.addEventListener("loadingdone",run);'
    + 'function stop(){done=true;mo.disconnect()}window.addEventListener("load",function(){setTimeout(stop,4000)});setTimeout(stop,30000);run()}catch(e){}})();';
}
