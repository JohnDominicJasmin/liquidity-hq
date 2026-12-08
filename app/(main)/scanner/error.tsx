'use client';
import PageError, { type PageErrorProps } from '@/components/PageError';

export default function ScannerError(props: PageErrorProps) {
  return <PageError {...props} page="NAV_SETUP_SCANNER" />;
}
