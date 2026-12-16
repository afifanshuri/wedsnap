'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogOut, Shield } from 'lucide-react';
import type { HostUser } from '@wedsnap/shared';
import { logoutHost } from '@/lib/auth';
import { WedSnapBrand } from '@/components/WedSnapBrand';

interface DashboardTopBarProps {
  host: HostUser;
}

function getInitials(name: string, email: string): string {
  const source = (name || email || 'W').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function DashboardTopBar({ host }: DashboardTopBarProps) {
  const router = useRouter();

  async function handleSignOut() {
    await logoutHost();
    router.replace('/login');
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[#e9e2d8] bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <Link
          href="/dashboard"
          className="inline-flex min-h-[44px] items-center gap-2.5 text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
        >
          <WedSnapBrand size="md" />
          <span className="hidden h-4 w-px bg-[#dfd5c8] sm:inline-block" aria-hidden="true" />
          <span className="hidden text-xs font-medium text-[#665e57] sm:inline">
            Couple Dashboard
          </span>
        </Link>

        <div className="flex items-center gap-2 sm:gap-3">
          {host.role === 'admin' && (
            <Link
              href="/admin"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[#1f1c1a] px-3.5 text-xs font-medium text-[#faf8f5] transition hover:bg-[#332e2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:px-4"
            >
              <Shield className="h-3.5 w-3.5 shrink-0 text-[#e6a48e]" aria-hidden="true" />
              <span className="sm:hidden">Admin</span>
              <span className="hidden sm:inline">Platform Admin</span>
            </Link>
          )}

          <div className="hidden items-center gap-2 rounded-full border border-[#e9e2d8] bg-[#faf8f5] py-1.5 pr-3.5 pl-1.5 text-xs font-medium text-[#1f1c1a] sm:inline-flex">
            <span
              aria-hidden="true"
              className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-[#efe8de] text-[11px] font-semibold text-[#9e533b]"
            >
              {getInitials(host.name, host.email)}
            </span>
            <span className="max-w-[140px] truncate">{host.name || host.email}</span>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign Out"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-3 text-xs font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:px-3.5 sm:text-sm"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
