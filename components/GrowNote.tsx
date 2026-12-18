'use client';
import { useLayoutEffect, useRef, type ChangeEvent, type KeyboardEvent } from 'react';

/* A one-line-looking note box that WRAPS and grows with the text, up to four lines, then scrolls inside (owner, picture page, #3342): the old single-line
 * input hid the start of a long note ("; if funding flips negative..."). Still one paragraph: Enter does nothing (as in the old input) and a pasted line
 * break becomes a space. The height is read from the text each time it changes, so it also shrinks when text is deleted. */
const MAX_LINES = 4;

export default function GrowNote({ id, value, onValue, maxLength, placeholder, describedBy }: {
  id: string; value: string; onValue: (v: string) => void; maxLength: number; placeholder?: string; describedBy?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const cs = getComputedStyle(el);
    const line = parseFloat(cs.lineHeight) || 20;
    const pad = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const border = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
    el.style.height = 'auto';
    const max = line * MAX_LINES + pad + border;
    el.style.height = `${Math.min(el.scrollHeight + border, max)}px`;
    el.style.overflowY = el.scrollHeight + border > max ? 'auto' : 'hidden';
  }, [value]);
  return (
    <textarea
      ref={ref}
      id={id}
      className="ax-ctl ax-grow"
      rows={1}
      enterKeyHint="done"
      maxLength={maxLength}
      placeholder={placeholder}
      value={value}
      aria-describedby={describedBy}
      onChange={(e: ChangeEvent<HTMLTextAreaElement>) => onValue(e.target.value.replace(/[\r\n]+/g, ' '))}
      onKeyDown={(e: KeyboardEvent<HTMLTextAreaElement>) => { if (e.key === 'Enter') e.preventDefault(); }}
    />
  );
}
