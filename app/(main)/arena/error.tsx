'use client';
import PageError, { type PageErrorProps } from '@/components/PageError';

export default function ArenaError(props: PageErrorProps) {
  return <PageError {...props} page="NAV_ARENA" />;
}
