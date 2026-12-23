/* The four icons of the Arena phone header (approved layout, 2026-12-22): Quick Research (lightning), Deep Research (magnifier with bars), Ask LiquidityAI (chat bubble),
   Set Alert (bell). Drawn inside the SAME buttons as the desktop text buttons; the phone shows the icon and hides the words (they stay as the accessible name). */
import type { ReactNode } from 'react';

export type RunIconKind = 'quick' | 'deep' | 'ask' | 'alert';

const PATHS: Record<RunIconKind, ReactNode> = {
  quick: <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />,
  deep: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m20 20-4.9-4.9" />
      <path d="M8 12.5v-2M10.5 12.5v-4.5M13 12.5v-3" />
    </>
  ),
  ask: <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.5-4.6A8 8 0 1 1 21 12Z" />,
  alert: (
    <>
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </>
  ),
};

export function RunIcon({ kind }: { kind: RunIconKind }) {
  return (
    <svg className="arena-ico" aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      {PATHS[kind]}
    </svg>
  );
}
