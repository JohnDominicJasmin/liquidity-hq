'use client';
import Link from 'next/link';
import { useLabels } from '@/lib/labels';
import type { AnswerLink } from '@/lib/answerLinks';

/* The links under a Help or FAQ answer (142gd): where the answer says to go, one tap away. */
export default function AnswerLinks({ links }: { links?: AnswerLink[] }) {
  const { t } = useLabels();
  if (!links || links.length === 0) return null;
  return (
    <div data-testid="answer-links" style={{ display: 'flex', flexWrap: 'wrap', gap: '0 16px', padding: '0 20px 18px' }}>
      {links.map(l => (
        <Link key={l.href} href={l.href} style={{ color: 'var(--accent)', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', minHeight: 44, fontSize: 'var(--fs-label)' }}>
          {t(l.labelKey)}
        </Link>
      ))}
    </div>
  );
}
