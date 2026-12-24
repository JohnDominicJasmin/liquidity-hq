'use client';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import { fmtHlUsd, hlStepOf, type HlBand } from '@/lib/hlLevels';

/* The Arena chart's liquidation bands: where positions on the Hyperliquid accounts we track could be liquidated, from /api/hl-levels. They show
 * when the chart's Liq button is on and are absent when it is off. A band is a see-through strip of the accent colour (five steps by size) with
 * NO text on it; hovering, tapping or focusing one shows its amount and nothing else. When the data cannot be read, one short line says so.
 *
 * The strips are placed with the chart's own price scale, so they follow zoom and scroll, and they sit above the canvas without touching its
 * layout. Only the strips take the pointer; the rest of the layer lets it through to the chart. */
const OPACITY = [10, 18, 28, 40, 55];
const POLL_MS = 60_000;
/* Asked again this soon while the levels are not ready or a read failed. The route answers from memory, so this is cheap, and it stays far under the route's own per-address limit. */
const RETRY_MS = 15_000;
/* The "not available" line stays this long, then goes (it used to stay as long as the layer was unavailable, over the top of the candles). Switching the layer off and on shows it again. */
const NOTICE_MS = 6_000;

interface Placed { top: number; height: number; band: HlBand }

const bandKey = (b: { side: string; lo: number }): string => `${b.side}${b.lo}`;

