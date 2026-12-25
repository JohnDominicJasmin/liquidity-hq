/* The four icons of the Arena phone header (approved picture 12, 2026-12-25): Quick Research (a solid bolt), Deep Research (a report page), Ask LiquidityAI (a speech bubble),
   Set Alert (a bell). Drawn inside the SAME buttons as the desktop text buttons; the phone shows the icon and hides the words (they stay as the accessible name).
   Paths are the owner-approved drawing on a 24 by 24 box; the glyph is drawn at about 17 px with a stroke of about 1.5 px (globals.css sets the size). */
import type { ReactNode } from 'react';

export type RunIconKind = 'quick' | 'deep' | 'ask' | 'alert';

const PATHS: Record<RunIconKind, ReactNode> = {
  quick: <path d="M13.2 2.5 4.8 13.4h6L9.9 21.5l9-11.4h-6.3l.6-7.6Z" fill="currentColor" stroke="none" />,
  deep: (
    <>
      <path d="M6 3h8l4.5 4.5V21H6V3Z" />
      <path d="M14 3v4.5h4.5" />
      <path d="M9.3 12.5h5.9M9.3 16.5h5.9" />
    </>
  ),
  ask: <path d="M4 5h16v11.5h-8.2L7 20.5v-4H4V5Z" />,
  alert: (
    <>
      <path d="M6.5 10a5.5 5.5 0 0 1 11 0c0 5 2 6.5 2 6.5h-15s2-1.5 2-6.5Z" />
      <path d="M10 20h4" />
    </>
  ),
};

export function RunIcon({ kind }: { kind: RunIconKind }) {
  return (
    <svg className="arena-ico" aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
      {PATHS[kind]}
    </svg>
  );
}

/* The Pro badge of a locked button: a small solid padlock, drawn on a round cut-out in the page colour at the painted square's lower right corner (globals.css). Decorative: the button's own name says it is Pro. */
export function RunLock() {
  return (
    <svg aria-hidden="true" width="8" height="9" viewBox="0 0 8 9" fill="currentColor">
      <path d="M2 3.6V2.6a2 2 0 0 1 4 0v1h-1.1v-1a.9.9 0 0 0-1.8 0v1H2Z" />
      <rect x="0.6" y="3.6" width="6.8" height="5" rx="1" />
    </svg>
  );
}
