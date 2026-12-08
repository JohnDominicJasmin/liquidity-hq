'use client';
import PageError, { type PageErrorProps } from '@/components/PageError';

export default function UpgradeError(props: PageErrorProps) {
  return <PageError {...props} page="TNAV_UPGRADE_LABEL" />;
}
