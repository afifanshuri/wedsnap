'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  ExternalLink,
  Heart,
  Image as ImageIcon,
  LayoutDashboard,
  Loader2,
  Lock,
  LogOut,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Trash2,
  Unlock,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { LogoLoader } from '@/components/LogoLoader';
import type {
  AdminEventItem,
  AdminOverviewHealth,
  AdminOverviewResponse,
  AdminUserItem,
  HostUser,
} from '@wedsnap/shared';
import { DeleteEventDialog } from '@/components/DeleteEventDialog';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { WedSnapBrand } from '@/components/WedSnapBrand';
import {
  adminDeleteEvent,
  adminUpdateEvent,
  getAdminEvents,
  getAdminOverview,
  getAdminUsers,
} from '@/lib/api';
import { logoutHost } from '@/lib/auth';

type AdminTab = 'weddings' | 'couples';
type EventFilter = 'all' | 'paid' | 'draft';

function getInitials(name: string, email: string): string {
  const source = (name || email || 'W').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function healthDotClass(status: 'ok' | 'down' | 'disabled' | 'local'): string {
  if (status === 'ok') return 'bg-[#22c55e]';
  if (status === 'down') return 'bg-[#ef4444]';
  return 'bg-[#f59e0b]';
}

function healthStatusLabel(status: 'ok' | 'down' | 'disabled' | 'local'): string {
  if (status === 'ok') return 'healthy';
  if (status === 'down') return 'down';
  if (status === 'local') return 'local storage';
  return 'disabled';
}

function formatHealthTooltip(health: AdminOverviewHealth): string {
  const mins = Math.floor(health.uptimeSec / 60);
  return `DB (${health.dbDriver}): ${health.db} · Redis: ${health.redis} · Storage (${health.storageDriver}): ${health.storage} · Uptime: ${mins}m`;
}

function PlatformAdminContent({ user }: { user: HostUser }) {
  const router = useRouter();

  const [loadingData, setLoadingData] = useState(false);
  const [refreshingHealth, setRefreshingHealth] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [events, setEvents] = useState<AdminEventItem[]>([]);
  const [users, setUsers] = useState<AdminUserItem[]>([]);

  const [activeTab, setActiveTab] = useState<AdminTab>('weddings');
  const [eventSearch, setEventSearch] = useState('');
  const [eventFilter, setEventFilter] = useState<EventFilter>('all');
  const [userSearch, setUserSearch] = useState('');

  const [mutatingSlug, setMutatingSlug] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminEventItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [toast, setToast] = useState<{ message: string; isError?: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, isError = false) => {
    setToast({ message, isError });
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const loadAdminData = useCallback(async () => {
    setDataError(null);
    setLoadingData(true);
    try {
      const [ov, evRes, usrRes] = await Promise.all([
        getAdminOverview(),
        getAdminEvents({ limit: 100 }),
        getAdminUsers(),
      ]);
      setOverview(ov);
      setEvents(evRes.items);
      setUsers(usrRes.items);
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Unable to load platform admin data.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  async function handleSignOut() {
    await logoutHost();
    setOverview(null);
    setEvents([]);
    setUsers([]);
    router.replace('/login?next=/admin');
  }

  async function handleRefreshHealth() {
    if (refreshingHealth) return;
    setRefreshingHealth(true);
    try {
      const ov = await getAdminOverview();
      setOverview(ov);
      showToast('System health refreshed.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to refresh system health.', true);
    } finally {
      setRefreshingHealth(false);
    }
  }

  async function handleTogglePaymentStatus(ev: AdminEventItem) {
    if (mutatingSlug) return;
    const nextStatus = ev.paymentStatus === 'draft' ? 'paid' : 'draft';
    setMutatingSlug(ev.slug);
    try {
      const updated = await adminUpdateEvent(ev.slug, { paymentStatus: nextStatus });
      setEvents((prev) =>
        prev.map((item) => (item.slug === ev.slug ? { ...item, ...updated } : item))
      );
      const ov = await getAdminOverview();
      setOverview(ov);
      showToast(
        nextStatus === 'paid'
          ? `${ev.coupleNames} activated (VIP).`
          : `${ev.coupleNames} set back to Draft.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update payment status.', true);
    } finally {
      setMutatingSlug(null);
    }
  }

  async function handleToggleUploadLock(ev: AdminEventItem) {
    if (mutatingSlug) return;
    const nextLocked = !ev.uploadsLocked;
    setMutatingSlug(ev.slug);
    try {
      const updated = await adminUpdateEvent(ev.slug, { uploadsLocked: nextLocked });
      setEvents((prev) =>
        prev.map((item) => (item.slug === ev.slug ? { ...item, ...updated } : item))
      );
      showToast(
        nextLocked
          ? `Uploads locked for ${ev.coupleNames}.`
          : `Uploads unlocked for ${ev.coupleNames}.`
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not update upload lock.', true);
    } finally {
      setMutatingSlug(null);
    }
  }

  async function handleConfirmDeleteEvent() {
    if (!deleteTarget || deleting) return;
    const target = deleteTarget;
    setDeleting(true);
    try {
      await adminDeleteEvent(target.slug);
      setEvents((prev) => prev.filter((item) => item.slug !== target.slug));
      setDeleteTarget(null);
      const [ov, usrRes] = await Promise.all([getAdminOverview(), getAdminUsers()]);
      setOverview(ov);
      setUsers(usrRes.items);
      showToast(`${target.coupleNames} deleted.`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not delete wedding gallery.', true);
    } finally {
      setDeleting(false);
    }
  }

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTab((prev) => (prev === 'weddings' ? 'couples' : 'weddings'));
    }
  }

  const filteredEvents = useMemo(() => {
    const q = eventSearch.trim().toLowerCase();
    return events.filter((ev) => {
      const status = ev.paymentStatus ?? 'paid';
      if (eventFilter !== 'all' && status !== eventFilter) return false;
      if (!q) return true;
      return (
        ev.coupleNames.toLowerCase().includes(q) ||
        ev.slug.toLowerCase().includes(q) ||
        (ev.hostEmail ?? '').toLowerCase().includes(q) ||
        (ev.hostName ?? '').toLowerCase().includes(q)
      );
    });
  }, [eventFilter, eventSearch, events]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    );
  }, [userSearch, users]);

  const roleCounts = useMemo(() => {
    let adminCount = 0;
    let coupleCount = 0;
    for (const u of users) {
      if (u.role === 'admin') adminCount += 1;
      else coupleCount += 1;
    }
    return { adminCount, coupleCount };
  }, [users]);

  const metrics = overview?.metrics;
  const health = overview?.health;

  const healthAriaLabel = health
    ? `System health: Database ${healthStatusLabel(health.db)}, Redis ${healthStatusLabel(health.redis)}, Storage ${healthStatusLabel(health.storage)}. Click to refresh.`
    : 'Refresh system health';

  return (
    <div className="min-h-screen bg-[#faf8f5]">
      {/* Editorial Charcoal Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#332e2b] bg-[#1f1c1a] text-[#faf8f5]">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <Link
              href="/admin"
              className="inline-flex min-h-[44px] items-center text-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
            >
              <WedSnapBrand size="md" tone="light" />
            </Link>
            <span className="inline-flex items-center gap-1 rounded-full border border-[#b86b52]/40 bg-[#b86b52]/20 px-2.5 py-0.5 text-xs font-semibold text-[#e6a48e]">
              <Shield className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Admin</span>
              <span className="hidden sm:inline">Platform Admin</span>
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {health && (
              <button
                type="button"
                onClick={handleRefreshHealth}
                disabled={refreshingHealth}
                aria-label={healthAriaLabel}
                title={formatHealthTooltip(health)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 text-xs font-medium text-[#faf8f5] transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
              >
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full ${healthDotClass(health.db)}`}
                    aria-hidden="true"
                  />
                  <span>DB</span>
                </span>
                <span className="text-[#b8afa6]" aria-hidden="true">
                  ·
                </span>
                <span className="hidden items-center gap-1.5 sm:inline-flex">
                  <span
                    className={`h-2 w-2 rounded-full ${healthDotClass(health.redis)}`}
                    aria-hidden="true"
                  />
                  <span>Redis</span>
                </span>
                <span className="hidden text-[#b8afa6] sm:inline" aria-hidden="true">
                  ·
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className={`h-2 w-2 rounded-full ${healthDotClass(health.storage)}`}
                    aria-hidden="true"
                  />
                  <span>Storage</span>
                </span>
                <RefreshCw
                  className={`ml-0.5 h-3.5 w-3.5 text-[#b8afa6] ${
                    refreshingHealth ? 'motion-safe:animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
            )}

            <Link
              href="/dashboard"
              aria-label="Couple View"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 text-xs font-medium text-[#faf8f5] transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:px-3.5 sm:text-sm"
            >
              <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Couple View</span>
            </Link>

            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign Out"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 text-xs font-medium text-[#faf8f5] transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:px-3.5 sm:text-sm"
            >
              <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-8 pb-24 sm:px-6 sm:py-10">
        <header className="mb-8">
          <p className="text-xs font-semibold tracking-[0.2em] text-[#9e533b] uppercase">
            WedSnap Admin
          </p>
          <h1 className="font-serif-display mt-2 text-3xl font-semibold text-[#1f1c1a] sm:text-4xl">
            Platform Overview
          </h1>
          <p className="mt-1.5 max-w-2xl text-sm text-[#665e57]">
            Monitor all wedding galleries, manage VIP activations and upload locks, and inspect
            registered couples.
          </p>
        </header>

        {dataError ? (
          <div
            role="alert"
            className="rounded-3xl border border-red-200 bg-white p-8 text-center shadow-xs"
          >
            <p className="text-base font-semibold text-[#1f1c1a]">
              Couldn&apos;t load platform data
            </p>
            <p className="mt-1 text-sm text-red-700">{dataError}</p>
            <button
              type="button"
              onClick={() => void loadAdminData()}
              className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1f1c1a] px-6 text-sm font-medium text-[#faf8f5] transition hover:bg-[#332e2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
            >
              Try Again
            </button>
          </div>
        ) : (
          <div className="space-y-8">
            {/* 4 Platform KPI Cards */}
            <section
              aria-label="Platform metrics"
              className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              {loadingData && !metrics ? (
                <div className="col-span-full flex items-center justify-center rounded-3xl border border-[#e9e2d8] bg-white py-10 shadow-xs">
                  <LogoLoader size={40} label="Loading platform metrics…" showLabel />
                </div>
              ) : (
                <>
                  <div className="rounded-3xl border border-[#e9e2d8] bg-white p-5 shadow-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#665e57] sm:text-sm">
                        Total Weddings
                      </span>
                      <Heart className="h-4 w-4 shrink-0 text-[#b86b52]" aria-hidden="true" />
                    </div>
                    <p className="font-serif-display mt-2 text-3xl font-semibold text-[#1f1c1a] tabular-nums">
                      {metrics?.totalEvents ?? 0}
                    </p>
                    <p className="mt-1.5 text-xs text-[#665e57] tabular-nums">
                      {metrics?.paidEvents ?? 0} Paid · {metrics?.draftEvents ?? 0} Draft
                    </p>
                  </div>

                  <div className="rounded-3xl border border-[#e9e2d8] bg-white p-5 shadow-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#665e57] sm:text-sm">
                        Registered Couples
                      </span>
                      <Users className="h-4 w-4 shrink-0 text-[#b86b52]" aria-hidden="true" />
                    </div>
                    <p className="font-serif-display mt-2 text-3xl font-semibold text-[#1f1c1a] tabular-nums">
                      {users.length || metrics?.totalCouples || 0}
                    </p>
                    <p className="mt-1.5 text-xs text-[#665e57] tabular-nums">
                      {roleCounts.coupleCount} Couples · {roleCounts.adminCount} Admins
                    </p>
                  </div>

                  <div className="rounded-3xl border border-[#e9e2d8] bg-white p-5 shadow-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#665e57] sm:text-sm">
                        Total Media
                      </span>
                      <ImageIcon className="h-4 w-4 shrink-0 text-[#b86b52]" aria-hidden="true" />
                    </div>
                    <p className="font-serif-display mt-2 text-3xl font-semibold text-[#1f1c1a] tabular-nums">
                      {metrics?.totalMedia ?? 0}
                    </p>
                    <p className="mt-1.5 text-xs text-[#665e57] tabular-nums">
                      {metrics?.polaroidCount ?? 0} Polaroids · {metrics?.photoboothCount ?? 0}{' '}
                      Strips · {metrics?.videoCount ?? 0} Cassettes
                    </p>
                  </div>

                  <div className="rounded-3xl border border-[#e9e2d8] bg-white p-5 shadow-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#665e57] sm:text-sm">
                        Est. Revenue (RM)
                      </span>
                      <Wallet className="h-4 w-4 shrink-0 text-[#b86b52]" aria-hidden="true" />
                    </div>
                    <p className="font-serif-display mt-2 text-3xl font-semibold text-[#1f1c1a] tabular-nums">
                      RM {(metrics?.estimatedRevenueMyr ?? 0).toLocaleString()}
                    </p>
                    <p className="mt-1.5 text-xs text-[#665e57] tabular-nums">
                      Based on {metrics?.paidEvents ?? 0} active weddings
                    </p>
                  </div>
                </>
              )}
            </section>

            {/* Segmented Tab Switcher */}
            <div className="flex justify-start">
              <div
                role="tablist"
                aria-label="Platform admin sections"
                className="inline-flex rounded-full border border-[#dfd5c8] bg-[#f3ede4] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  id="tab-weddings"
                  aria-selected={activeTab === 'weddings'}
                  aria-controls="panel-weddings"
                  onClick={() => setActiveTab('weddings')}
                  onKeyDown={handleTabKeyDown}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] ${
                    activeTab === 'weddings'
                      ? 'bg-white font-semibold text-[#1f1c1a] shadow-xs'
                      : 'text-[#665e57] hover:text-[#1f1c1a]'
                  }`}
                >
                  All Weddings
                  <span className="rounded-full bg-[#efe8de] px-2 py-0.5 text-xs font-medium text-[#1f1c1a] tabular-nums">
                    {events.length}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  id="tab-couples"
                  aria-selected={activeTab === 'couples'}
                  aria-controls="panel-couples"
                  onClick={() => setActiveTab('couples')}
                  onKeyDown={handleTabKeyDown}
                  className={`inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] ${
                    activeTab === 'couples'
                      ? 'bg-white font-semibold text-[#1f1c1a] shadow-xs'
                      : 'text-[#665e57] hover:text-[#1f1c1a]'
                  }`}
                >
                  Couples Directory
                  <span className="rounded-full bg-[#efe8de] px-2 py-0.5 text-xs font-medium text-[#1f1c1a] tabular-nums">
                    {users.length}
                  </span>
                </button>
              </div>
            </div>

            {/* Tab 1: All Weddings */}
            {activeTab === 'weddings' ? (
              <section
                id="panel-weddings"
                role="tabpanel"
                aria-labelledby="tab-weddings"
                className="space-y-4"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="relative w-full sm:max-w-sm">
                    <label htmlFor="admin-wedding-search" className="sr-only">
                      Search weddings by couple, slug, or host email
                    </label>
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#665e57]"
                      aria-hidden="true"
                    />
                    <input
                      id="admin-wedding-search"
                      type="search"
                      enterKeyHint="search"
                      placeholder="Search couple, slug, or host email…"
                      value={eventSearch}
                      onChange={(e) => setEventSearch(e.target.value)}
                      className="min-h-[44px] w-full rounded-full border border-[#e3dacd] bg-white py-2 pr-11 pl-10 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#b86b52]"
                    />
                    {eventSearch && (
                      <button
                        type="button"
                        onClick={() => setEventSearch('')}
                        aria-label="Clear wedding search"
                        className="absolute top-0 right-0 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[#665e57] hover:text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>

                  <div
                    role="group"
                    aria-label="Filter weddings by payment status"
                    className="flex items-center gap-2"
                  >
                    {(
                      [
                        { id: 'all', label: 'All' },
                        { id: 'paid', label: 'Active' },
                        { id: 'draft', label: 'Draft' },
                      ] as const
                    ).map((pill) => {
                      const active = eventFilter === pill.id;
                      return (
                        <button
                          key={pill.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setEventFilter(pill.id)}
                          className={`inline-flex min-h-[44px] items-center rounded-full px-4 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] ${
                            active
                              ? 'bg-[#1f1c1a] font-semibold text-[#faf8f5]'
                              : 'border border-[#dfd5c8] bg-white text-[#665e57] hover:text-[#1f1c1a]'
                          }`}
                        >
                          {pill.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {loadingData && events.length === 0 ? (
                  <div className="flex items-center justify-center rounded-3xl border border-[#e9e2d8] bg-white py-12">
                    <LogoLoader size={40} label="Loading events…" showLabel />
                  </div>
                ) : events.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-[#dfd5c8] bg-white px-6 py-16 text-center">
                    <Sparkles className="mx-auto h-10 w-10 text-[#b86b52]" aria-hidden="true" />
                    <h2 className="font-serif-display mt-4 text-2xl font-semibold text-[#1f1c1a]">
                      No wedding galleries yet
                    </h2>
                    <p className="mx-auto mt-2 max-w-md text-sm text-[#665e57]">
                      When couples create galleries, they will appear here for management and VIP
                      activation.
                    </p>
                  </div>
                ) : filteredEvents.length === 0 ? (
                  <div className="rounded-3xl border border-[#e9e2d8] bg-white px-6 py-12 text-center">
                    <p className="text-sm font-medium text-[#1f1c1a]">
                      No weddings match your current search or filter.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEventSearch('');
                        setEventFilter('all');
                      }}
                      className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white px-5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <>
                    {/* Desktop Table (lg+) */}
                    <div className="hidden overflow-hidden rounded-3xl border border-[#e9e2d8] bg-white shadow-xs lg:block">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-[#e9e2d8] bg-[#faf8f5] text-xs font-semibold tracking-wider text-[#665e57] uppercase">
                            <th scope="col" className="px-5 py-3.5">
                              Couple
                            </th>
                            <th scope="col" className="px-4 py-3.5">
                              Slug
                            </th>
                            <th scope="col" className="px-4 py-3.5">
                              Host
                            </th>
                            <th scope="col" className="px-4 py-3.5">
                              Status
                            </th>
                            <th scope="col" className="px-4 py-3.5">
                              Media
                            </th>
                            <th scope="col" className="px-5 py-3.5 text-right">
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f0e9df]">
                          {filteredEvents.map((ev) => {
                            const isDraft = ev.paymentStatus === 'draft';
                            const isLocked = Boolean(ev.uploadsLocked);
                            const busy = mutatingSlug === ev.slug;
                            const totalMedia =
                              ev.polaroidCount + ev.photoboothCount + ev.videoCount;

                            return (
                              <tr key={ev.id} className="transition hover:bg-[#faf8f5]/70">
                                <td className="px-5 py-4">
                                  <p className="font-semibold text-[#1f1c1a]">{ev.coupleNames}</p>
                                  <p className="mt-0.5 text-xs text-[#665e57]">{ev.eventDate}</p>
                                </td>
                                <td className="px-4 py-4">
                                  <span className="inline-flex rounded-full bg-[#f3ede4] px-2.5 py-1 font-mono text-xs text-[#1f1c1a]">
                                    /e/{ev.slug}
                                  </span>
                                </td>
                                <td className="px-4 py-4">
                                  <p className="max-w-[180px] truncate font-medium text-[#1f1c1a]">
                                    {ev.hostName || 'Unassigned'}
                                  </p>
                                  <p className="max-w-[180px] truncate text-xs text-[#665e57]">
                                    {ev.hostEmail || '—'}
                                  </p>
                                </td>
                                <td className="px-4 py-4">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {isDraft ? (
                                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#fde68a] bg-[#fef3c7] px-2.5 py-0.5 text-xs font-semibold text-[#92400e]">
                                        <span
                                          className="h-1.5 w-1.5 rounded-full bg-[#d97706]"
                                          aria-hidden="true"
                                        />
                                        Draft
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eef3ed] px-2.5 py-0.5 text-xs font-semibold text-[#3f5240]">
                                        <span
                                          className="h-1.5 w-1.5 rounded-full bg-[#6c7c6b]"
                                          aria-hidden="true"
                                        />
                                        Active
                                      </span>
                                    )}
                                    {isLocked && (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f3ede4] px-2 py-0.5 text-xs font-medium text-[#665e57]">
                                        <Lock className="h-3 w-3" aria-hidden="true" />
                                        Locked
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-4 py-4 tabular-nums">
                                  <p className="font-semibold text-[#1f1c1a]">{totalMedia}</p>
                                  <p className="text-xs text-[#665e57]">
                                    {ev.polaroidCount}P · {ev.photoboothCount}S · {ev.videoCount}V
                                  </p>
                                </td>
                                <td className="px-5 py-4">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => handleTogglePaymentStatus(ev)}
                                      aria-label={
                                        isDraft
                                          ? `Activate ${ev.coupleNames}`
                                          : `Set ${ev.coupleNames} to draft`
                                      }
                                      className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60 ${
                                        isDraft
                                          ? 'bg-[#eef3ed] text-[#3f5240] hover:bg-[#dfe9dd]'
                                          : 'border border-[#dfd5c8] bg-white text-[#1f1c1a] hover:bg-[#faf8f5]'
                                      }`}
                                    >
                                      {busy ? (
                                        <Loader2
                                          className="h-3.5 w-3.5 motion-safe:animate-spin"
                                          aria-hidden="true"
                                        />
                                      ) : (
                                        isDraft && (
                                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                        )
                                      )}
                                      {isDraft ? 'Activate' : 'Set Draft'}
                                    </button>

                                    <button
                                      type="button"
                                      disabled={busy}
                                      aria-pressed={isLocked}
                                      aria-label={
                                        isLocked
                                          ? `Unlock uploads for ${ev.coupleNames}`
                                          : `Lock uploads for ${ev.coupleNames}`
                                      }
                                      title={isLocked ? 'Unlock guest uploads' : 'Lock guest uploads'}
                                      onClick={() => handleToggleUploadLock(ev)}
                                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
                                    >
                                      {isLocked ? (
                                        <Unlock className="h-4 w-4" aria-hidden="true" />
                                      ) : (
                                        <Lock className="h-4 w-4" aria-hidden="true" />
                                      )}
                                    </button>

                                    <Link
                                      href={`/e/${ev.slug}`}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      aria-label={`View guest link for ${ev.coupleNames}`}
                                      title="View guest gallery"
                                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                                    >
                                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                                    </Link>

                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => setDeleteTarget(ev)}
                                      aria-label={`Delete ${ev.coupleNames}`}
                                      title="Delete wedding gallery"
                                      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#665e57] transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
                                    >
                                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile & Tablet Cards (< lg) */}
                    <div className="space-y-4 lg:hidden">
                      {filteredEvents.map((ev) => {
                        const isDraft = ev.paymentStatus === 'draft';
                        const isLocked = Boolean(ev.uploadsLocked);
                        const busy = mutatingSlug === ev.slug;
                        const totalMedia =
                          ev.polaroidCount + ev.photoboothCount + ev.videoCount;

                        return (
                          <article
                            key={ev.id}
                            className="rounded-3xl border border-[#e9e2d8] bg-white p-5 shadow-xs"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                {isDraft ? (
                                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#fde68a] bg-[#fef3c7] px-2.5 py-0.5 text-xs font-semibold text-[#92400e]">
                                    <span
                                      className="h-1.5 w-1.5 rounded-full bg-[#d97706]"
                                      aria-hidden="true"
                                    />
                                    Draft
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eef3ed] px-2.5 py-0.5 text-xs font-semibold text-[#3f5240]">
                                    <span
                                      className="h-1.5 w-1.5 rounded-full bg-[#6c7c6b]"
                                      aria-hidden="true"
                                    />
                                    Active
                                  </span>
                                )}
                                {isLocked && (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-[#f3ede4] px-2 py-0.5 text-xs font-medium text-[#665e57]">
                                    <Lock className="h-3 w-3" aria-hidden="true" />
                                    Locked
                                  </span>
                                )}
                              </div>

                              <span className="rounded-full bg-[#f3ede4] px-2.5 py-0.5 font-mono text-xs text-[#1f1c1a]">
                                /e/{ev.slug}
                              </span>
                            </div>

                            <h2 className="font-serif-display mt-3 text-xl font-semibold text-[#1f1c1a]">
                              {ev.coupleNames}
                            </h2>
                            <p className="mt-0.5 text-xs text-[#665e57]">{ev.eventDate}</p>

                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-[#665e57]">
                              <span className="truncate">
                                Host:{' '}
                                <strong className="font-medium text-[#1f1c1a]">
                                  {ev.hostName || 'Unassigned'}
                                </strong>
                                {ev.hostEmail ? ` (${ev.hostEmail})` : ''}
                              </span>
                              <span className="font-medium text-[#1f1c1a] tabular-nums">
                                {totalMedia} media ({ev.polaroidCount}P · {ev.photoboothCount}S ·{' '}
                                {ev.videoCount}V)
                              </span>
                            </div>

                            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#f0e9df] pt-4">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleTogglePaymentStatus(ev)}
                                aria-label={
                                  isDraft
                                    ? `Activate ${ev.coupleNames}`
                                    : `Set ${ev.coupleNames} to draft`
                                }
                                className={`inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-full px-4 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60 ${
                                  isDraft
                                    ? 'bg-[#eef3ed] text-[#3f5240] hover:bg-[#dfe9dd]'
                                    : 'border border-[#dfd5c8] bg-white text-[#1f1c1a] hover:bg-[#faf8f5]'
                                }`}
                              >
                                {busy ? (
                                  <Loader2
                                    className="h-3.5 w-3.5 motion-safe:animate-spin"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  isDraft && (
                                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  )
                                )}
                                {isDraft ? 'Activate' : 'Set Draft'}
                              </button>

                              <button
                                type="button"
                                disabled={busy}
                                aria-pressed={isLocked}
                                aria-label={
                                  isLocked
                                    ? `Unlock uploads for ${ev.coupleNames}`
                                    : `Lock uploads for ${ev.coupleNames}`
                                }
                                onClick={() => handleToggleUploadLock(ev)}
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
                              >
                                {isLocked ? (
                                  <Unlock className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <Lock className="h-4 w-4" aria-hidden="true" />
                                )}
                              </button>

                              <Link
                                href={`/e/${ev.slug}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`View guest link for ${ev.coupleNames}`}
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                              >
                                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                              </Link>

                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setDeleteTarget(ev)}
                                aria-label={`Delete ${ev.coupleNames}`}
                                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#665e57] transition hover:border-red-200 hover:bg-red-50 hover:text-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
                              >
                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </>
                )}
              </section>
            ) : (
              /* Tab 2: Couples Directory */
              <section
                id="panel-couples"
                role="tabpanel"
                aria-labelledby="tab-couples"
                className="space-y-4"
              >
                <div className="relative w-full sm:max-w-sm">
                  <label htmlFor="admin-couple-search" className="sr-only">
                    Search couple name or email
                  </label>
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#665e57]"
                    aria-hidden="true"
                  />
                  <input
                    id="admin-couple-search"
                    type="search"
                    enterKeyHint="search"
                    placeholder="Search couple name or email…"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    className="min-h-[44px] w-full rounded-full border border-[#e3dacd] bg-white py-2 pr-11 pl-10 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#b86b52]"
                  />
                  {userSearch && (
                    <button
                      type="button"
                      onClick={() => setUserSearch('')}
                      aria-label="Clear couple search"
                      className="absolute top-0 right-0 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[#665e57] hover:text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>

                {filteredUsers.length === 0 ? (
                  <div className="rounded-3xl border border-[#e9e2d8] bg-white px-6 py-12 text-center">
                    <p className="text-sm font-medium text-[#1f1c1a]">
                      {users.length === 0
                        ? 'No registered accounts yet.'
                        : 'No couples match your search.'}
                    </p>
                    {userSearch && (
                      <button
                        type="button"
                        onClick={() => setUserSearch('')}
                        className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white px-5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5]"
                      >
                        Clear search
                      </button>
                    )}
                  </div>
                ) : (
                  <>
                    {/* Desktop Table (lg+) */}
                    <div className="hidden overflow-hidden rounded-3xl border border-[#e9e2d8] bg-white shadow-xs lg:block">
                      <table className="w-full border-collapse text-left text-sm">
                        <thead>
                          <tr className="border-b border-[#e9e2d8] bg-[#faf8f5] text-xs font-semibold tracking-wider text-[#665e57] uppercase">
                            <th scope="col" className="px-5 py-3.5">
                              Name
                            </th>
                            <th scope="col" className="px-4 py-3.5">
                              Email
                            </th>
                            <th scope="col" className="px-4 py-3.5">
                              Role
                            </th>
                            <th scope="col" className="px-4 py-3.5">
                              Weddings
                            </th>
                            <th scope="col" className="px-5 py-3.5">
                              Joined
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#f0e9df]">
                          {filteredUsers.map((account) => (
                            <tr key={account.id} className="transition hover:bg-[#faf8f5]/70">
                              <td className="px-5 py-4">
                                <div className="flex items-center gap-3">
                                  <span
                                    aria-hidden="true"
                                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#efe8de] text-xs font-semibold text-[#9e533b]"
                                  >
                                    {getInitials(account.name, account.email)}
                                  </span>
                                  <span className="font-medium text-[#1f1c1a]">
                                    {account.name || 'Unnamed'}
                                  </span>
                                </div>
                              </td>
                              <td className="px-4 py-4 text-[#665e57]">{account.email}</td>
                              <td className="px-4 py-4">
                                {account.role === 'admin' ? (
                                  <span className="inline-flex rounded-full bg-[#1f1c1a] px-2.5 py-0.5 text-xs font-semibold text-[#faf8f5]">
                                    Platform Admin
                                  </span>
                                ) : (
                                  <span className="inline-flex rounded-full bg-[#f3ede4] px-2.5 py-0.5 text-xs font-medium text-[#665e57]">
                                    Couple
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-4 font-semibold text-[#1f1c1a] tabular-nums">
                                {account.eventCount}
                              </td>
                              <td className="px-5 py-4 text-[#665e57]">
                                {formatShortDate(account.createdAt)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile & Tablet Cards (< lg) */}
                    <div className="space-y-3 lg:hidden">
                      {filteredUsers.map((account) => (
                        <article
                          key={account.id}
                          className="rounded-3xl border border-[#e9e2d8] bg-white p-5 shadow-xs"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              <span
                                aria-hidden="true"
                                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#efe8de] text-xs font-semibold text-[#9e533b]"
                              >
                                {getInitials(account.name, account.email)}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate font-semibold text-[#1f1c1a]">
                                  {account.name || 'Unnamed'}
                                </p>
                                <p className="truncate text-xs text-[#665e57]">{account.email}</p>
                              </div>
                            </div>

                            {account.role === 'admin' ? (
                              <span className="shrink-0 rounded-full bg-[#1f1c1a] px-2.5 py-0.5 text-xs font-semibold text-[#faf8f5]">
                                Platform Admin
                              </span>
                            ) : (
                              <span className="shrink-0 rounded-full bg-[#f3ede4] px-2.5 py-0.5 text-xs font-medium text-[#665e57]">
                                Couple
                              </span>
                            )}
                          </div>

                          <div className="mt-3 flex items-center justify-between border-t border-[#f0e9df] pt-3 text-xs text-[#665e57]">
                            <span className="tabular-nums">
                              <strong className="font-semibold text-[#1f1c1a]">
                                {account.eventCount}
                              </strong>{' '}
                              {account.eventCount === 1 ? 'wedding' : 'weddings'}
                            </span>
                            <span>Joined {formatShortDate(account.createdAt)}</span>
                          </div>
                        </article>
                      ))}
                    </div>
                  </>
                )}
              </section>
            )}
          </div>
        )}
      </main>

      <DeleteEventDialog
        event={deleteTarget}
        deleting={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDeleteEvent}
      />

      {/* Polite Toast Notification */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex justify-end sm:right-6 sm:bottom-6"
      >
        {toast && (
          <div
            className={`pointer-events-auto rounded-full px-5 py-3 text-sm font-medium shadow-lg ${
              toast.isError
                ? 'border border-red-200 bg-red-700 text-white'
                : 'bg-[#1f1c1a] text-[#faf8f5]'
            }`}
          >
            {toast.message}
          </div>
        )}
      </div>
    </div>
  );
}

export default function PlatformAdminPage() {
  return (
    <ProtectedRoute requiredRole="admin" loadingLabel="Verifying admin session…">
      {(user) => <PlatformAdminContent user={user} />}
    </ProtectedRoute>
  );
}
