'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { AnchorHTMLAttributes, ReactNode } from 'react';
import { signInReturnHref, signInWallHref } from '@/lib/signInWall';

/** The page the visitor is on now, with its query (the coin, the timeframe), read from the address bar; `fallback` before mount. */
export function hereNow(fallback: string | null | undefined): string | null {
  return typeof window === 'undefined' ? fallback ?? null : window.location.pathname + window.location.search;
}

/* ROW 307: A SIGN-IN LINK BRINGS THE VISITOR BACK TO WHERE THEY ARE WHEN THEY PRESS IT. The page's address can change after render without a new
   path (a coin or timeframe switch writes the query), so the way back is read from the address bar at the press, not from the render. `wall` opens the
   sign-up (signInWallHref), otherwise the sign-in (signInReturnHref); both keep the target a path on this site (lib/safeNext.ts). The rendered href is
   the same link from the current path, for a new tab or a copied link. */
export default function SignInReturnLink({ wall = false, fallback, children, onClick, ...rest }: {
  wall?: boolean;
  fallback?: string;
  children: ReactNode;
} & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  const pathname = usePathname();
  const router = useRouter();
  const build = (here: string | null) => (wall ? signInWallHref(here, fallback) : signInReturnHref(here));
  return (
    <Link
      {...rest}
      href={build(pathname)}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        router.push(build(hereNow(pathname)));
      }}
    >
      {children}
    </Link>
  );
}
