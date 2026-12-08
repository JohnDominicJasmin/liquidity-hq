'use client';
import PageError, { type PageErrorProps } from '@/components/PageError';

export default function LiqError(props: PageErrorProps) {
  return <PageError {...props} page="NAV_LIQUIDATION_MAP" />;
}
