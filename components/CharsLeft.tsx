'use client';
import { useLabels } from '@/lib/labels';

/* "N left" UNDER A FIELD THAT STOPS AT A LIMIT (#2962 142ce): the box silently refused typing at 200 characters. It says nothing until the last quarter, then how many
 * are left, so a short note shows no extra line. Not a live region: the number is read when the field is focused (aria-describedby), not on every keystroke. */
export default function CharsLeft({ id, length, max, from = 0.75 }: { id: string; length: number; max: number; from?: number }) {
  const { t } = useLabels();
  if (length < Math.floor(max * from)) return null;
  return <div id={id} className="ax-small">{t('ALERTS_NOTE_CHARS_LEFT', { n: String(Math.max(0, max - length)) })}</div>;
}
