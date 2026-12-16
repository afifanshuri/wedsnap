'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';
import type { HostUser } from '@wedsnap/shared';
import { LoadingPage } from '@/components/LoadingPage';
import {
  AUTH_CHANGE_EVENT,
  AUTH_COOKIE_NAME,
  clearAuthToken,
  fetchCurrentHost,
  getAuthToken,
} from '@/lib/auth';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface ProtectedRouteProps {
  requiredRole?: 'host' | 'admin';
  loadingLabel?: string;
  children: ReactNode | ((user: HostUser) => ReactNode);
}

/**
 * Client-side route guard that verifies the current session with the API,
 * syncs cross-tab sign-out via storage & auth events, and enforces role access.
 */
export function ProtectedRoute({
  requiredRole = 'host',
  loadingLabel = 'Verifying session…',
  children,
}: ProtectedRouteProps) {
  const router = useRouter();
  const pathname = usePathname() || '/dashboard';

  const [status, setStatus] = useState<AuthStatus>('loading');
  const [user, setUser] = useState<HostUser | null>(null);

  const verifySession = useCallback(async (isActive: () => boolean) => {
    const current = await fetchCurrentHost();
    if (!isActive()) return;

    if (!current) {
      setUser(null);
      setStatus('unauthenticated');
      return;
    }

    setUser(current);
    setStatus('authenticated');
  }, []);

  useEffect(() => {
    let active = true;
    const isActive = () => active;

    void verifySession(isActive);

    function handleAuthChange() {
      if (!getAuthToken()) {
        setUser(null);
        setStatus('unauthenticated');
        return;
      }
      void verifySession(isActive);
    }

    function handleStorageChange(event: StorageEvent) {
      if (event.key !== AUTH_COOKIE_NAME && event.key !== null) return;
      handleAuthChange();
    }

    window.addEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
    window.addEventListener('storage', handleStorageChange);

    return () => {
      active = false;
      window.removeEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [verifySession]);

  useEffect(() => {
    if (status === 'unauthenticated') {
      clearAuthToken();
      router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    }
  }, [pathname, router, status]);

  if (status === 'loading') {
    return <LoadingPage label={loadingLabel} />;
  }

  if (status === 'unauthenticated' || !user) {
    return <LoadingPage label="Redirecting to sign in…" />;
  }

  if (requiredRole === 'admin' && user.role !== 'admin') {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#faf8f5] px-4 py-12">
        <div className="w-full max-w-md rounded-3xl border border-[#e9e2d8] bg-white p-8 text-center shadow-xs">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#f3ede4] text-[#9e533b]">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </span>
          <h1 className="font-serif-display mt-4 text-2xl font-semibold text-[#1f1c1a]">
            Admin access required
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#665e57]">
            This area is restricted to WedSnap platform administrators.
          </p>
          <Link
            href="/dashboard"
            className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center rounded-full bg-[#1f1c1a] px-6 text-sm font-semibold text-[#faf8f5] transition hover:bg-[#332e2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
          >
            Back to Couple Dashboard
          </Link>
        </div>
      </main>
    );
  }

  return <>{typeof children === 'function' ? children(user) : children}</>;
}
