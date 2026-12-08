'use client';
import PageError, { type PageErrorProps } from '@/components/PageError';

export default function BriefingError(props: PageErrorProps) {
  return <PageError {...props} page="NAV_BRIEFING" />;
}