export default function HlBands({ chartRef, ready, coin, tf, show, onUnavailable }: {
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any */
  chartRef: MutableRefObject<any>; ready: boolean; coin: string; tf: string; show: boolean;
  /** The "not available right now" line is the chart's to draw (in its top-left stack of notes); this says when it is on (for NOTICE_MS after the layer becomes unavailable). */
  onUnavailable?: (on: boolean) => void;
}) {
  const [got, setGot] = useState<{ coin: string; tf: string; ready: boolean; bands: HlBand[] } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const sym = coin.toUpperCase();
  /* An answer for another coin (the coin was just changed) is no answer yet. An answer for another TIMEFRAME is dropped by the effect below the moment the timeframe changes. */
  const data = got && got.coin === sym ? got : null;
  const [placed, setPlaced] = useState<Placed[]>([]);
  const [width, setWidth] = useState(0);
  /* The open amount is tracked by the band's own key (side and lower edge), not by its position in the list: when the chart re-lays out and the order changes, the same band stays open. */
  const [active, setActive] = useState<string | null>(null);
  /* TOUCH: a phone tap fires the emulated mouse events too, and the emulation sends mouseleave a few milliseconds after the click, which closed the amount the tap had just opened. So the kind of pointer that last touched a band is remembered: for touch, mouseleave is ignored and the amount stays until a tap elsewhere, Escape, or 4 seconds; for a mouse nothing changes. */
  const pointerKind = useRef<string>('mouse');
  useEffect(() => {
    if (active === null) return;
    const outside = (e: PointerEvent) => { if (!(e.target as Element | null)?.closest?.('[data-hl-band]')) setActive(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setActive(null); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', esc);
    const timer = pointerKind.current === 'touch' ? setTimeout(() => setActive(null), 4000) : undefined;
    return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', esc); if (timer) clearTimeout(timer); };
  }, [active]);

  useEffect(() => {
    if (!show) return;
    const ctl = new AbortController();
    setGot(prev => (prev && prev.tf !== tf ? null : prev));
    /* THE NEXT ASK COMES SOONER WHILE THERE IS NOTHING TO DRAW (PM 2026-12-24): a sweep that is still running, or a failed read, is asked again after RETRY_MS, so bands that arrive late appear without a reload; once data is in, the quiet minute rhythm returns. */
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = (): Promise<void> => fetch(`/api/hl-levels?coin=${encodeURIComponent(sym)}&tf=${encodeURIComponent(tf)}`, { signal: ctl.signal })
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then(j => { setGot({ ...j, coin: sym, tf }); setFailed(null); return j?.ready === true; })
      .catch(() => { if (!ctl.signal.aborted) setFailed(sym); return false; })
      .then(ok => { if (!ctl.signal.aborted) timer = setTimeout(() => { void load(); }, ok ? POLL_MS : RETRY_MS); });
    void load();
    return () => { ctl.abort(); if (timer) clearTimeout(timer); };
  }, [sym, tf, show]);

  useEffect(() => {
    const chart = chartRef.current;
    /* A failed poll drops the bands: old levels are not shown as current beside a "not available" line. */
    const bands = show && failed !== sym && data?.ready ? data.bands : [];
    if (!ready || !chart || bands.length === 0) { setPlaced([]); return; }
    const compute = () => {
      try {
        const size = chart.getSize?.('candle_pane', 'main');
        const h = size?.height ?? 0;
        setWidth(size?.width ?? 0);
        const out: Placed[] = [];
        for (const b of bands) {
          const a = chart.convertToPixel?.({ value: b.hi }, { paneId: 'candle_pane' });
          const z = chart.convertToPixel?.({ value: b.lo }, { paneId: 'candle_pane' });
          if (!a || !z || !Number.isFinite(a.y) || !Number.isFinite(z.y)) continue;
          if (z.y < 0 || a.y > h) continue;
          out.push({ top: a.y, height: Math.max(3, z.y - a.y), band: b });
        }
        setPlaced(out);
      } catch { /* the chart is mid-redraw: the next tick places them */ }
    };
    compute();
    const events = ['onVisibleRangeChange', 'onScroll', 'onZoom'] as const;
    events.forEach(ev => chart.subscribeAction?.(ev, compute));
    const poll = setInterval(compute, 1500);
    return () => { events.forEach(ev => chart.unsubscribeAction?.(ev, compute)); clearInterval(poll); };
  }, [ready, show, data, failed, sym, chartRef]);

  const unavailable = show && (failed === sym || (!!data && !data.ready));
  /* The line is on for NOTICE_MS after the layer becomes unavailable, then off; the layer off and on again (or another coin or timeframe) starts it afresh. Bands that arrive later draw without it. */
  const [noticeOn, setNoticeOn] = useState(false);
  useEffect(() => {
    if (!unavailable) { setNoticeOn(false); return; }
    setNoticeOn(true);
    const id = setTimeout(() => setNoticeOn(false), NOTICE_MS);
    return () => clearTimeout(id);
  }, [unavailable]);
  useEffect(() => { onUnavailable?.(noticeOn); return () => onUnavailable?.(false); }, [noticeOn, onUnavailable]);

  if (!show) return null;
  const max = placed.reduce((m, p) => Math.max(m, p.band.usd), 0);
  return (
    <>
      {/* zIndex 3: above the chart's own canvases (1 and 2), which otherwise take the pointer from the bands, and below its pane separator (20) and the legend row (3, later in the page, so on top). The wrapper takes no pointer events; only the band buttons do, so panning and zooming work everywhere else. */}
      <div style={{ position: 'absolute', left: 0, top: 0, width, height: 0, pointerEvents: 'none', zIndex: 3 }}>
        {placed.map((p) => (
          <button
            key={bandKey(p.band)}
            type="button"
            data-hl-band=""
            aria-label={fmtHlUsd(p.band.usd)}
            onPointerDown={e => { pointerKind.current = e.pointerType; }}
            onMouseEnter={() => setActive(bandKey(p.band))}
            onMouseLeave={() => { if (pointerKind.current !== 'touch') setActive(a => (a === bandKey(p.band) ? null : a)); }}
            onFocus={() => setActive(bandKey(p.band))}
            onBlur={() => setActive(a => (a === bandKey(p.band) ? null : a))}
            /* A click only ever OPENS: a mouse hover has already opened it, and a phone tap fires the emulated hover and then the click, so a toggle here closed what the hover had just shown. It closes on leaving, on blur and on a tap elsewhere. */
            onClick={() => setActive(bandKey(p.band))}
            style={{
              position: 'absolute', left: 0, width: '100%', top: p.top, height: p.height, padding: 0, border: 0, borderRadius: 0, cursor: 'default',
              background: `color-mix(in srgb, var(--accent) ${OPACITY[hlStepOf(p.band.usd, max) - 1]}%, transparent)`, pointerEvents: 'auto',
            }}
          >
            {active === bandKey(p.band) && (
              <span style={{
                position: 'absolute', right: 8, ...(p.top < 26 ? { top: '100%' } : { bottom: '100%' }), padding: '2px 6px',
                background: 'var(--bg)', color: 'var(--txt)', fontSize: 'var(--fs-caption)', lineHeight: 1.3, whiteSpace: 'nowrap', pointerEvents: 'none',
              }}>{fmtHlUsd(p.band.usd)}</span>
            )}
          </button>
        ))}
      </div>
    </>
  );
}
