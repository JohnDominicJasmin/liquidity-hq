'use client';
import PageError, { type PageErrorProps } from '@/components/PageError';

export default function MarketsError(props: PageErrorProps) {
  return <PageError {...props} page="NAV_MARKETS" />;
}
