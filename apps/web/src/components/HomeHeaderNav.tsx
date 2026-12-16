'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LayoutDashboard, Shield } from 'lucide-react';
import type { HostUser } from '@wedsnap/shared';
import { AUTH_CHANGE_EVENT, fetchCurrentHost, getAuthToken } from '@/lib/auth';

export function HomeHeaderNav() {
  const [host, setHost] = useState<HostUser | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const syncHost = async () => {
      if (!getAuthToken()) {
        if (!cancelled) {
          setHost(null);
          setChecked(true);
        }
        return;
      }
      const user = await fetchCurrentHost();
      if (!cancelled) {
        setHost(user);
        setChecked(true);
      }
    };

    void syncHost();

    const onAuthChange = () => {
      void syncHost();
    };
    window.addEventListener(AUTH_CHANGE_EVENT, onAuthChange);
    return () => {
      cancelled = true;
      window.removeEventListener(AUTH_CHANGE_EVENT, onAuthChange);
    };
  }, []);

  return (
    <nav aria-label="Primary navigation" className="flex items-center gap-2 sm:gap-3">
      <Link
        href="/e/maya-and-liam"
        className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white px-3.5 text-xs font-medium text-[#1f1c1a] transition hover:bg-[#f4eee6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:px-4 sm:text-sm"
      >
        <span className="sm:hidden">Demo</span>
        <span className="hidden sm:inline">View Demo Gallery</span>
      </Link>

      {checked && host ? (
        <>
          {host.role === 'admin' && (
            <Link
              href="/admin"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[#1f1c1a] px-3.5 text-xs font-medium text-[#faf8f5] transition hover:bg-[#332e2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:px-4 sm:text-sm"
            >
              <Shield className="h-4 w-4 shrink-0 text-[#e6a48e]" aria-hidden="true" />
              <span className="sm:hidden">Admin</span>
              <span className="hidden sm:inline">Platform Admin</span>
            </Link>
          )}
          <Link
            href="/dashboard"
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[#b86b52] px-4 text-xs font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:px-5 sm:text-sm"
          >
            <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
            Couple Dashboard
          </Link>
        </>
      ) : (
        <>
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center justify-center rounded-full px-3 text-xs font-medium text-[#1f1c1a] transition hover:text-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:text-sm"
          >
            Couple Sign In
          </Link>
          <Link
            href="/register"
            className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1f1c1a] px-4 text-xs font-medium text-[#faf8f5] transition hover:bg-[#332e2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:text-sm"
          >
            Create Account
          </Link>
        </>
      )}
    </nav>
  );
}
