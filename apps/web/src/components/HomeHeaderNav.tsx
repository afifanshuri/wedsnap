'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, LayoutDashboard, Shield } from 'lucide-react';
import type { HostUser } from '@wedsnap/shared';
import { AUTH_CHANGE_EVENT, fetchCurrentHost, getAuthToken } from '@/lib/auth';

const NAV_LINK_CLASS =
  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-3 text-xs font-medium whitespace-nowrap text-[#1f1c1a] transition hover:border-[#cbbba8] hover:bg-[#f4eee6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:px-4 sm:text-sm';

export function HomeHeaderNav() {
  const [host, setHost] = useState<HostUser | null>(null);
  const [checked, setChecked] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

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

  useEffect(() => {
    if (host) {
      setMenuOpen(false);
    }
  }, [host]);

  useEffect(() => {
    if (!menuOpen) return;

    const onPointerDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        buttonRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  return (
    <nav aria-label="Primary navigation" className="flex shrink-0 items-center gap-1.5 sm:gap-2">
      <Link href="/e/maya-and-liam" className={NAV_LINK_CLASS}>
        <span className="sm:hidden">Demo</span>
        <span className="hidden sm:inline">View Demo Gallery</span>
      </Link>

      {checked && host ? (
        <>
          {host.role === 'admin' && (
            <Link href="/admin" className={NAV_LINK_CLASS}>
              <Shield className="hidden h-4 w-4 shrink-0 text-[#b86b52] sm:block" aria-hidden="true" />
              <span className="sm:hidden">Admin</span>
              <span className="hidden sm:inline">Platform Admin</span>
            </Link>
          )}
          <Link href="/dashboard" className={NAV_LINK_CLASS}>
            <LayoutDashboard className="hidden h-4 w-4 shrink-0 text-[#b86b52] sm:block" aria-hidden="true" />
            <span className="sm:hidden">Dashboard</span>
            <span className="hidden sm:inline">Couple Dashboard</span>
          </Link>
        </>
      ) : (
        <div ref={menuRef} className="relative">
          <button
            ref={buttonRef}
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            aria-controls="try-now-menu"
            className={NAV_LINK_CLASS}
          >
            <span>Try Now</span>
            <ChevronDown
              className={`h-4 w-4 shrink-0 text-[#665e57] transition-transform ${menuOpen ? 'rotate-180' : ''}`}
              aria-hidden="true"
            />
          </button>

          {menuOpen && (
            <div
              id="try-now-menu"
              role="menu"
              aria-label="Try Now options"
              className="absolute right-0 top-full mt-2 w-48 z-50 rounded-2xl border border-[#e9e2d8] bg-white p-1.5 shadow-[0_12px_32px_-12px_rgba(31,28,26,0.18)]"
            >
              <Link
                href="/login"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] w-full items-center rounded-xl px-3.5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
              >
                Couple Sign In
              </Link>
              <Link
                href="/register"
                role="menuitem"
                onClick={() => setMenuOpen(false)}
                className="flex min-h-[44px] w-full items-center rounded-xl px-3.5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
              >
                Create Account
              </Link>
            </div>
          )}
        </div>
      )}
    </nav>
  );
}
