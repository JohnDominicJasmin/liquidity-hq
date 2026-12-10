'use client';
import { useLabels } from '@/lib/labels';

/* THE SKIP LINK (bounty PM-B36): the first thing a keyboard reaches on every page. It is out of sight until it has focus, then it sits at the top left and jumps past the navigation to the page's
 * main content (components/AppShell.tsx gives the <main> its id). */
export default function SkipToContent() {
  const { t } = useLabels();
  return <a href="#main-content" className="skip-link">{t('SKIP_TO_CONTENT')}</a>;
}
