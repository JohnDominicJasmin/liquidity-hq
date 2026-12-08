'use client';
import PageError, { type PageErrorProps } from '@/components/PageError';

export default function NewsError(props: PageErrorProps) {
  return <PageError {...props} page="NAV_NEWS" />;
}
