'use client';
import PageError, { type PageErrorProps } from '@/components/PageError';

export default function LoginError(props: PageErrorProps) {
  return <PageError {...props} page="NAV_SIGN_IN" />;
}
