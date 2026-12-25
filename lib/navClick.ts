/* N2, N3 (PM's review of #3590): a tap on a link to the page already open changes nothing (no bare entry pushed, no Back step added), but only for a
   plain click: Ctrl, Cmd, Shift, Alt and the middle button still open the link the browser's way (a new tab or window). */
export function isPlainClick(e: { button?: number; metaKey?: boolean; ctrlKey?: boolean; shiftKey?: boolean; altKey?: boolean }): boolean {
  return (e.button ?? 0) === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}
