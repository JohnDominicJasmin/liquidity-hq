/* ONE ILLUSTRATION SET FOR THE STATE SCREENS (owner, page 3: "dull plain boring"). Our own motifs only: candles, a chart line, the LiquidityHQ mark.
   Two tones: the brand gold and a muted line. Decorative, so hidden from screen readers; the words beside each one carry the meaning. Everything is inside the file,
   colours with a fallback and the animation in the SVG, so it also draws on the error screen, where no stylesheet is guaranteed. Nothing loops. */
import type { CSSProperties, ReactNode } from 'react';

const GOLD = 'var(--accent, #d9a626)';
const LINE = 'var(--txt3, #8a8f98)';
const GROUND = 'var(--bg, #08090a)';

function Art({ children, size = 140 }: { children: ReactNode; size?: number }) {
  return (
    <svg aria-hidden="true" focusable="false" width={size} height={size} viewBox="0 0 140 140" fill="none" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"
      style={{ display: 'block', margin: '0 auto', overflow: 'visible' }}>
      {children}
    </svg>
  );
}

/* Twelve points around the crest; the burst plays once and ends invisible. */
const BURST = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2 + 0.26;
  const r = i % 2 ? 62 : 76;
  return { dx: Math.round(Math.cos(a) * r), dy: Math.round(Math.sin(a) * r), size: i % 3 === 0 ? 3 : 2 };
});

const CREST_MOTION = `
.sa-check { stroke-dasharray: 1; stroke-dashoffset: 0; animation: sa-draw .6s ease-out .15s backwards; }
.sa-spark { opacity: 0; animation: sa-burst 1.2s cubic-bezier(.2,.7,.3,1) .45s 1; }
@keyframes sa-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@keyframes sa-burst { 0% { opacity: 0; transform: translate(0, 0); } 15% { opacity: 1; } 100% { opacity: 0; transform: translate(var(--sa-x), var(--sa-y)); } }
@media (prefers-reduced-motion: reduce) { .sa-check, .sa-spark { animation: none; } }
`;

/** The mark as a crest, a gold check that draws in once, and one short burst. */
export function ProCrest() {
  return (
    <Art size={160}>
      <style>{CREST_MOTION}</style>
      <g stroke={GOLD} strokeWidth={0}>
        {BURST.map((p, i) => (
          <circle key={i} className="sa-spark" cx={70} cy={70} r={p.size} fill={GOLD} style={{ '--sa-x': `${p.dx}px`, '--sa-y': `${p.dy}px` } as CSSProperties} />
        ))}
      </g>
      <circle cx={70} cy={70} r={54} stroke={LINE} />
      <path d="M44 46 V84 H64" stroke={LINE} strokeWidth={6} strokeLinecap="butt" />
      <rect x={72} y={72} width={6} height={14} stroke={GOLD} />
      <rect x={82} y={60} width={6} height={26} stroke={GOLD} />
      <rect x={92} y={48} width={6} height={38} stroke={GOLD} />
      <circle cx={108} cy={108} r={20} fill={GROUND} stroke={GOLD} />
      <path className="sa-check" pathLength={1} d="M98 108 l7 7 l13 -15" stroke={GOLD} strokeWidth={3} />
    </Art>
  );
}

/** A chart line that breaks around a snapped candle: something failed. */
export function BrokenChart() {
  return (
    <Art>
      <path d="M10 122 H130" stroke={LINE} />
      <path d="M12 98 L30 82 L44 90 L56 70" stroke={LINE} />
      <path d="M92 96 L104 86 L116 100 L128 92" stroke={LINE} />
      <path d="M30 56 V66 M30 92 V104" stroke={LINE} />
      <rect x={24} y={66} width={12} height={26} stroke={LINE} fill={GROUND} />
      <g transform="rotate(-24 74 52)">
        <path d="M74 20 V32" stroke={GOLD} />
        <path d="M67 32 H81 V58 L77 53 L73 60 L70 54 L67 57 Z" stroke={GOLD} />
      </g>
      <g transform="rotate(10 76 90)">
        <path d="M70 82 L73 76 L76 83 L80 78 L83 82 V98 H70 Z" stroke={GOLD} />
        <path d="M76 98 V112" stroke={GOLD} />
      </g>
    </Art>
  );
}

/** A chart under a signal that is cut through: no connection. */
export function CutSignal() {
  return (
    <Art>
      <path d="M10 122 H130" stroke={LINE} />
      <path d="M12 108 L30 98 L44 104 L62 90 L76 100 L94 88 L108 96 L128 84" stroke={LINE} />
      <circle cx={70} cy={64} r={4} fill={GOLD} stroke={GOLD} />
      <path d="M57 51 a18 18 0 0 1 26 0 M46 40 a34 34 0 0 1 48 0 M35 29 a50 50 0 0 1 70 0" stroke={GOLD} />
      <path d="M40 18 L104 78" stroke={GROUND} strokeWidth={10} />
      <path d="M40 18 L104 78" stroke={LINE} strokeWidth={2.5} />
    </Art>
  );
}

/** A receipt with a rising line and a check: the payment arrived. */
export function PaymentReceived() {
  return (
    <Art>
      <path d="M36 18 H100 V118 L92 112 L84 118 L76 112 L68 118 L60 112 L52 118 L44 112 L36 118 Z" stroke={LINE} />
      <path d="M48 36 H76 M48 46 H64" stroke={LINE} />
      <path d="M48 88 L58 78 L66 84 L88 62" stroke={GOLD} />
      <circle cx={102} cy={104} r={18} fill={GROUND} stroke={GOLD} />
      <path d="M93 104 l6 6 l12 -13" stroke={GOLD} strokeWidth={3} />
    </Art>
  );
}

/** A quiet sheet with a flat line: nothing has happened. */
export function QuietFeed() {
  return (
    <Art>
      <path d="M26 26 H104 V114 H36 a10 10 0 0 1 -10 -10 Z" stroke={LINE} />
      <path d="M104 52 H118 V104 a10 10 0 0 1 -14 9" stroke={LINE} />
      <path d="M40 42 H90 M40 54 H72" stroke={LINE} />
      <path d="M40 86 H54 L58 80 L63 90 L67 86 H90" stroke={GOLD} />
      <circle cx={90} cy={86} r={3} fill={GOLD} stroke={GOLD} />
    </Art>
  );
}

const ROW_ICONS = {
  timeframes: <path d="M5 4v3M5 15v3M3.5 7h3v8h-3zM11 2v3M11 13v3M9.5 5h3v8h-3zM17 6v3M17 17v2M15.5 9h3v8h-3z" />,
  confluence: <path d="M3 4 L11 11 M3 11 H11 M3 18 L11 11 M11 11 H19 M16 8 l3 3 l-3 3" />,
  alerts: <path d="M6 15 V10 a5 5 0 0 1 10 0 V15 M4 15 H18 M9 18 a2.4 2.4 0 0 0 4 0 M11 3 V5" />,
  ai: <path d="M3 4 H19 V15 H10 L6 19 V15 H3 Z M6 11.5 L9 8.5 L12 11 L16 7" />,
};

/** The small icon beside one unlocked feature. */
export function FeatureIcon({ name }: { name: keyof typeof ROW_ICONS }) {
  return (
    <svg aria-hidden="true" focusable="false" width={22} height={22} viewBox="0 0 22 22" fill="none" stroke={GOLD} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" style={{ flex: 'none' }}>
      {ROW_ICONS[name]}
    </svg>
  );
}
