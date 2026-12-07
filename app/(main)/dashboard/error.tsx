'use client';
import PageError, { type PageErrorProps } from '@/components/PageError';

export default function DashboardError(props: PageErrorProps) {
  return <PageError {...props} page="NAV_DASHBOARD" />;
}
