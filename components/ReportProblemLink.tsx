'use client';
import Link from 'next/link';
import { useLabels } from '@/lib/labels';
import type { ReportTopic } from '@/lib/reportTopics';

/* A link to the Report a problem form with its topic already chosen (142gb, 142gc). The address stays on the page as the second way. */
export default function ReportProblemLink({ topic }: { topic: ReportTopic }) {
  const { t } = useLabels();
  return (
    <Link href={`/contact?topic=${topic}#report-problem`} data-testid="report-problem-link"
          style={{ color: 'var(--accent)', textDecoration: 'underline', display: 'inline-flex', alignItems: 'center', minHeight: 24, fontSize: 'var(--fs-label)' }}>
      {t('REPORT_PROBLEM_LABEL')}
    </Link>
  );
}
