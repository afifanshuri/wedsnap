'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Aperture,
  Calendar,
  Camera,
  ChevronLeft,
  ChevronRight,
  Disc3,
  ExternalLink,
  Film,
  Loader2,
  Lock,
  MapPin,
  Palette,
  Pencil,
  Play,
  QrCode,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  Video,
  X,
} from 'lucide-react';
import type {
  HostEventSummary,
  HostUser,
  MediaKind,
  WeddingPhoto,
} from '@wedsnap/shared';
import { DashboardTopBar } from '@/components/DashboardTopBar';
import { DeleteMediaDialog } from '@/components/DeleteMediaDialog';
import { DesignStudioModal } from '@/components/DesignStudioModal';
import { LoadingPage } from '@/components/LoadingPage';
import { LogoLoader } from '@/components/LogoLoader';
import { EditWeddingDetailsModal } from '@/components/EditWeddingDetailsModal';
import { MediaPreviewDialog } from '@/components/MediaPreviewDialog';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { QrShareModal } from '@/components/QrShareModal';
import { formatTapeDuration } from '@/components/VhsTapeRackView';
import { VinylDisc } from '@/components/VinylDisc';
import {
  createChipCheckout,
  deletePhoto,
  getHostEvents,
  getPhotos,
  updateEvent,
} from '@/lib/api';

type MediaFilter = 'all' | MediaKind;

const KIND_LABELS: Record<MediaKind, string> = {
  polaroid: 'Polaroid',
  photobooth: 'Photobooth',
  video: 'Cassette',
  audio: 'Vinyl',
};

const PAGE_SIZE = 16;

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function EventCoupleDashboardContent({ host }: { host: HostUser }) {
  const params = useParams<{ slug: string }>();
  const slug = typeof params?.slug === 'string' ? params.slug : '';

  const [eventSummary, setEventSummary] = useState<HostEventSummary | null>(null);
  const [photos, setPhotos] = useState<WeddingPhoto[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pageError, setPageError] = useState<string | null>(null);

  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);

  const [lockSaving, setLockSaving] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [designOpen, setDesignOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);

  const [previewPhoto, setPreviewPhoto] = useState<WeddingPhoto | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WeddingPhoto | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Toast feedback
  const [toast, setToast] = useState<{ message: string; isError?: boolean } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const filterNavRef = useRef<HTMLDivElement | null>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const updateFilterScroll = useCallback(() => {
    const el = filterNavRef.current;
    if (!el) return;
    setCanScrollLeft(el.scrollLeft > 2);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 2);
  }, []);

  useEffect(() => {
    updateFilterScroll();
    window.addEventListener('resize', updateFilterScroll);
    return () => {
      window.removeEventListener('resize', updateFilterScroll);
    };
  }, [updateFilterScroll, loading, eventSummary]);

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

  const loadConsole = useCallback(async () => {
    if (!slug) return;
    setPageError(null);
    setLoading(true);
    try {
      const hostEvents = await getHostEvents();
      const matched = hostEvents.find((ev) => ev.slug === slug);
      if (!matched) {
        setPageError('We could not find this wedding gallery in your account.');
        return;
      }

      setEventSummary(matched);

      const photoPage = await getPhotos(slug, undefined, 24);
      setPhotos(photoPage.items);
      setNextCursor(photoPage.nextCursor);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : 'Unable to load event dashboard.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadConsole();
  }, [loadConsole]);

  const filteredPhotos = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return photos.filter((photo) => {
      const kind: MediaKind = photo.mediaKind ?? 'polaroid';
      if (mediaFilter !== 'all' && kind !== mediaFilter) return false;
      if (!query) return true;
      const guest = (photo.guestName || '').toLowerCase();
      const caption = (photo.caption || '').toLowerCase();
      return guest.includes(query) || caption.includes(query);
    });
  }, [mediaFilter, photos, searchQuery]);

  useEffect(() => {
    setCurrentPage(1);
  }, [mediaFilter, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredPhotos.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  const paginatedPhotos = useMemo(() => {
    const start = (safeCurrentPage - 1) * PAGE_SIZE;
    return filteredPhotos.slice(start, start + PAGE_SIZE);
  }, [filteredPhotos, safeCurrentPage]);

  async function handleToggleUploadLock() {
    if (!eventSummary || lockSaving) return;
    const nextLocked = !eventSummary.uploadsLocked;
    setLockSaving(true);
    setEventSummary((prev) => (prev ? { ...prev, uploadsLocked: nextLocked } : prev));

    try {
      const updated = await updateEvent(eventSummary.slug, { uploadsLocked: nextLocked });
      setEventSummary((prev) => (prev ? { ...prev, ...updated } : prev));
      showToast(
        nextLocked
          ? 'Guest uploads locked — gallery is now view-only.'
          : 'Guest uploads unlocked — guests can share memories again.'
      );
    } catch (err) {
      setEventSummary((prev) => (prev ? { ...prev, uploadsLocked: !nextLocked } : prev));
      showToast(
        err instanceof Error ? err.message : 'Could not update upload lock setting.',
        true
      );
    } finally {
      setLockSaving(false);
    }
  }

  async function handleChipUnlock() {
    if (!eventSummary || checkoutLoading) return;
    setCheckoutLoading(true);
    try {
      const res = await createChipCheckout(eventSummary.slug);
      if (res.checkoutUrl) {
        window.location.assign(res.checkoutUrl);
        return;
      }
      if (res.paymentStatus === 'paid') {
        setEventSummary((prev) => (prev ? { ...prev, paymentStatus: 'paid' } : prev));
        showToast('Gallery unlocked! Guests can now upload memories.');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start CHIP checkout.', true);
    } finally {
      setCheckoutLoading(false);
    }
  }

  async function handleLoadMore() {
    if (!eventSummary || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await getPhotos(eventSummary.slug, nextCursor, 24);
      setPhotos((prev) => {
        const existing = new Set(prev.map((p) => p.id));
        const additions = page.items.filter((p) => !existing.has(p.id));
        return [...prev, ...additions];
      });
      setNextCursor(page.nextCursor);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to load more memories.', true);
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleConfirmDelete() {
    if (!eventSummary || !deleteTarget || deleting) return;
    const target = deleteTarget;
    const kind: MediaKind = target.mediaKind ?? 'polaroid';
    setDeleting(true);

    // Optimistic removal
    const prevPhotos = photos;
    const prevSummary = eventSummary;

    setPhotos((curr) => curr.filter((p) => p.id !== target.id));
    setEventSummary((prev) => {
      if (!prev) return prev;
      const nextPolaroid = kind === 'polaroid' ? Math.max(0, prev.polaroidCount - 1) : prev.polaroidCount;
      const nextBooth = kind === 'photobooth' ? Math.max(0, prev.photoboothCount - 1) : prev.photoboothCount;
      const nextVideo = kind === 'video' ? Math.max(0, prev.videoCount - 1) : prev.videoCount;
      const nextAudio = kind === 'audio' ? Math.max(0, (prev.audioCount ?? 0) - 1) : (prev.audioCount ?? 0);
      return {
        ...prev,
        photoCount: Math.max(0, prev.photoCount - 1),
        polaroidCount: nextPolaroid,
        photoboothCount: nextBooth,
        videoCount: nextVideo,
        audioCount: nextAudio,
        countsByKind: {
          polaroid: nextPolaroid,
          photobooth: nextBooth,
          video: nextVideo,
          audio: nextAudio,
        },
      };
    });

    try {
      await deletePhoto(eventSummary.slug, target.id);
      setDeleteTarget(null);
      showToast('Memory removed from gallery.');
    } catch (err) {
      // Rollback on failure
      setPhotos(prevPhotos);
      setEventSummary(prevSummary);
      showToast(err instanceof Error ? err.message : 'Could not delete memory.', true);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return <LoadingPage label="Loading wedding workspace…" />;
  }

  const isDraft = eventSummary?.paymentStatus === 'draft';
  const isLocked = Boolean(eventSummary?.uploadsLocked);
  const totalMediaCount = eventSummary
    ? eventSummary.polaroidCount +
      eventSummary.photoboothCount +
      eventSummary.videoCount +
      (eventSummary.audioCount ?? 0)
    : 0;

  return (
    <div className="min-h-screen bg-[#faf8f5]">
      <DashboardTopBar host={host} />

      <main className="mx-auto max-w-6xl px-4 py-6 pb-20 sm:px-6 sm:py-8">
        {pageError || !eventSummary ? (
          <div
            role="alert"
            className="mt-4 rounded-3xl border border-red-200 bg-white p-8 text-center"
          >
            <p className="text-base font-semibold text-[#1f1c1a]">
              {pageError ?? 'Wedding gallery not found'}
            </p>
            <Link
              href="/dashboard"
              className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1f1c1a] px-6 text-sm font-medium text-[#faf8f5] transition hover:bg-[#332e2b]"
            >
              Back to Couple Dashboard
            </Link>
          </div>
        ) : (
          <div className="mt-2 space-y-6">
            {/* Header */}
            <header className="min-w-0">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="font-serif-display text-3xl font-semibold text-[#1f1c1a] sm:text-4xl">
                      {eventSummary.coupleNames}
                    </h1>

                    {isDraft ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#fde68a] bg-[#fef3c7] px-3 py-1 text-xs font-semibold text-[#92400e]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#d97706]" aria-hidden="true" />
                        Draft — Unlock with CHIP
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[#eef3ed] px-3 py-1 text-xs font-semibold text-[#3f5240]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#6c7c6b]" aria-hidden="true" />
                        Active
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-3.5 text-xs font-semibold whitespace-nowrap text-[#1f1c1a] shadow-2xs transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                >
                  <Pencil className="h-3.5 w-3.5 shrink-0 text-[#b86b52]" aria-hidden="true" />
                  <span className="min-[380px]:hidden">Edit Details</span>
                  <span className="hidden min-[380px]:inline">Edit Wedding Details</span>
                </button>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm text-[#665e57]">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="h-4 w-4 shrink-0 text-[#b86b52]" aria-hidden="true" />
                  <span>{eventSummary.eventDate}</span>
                </span>

                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <MapPin className="h-4 w-4 shrink-0 text-[#b86b52]" aria-hidden="true" />
                  <span
                    className={
                      eventSummary.location ? 'truncate' : 'italic text-[#8c8177]'
                    }
                  >
                    {eventSummary.location || 'Add venue / location'}
                  </span>
                </span>

                <span className="rounded-full bg-[#efe8de] px-3 py-0.5 font-mono text-xs text-[#1f1c1a]">
                  /e/{eventSummary.slug}
                </span>
              </div>

              <p
                className={`mt-2 text-sm leading-relaxed ${
                  eventSummary.welcomeMessage
                    ? 'text-[#665e57]'
                    : 'italic text-[#8c8177]'
                }`}
              >
                {eventSummary.welcomeMessage || 'Add a welcome message for your guests…'}
              </p>
            </header>

            {/* Conditional CHIP Checkout Banner */}
            {isDraft && (
              <section
                aria-label="Unlock gallery with CHIP"
                className="flex flex-col gap-4 rounded-2xl border border-[#fde68a] bg-[#fffbeb] p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
              >
                <div className="flex items-start gap-3">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#fef3c7] text-[#92400e]">
                    <Sparkles className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-sm font-semibold text-[#92400e]">
                      Your gallery is in Draft mode
                    </h2>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#78350f] sm:text-sm">
                      Unlock with CHIP to enable full guest uploads, unlimited memories, and
                      print-ready table QR sharing.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleChipUnlock}
                  disabled={checkoutLoading}
                  className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#b86b52] px-5 text-sm font-semibold whitespace-nowrap text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
                >
                  {checkoutLoading && (
                    <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
                  )}
                  {checkoutLoading ? 'Connecting to CHIP…' : 'Unlock via CHIP'}
                </button>
              </section>
            )}

            {/* 4 KPI Stat Cards */}
            <section
              aria-label="Gallery metrics"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-4"
            >
              {[
                {
                  label: 'Polaroids',
                  shortLabel: 'Polaroids',
                  value: eventSummary.polaroidCount,
                  Icon: Aperture,
                },
                {
                  label: 'Photobooth Strips',
                  shortLabel: 'Strips',
                  value: eventSummary.photoboothCount,
                  Icon: Film,
                },
                {
                  label: 'Cassette Wishes',
                  shortLabel: 'Wishes',
                  value: eventSummary.videoCount,
                  Icon: Video,
                },
                {
                  label: 'Vinyl Wishes',
                  shortLabel: 'Vinyl',
                  value: eventSummary.audioCount ?? 0,
                  Icon: Disc3,
                },
              ].map(({ label, shortLabel, value, Icon }) => (
                <div
                  key={label}
                  className="min-w-0 rounded-2xl border border-[#e9e2d8] bg-white p-3 sm:p-5"
                >
                  <div className="flex items-center justify-between gap-1 sm:gap-2">
                    <span className="min-w-0 truncate text-xs font-medium text-[#665e57] sm:text-sm">
                      <span className="sm:hidden">{shortLabel}</span>
                      <span className="hidden sm:inline">{label}</span>
                    </span>
                    <Icon className="h-4 w-4 shrink-0 text-[#b86b52]" aria-hidden="true" />
                  </div>
                  <p className="font-serif-display mt-1.5 text-2xl font-semibold text-[#1f1c1a] tabular-nums sm:mt-2 sm:text-3xl">
                    {value}
                  </p>
                </div>
              ))}
            </section>

            {/* Quick Controls Bar */}
            <section
              aria-label="Quick gallery controls"
              className="flex flex-col gap-3 rounded-2xl border border-[#e9e2d8] bg-white p-4 lg:flex-row lg:items-center lg:justify-between"
            >
              <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start">
                <button
                  type="button"
                  role="switch"
                  aria-checked={!isLocked}
                  aria-labelledby="upload-lock-label"
                  disabled={lockSaving}
                  onClick={handleToggleUploadLock}
                  className="inline-flex min-h-[44px] items-center gap-3 rounded-full pr-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
                >
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                      !isLocked ? 'bg-[#6c7c6b]' : 'bg-[#d6cdc2]'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
                        !isLocked ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </span>
                  <span id="upload-lock-label" className="text-sm font-medium text-[#1f1c1a]">
                    Guest Uploads
                  </span>
                </button>

                <span
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                    isLocked
                      ? 'bg-[#fef2f2] text-[#991b1b]'
                      : 'bg-[#eef3ed] text-[#3f5240]'
                  }`}
                >
                  {isLocked ? (
                    <>
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      Uploads Locked
                    </>
                  ) : (
                    <>
                      <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                      Uploads Open
                    </>
                  )}
                </span>
              </div>

              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
                <button
                  type="button"
                  onClick={() => setDesignOpen(true)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-3 text-xs font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:px-4 sm:text-sm"
                >
                  <Palette className="h-4 w-4 shrink-0 text-[#b86b52]" aria-hidden="true" />
                  <span className="sm:hidden">Customize</span>
                  <span className="hidden sm:inline">Customize Design</span>
                </button>

                <button
                  type="button"
                  onClick={() => setQrOpen(true)}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-3 text-xs font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:px-4 sm:text-sm"
                >
                  <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">Share QR</span>
                </button>

                <Link
                  href={`/e/${eventSummary.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="col-span-2 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[#1f1c1a] px-4 text-sm font-medium text-[#faf8f5] transition hover:bg-[#332e2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:col-span-1"
                >
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                  View Guest Link
                </Link>
              </div>
            </section>

            {/* Media Moderation */}
            <section aria-labelledby="media-moderation-heading" className="space-y-5">
              <div className="flex items-center gap-2.5">
                <h2
                  id="media-moderation-heading"
                  className="font-serif-display text-xl font-semibold text-[#1f1c1a] sm:text-2xl"
                >
                  Media Moderation
                </h2>
                <span className="rounded-full bg-[#efe8de] px-2.5 py-0.5 text-xs font-medium text-[#1f1c1a] tabular-nums">
                  {totalMediaCount}
                </span>
              </div>
              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative -mx-4 sm:mx-0">
                  <div
                    ref={filterNavRef}
                    role="group"
                    aria-label="Filter by media type"
                    onScroll={updateFilterScroll}
                    className="no-scrollbar flex flex-nowrap items-center gap-2 overflow-x-auto overscroll-x-contain pl-4 pr-6 py-1 sm:flex-wrap sm:overflow-visible sm:p-0"
                  >
                    {(
                      [
                        { id: 'all', label: `All (${totalMediaCount})` },
                        {
                          id: 'polaroid',
                          label: `Polaroids (${eventSummary.polaroidCount})`,
                          iconSrc: '/icons/polaroid-emoji.png',
                        },
                        {
                          id: 'photobooth',
                          label: `Photobooth (${eventSummary.photoboothCount})`,
                          iconSrc: '/icons/photobooth-emoji.png',
                        },
                        {
                          id: 'video',
                          label: `Cassettes (${eventSummary.videoCount})`,
                          iconSrc: '/icons/video-emoji.png',
                        },
                        {
                          id: 'audio',
                          label: `Vinyl (${eventSummary.audioCount ?? 0})`,
                          iconSrc: '/icons/vinyl-emoji.png',
                        },
                      ] as readonly {
                        id: MediaFilter;
                        label: string;
                        iconSrc?: string;
                      }[]
                    ).map((pill) => {
                      const active = mediaFilter === pill.id;
                      return (
                        <button
                          key={pill.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setMediaFilter(pill.id)}
                          className={`inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs whitespace-nowrap transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:text-sm ${
                            active
                              ? 'bg-[#1f1c1a] font-semibold text-[#faf8f5]'
                              : 'border border-[#dfd5c8] bg-white text-[#665e57] hover:text-[#1f1c1a]'
                          }`}
                        >
                          {pill.iconSrc && (
                            <img
                              src={pill.iconSrc}
                              alt=""
                              aria-hidden="true"
                              width={24}
                              height={24}
                              loading="eager"
                              decoding="async"
                              className="h-5 w-5 shrink-0 object-contain sm:h-6 sm:w-6"
                            />
                          )}
                          {pill.label}
                        </button>
                      );
                    })}
                  </div>
                  {canScrollLeft && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-[#faf8f5] to-transparent sm:hidden"
                    />
                  )}
                  {canScrollRight && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#faf8f5] to-transparent sm:hidden"
                    />
                  )}
                </div>

                <div className="relative w-full sm:w-72">
                    <label htmlFor="moderation-search" className="sr-only">
                      Search by guest name or caption
                    </label>
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#665e57]"
                      aria-hidden="true"
                    />
                    <input
                      id="moderation-search"
                      type="search"
                      enterKeyHint="search"
                      placeholder="Search guest or caption"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="min-h-[44px] w-full rounded-full border border-[#e3dacd] bg-white py-2 pr-11 pl-10 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#b86b52]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Clear search"
                        className="absolute top-0 right-0 inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[#665e57] hover:text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                {photos.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-[#dfd5c8] bg-white px-6 py-16 text-center">
                    <Camera className="mx-auto h-10 w-10 text-[#b86b52]" aria-hidden="true" />
                    <h2 className="font-serif-display mt-4 text-2xl font-semibold text-[#1f1c1a]">
                      No guest memories yet
                    </h2>
                    <p className="mx-auto mt-2 max-w-md text-sm text-[#665e57]">
                      Share your table QR code so guests can start capturing Polaroids, Photobooth
                      strips, and VHS wishes.
                    </p>
                    <button
                      type="button"
                      onClick={() => setQrOpen(true)}
                      className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 text-sm font-semibold text-white transition hover:bg-[#9e533b]"
                    >
                      <QrCode className="h-4 w-4" aria-hidden="true" />
                      Share QR
                    </button>
                  </div>
                ) : filteredPhotos.length === 0 ? (
                  <div className="rounded-3xl border border-[#e9e2d8] bg-white px-6 py-12 text-center">
                    <p className="text-sm font-medium text-[#1f1c1a]">
                      No memories match your filter.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setMediaFilter('all');
                        setSearchQuery('');
                      }}
                      className="mt-4 inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white px-5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5]"
                    >
                      Clear Filters
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                      {paginatedPhotos.map((photo) => {
                        const kind: MediaKind = photo.mediaKind ?? 'polaroid';
                        const guest = photo.guestName || 'Wedding Guest';

                        return (
                          <article
                            key={photo.id}
                            className="flex flex-col overflow-hidden rounded-xl border border-[#e9e2d8] bg-white sm:rounded-2xl"
                          >
                            <div className="relative aspect-square w-full overflow-hidden bg-[#f3ede4] sm:aspect-[4/3]">
                              {kind === 'video' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setPreviewPhoto(photo)}
                                    aria-label={`Preview video memory by ${guest}`}
                                    className="relative block h-full w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:hidden"
                                  >
                                    {photo.posterUrl ? (
                                      <img
                                        src={photo.posterUrl}
                                        alt={photo.caption || `Video memory by ${guest}`}
                                        loading="lazy"
                                        decoding="async"
                                        className="h-full w-full bg-[#1f1c1a] object-cover"
                                      />
                                    ) : (
                                      <video
                                        src={photo.url}
                                        preload="metadata"
                                        playsInline
                                        muted
                                        className="h-full w-full bg-[#1f1c1a] object-cover"
                                      />
                                    )}
                                    <span
                                      aria-hidden="true"
                                      className="pointer-events-none absolute inset-0 flex items-center justify-center"
                                    >
                                      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1f1c1a]/75 text-[#faf8f5]">
                                        <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                                      </span>
                                    </span>
                                  </button>
                                  <video
                                    src={photo.url}
                                    poster={photo.posterUrl}
                                    preload="metadata"
                                    controls
                                    playsInline
                                    className="hidden h-full w-full bg-[#1f1c1a] object-cover sm:block"
                                  />
                                </>
                              ) : kind === 'audio' ? (
                                <button
                                  type="button"
                                  onClick={() => setPreviewPhoto(photo)}
                                  aria-label={`Play vinyl voice wish by ${guest}`}
                                  className="relative flex h-full w-full items-center justify-center bg-[#f3ede4] p-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:p-3"
                                >
                                  <div className="w-[74%] max-w-[120px]">
                                    <VinylDisc
                                      guestName={guest}
                                      caption={photo.caption}
                                      durationLabel={formatTapeDuration(photo.durationMs)}
                                      compact
                                    />
                                  </div>
                                  <span
                                    aria-hidden="true"
                                    className="pointer-events-none absolute inset-0 flex items-center justify-center"
                                  >
                                    <span className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-[#1f1c1a]/75 text-[#faf8f5] shadow-md transition hover:bg-[#b86b52]">
                                      <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                                    </span>
                                  </span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setPreviewPhoto(photo)}
                                  aria-label={`Preview ${KIND_LABELS[kind].toLowerCase()} by ${guest}`}
                                  className="block h-full w-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                                >
                                  {kind === 'photobooth' ? (
                                    <img
                                      src={photo.url}
                                      alt={photo.caption || `Photobooth strip by ${guest}`}
                                      loading="lazy"
                                      decoding="async"
                                      className="h-full w-full bg-[#faf8f5] object-contain p-1 sm:p-2"
                                    />
                                  ) : (
                                    <img
                                      src={photo.url}
                                      alt={photo.caption || `Polaroid by ${guest}`}
                                      loading="lazy"
                                      decoding="async"
                                      className="h-full w-full object-cover"
                                    />
                                  )}
                                </button>
                              )}

                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute top-1 left-1 inline-flex items-center justify-center rounded-full bg-[#1f1c1a]/80 p-1 text-[#faf8f5] sm:hidden"
                              >
                                {kind === 'video' ? (
                                  <Video className="h-2.5 w-2.5" aria-hidden="true" />
                                ) : kind === 'photobooth' ? (
                                  <Film className="h-2.5 w-2.5" aria-hidden="true" />
                                ) : kind === 'audio' ? (
                                  <Disc3 className="h-2.5 w-2.5" aria-hidden="true" />
                                ) : (
                                  <Camera className="h-2.5 w-2.5" aria-hidden="true" />
                                )}
                              </span>
                              <span className="pointer-events-none absolute top-2.5 left-2.5 hidden rounded-full bg-[#1f1c1a]/80 px-2.5 py-0.5 text-[11px] font-medium text-[#faf8f5] sm:inline-flex">
                                {KIND_LABELS[kind]}
                              </span>
                            </div>

                            <div className="flex flex-1 flex-col justify-between gap-1 p-1.5 sm:gap-3 sm:p-3.5">
                              <div className="min-w-0">
                                <p className="truncate text-[10px] font-semibold text-[#1f1c1a] sm:text-sm">
                                  {guest}
                                </p>
                                {photo.caption && (
                                  <p className="mt-0.5 hidden line-clamp-2 text-xs text-[#665e57] sm:block">
                                    {photo.caption}
                                  </p>
                                )}
                              </div>

                              <div className="hidden items-center justify-between border-t border-[#f3ede4] pt-2 sm:flex">
                                <span className="text-xs text-[#665e57]">
                                  {formatShortDate(photo.createdAt)}
                                </span>

                                <button
                                  type="button"
                                  onClick={() => setDeleteTarget(photo)}
                                  aria-label={`Delete memory by ${guest}`}
                                  className="hidden min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-red-200 bg-red-50/70 text-red-700 transition hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:inline-flex"
                                >
                                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>

                    {totalPages > 1 && (
                      <nav
                        aria-label="Media moderation pagination"
                        className="mt-4 flex flex-wrap items-center justify-between gap-3 pt-2"
                      >
                        <button
                          type="button"
                          onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
                          disabled={safeCurrentPage <= 1}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-full border border-[#dfd5c8] bg-white px-4 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                          Previous
                        </button>

                        <div className="flex items-center gap-2">
                          <span className="text-xs font-medium text-[#665e57] tabular-nums sm:text-sm">
                            Page {safeCurrentPage} of {totalPages}
                          </span>
                          {totalPages <= 7 && (
                            <div className="hidden items-center gap-1 sm:flex">
                              {Array.from({ length: totalPages }, (_, index) => {
                                const pageNumber = index + 1;
                                const isCurrent = pageNumber === safeCurrentPage;
                                return (
                                  <button
                                    key={pageNumber}
                                    type="button"
                                    onClick={() => setCurrentPage(pageNumber)}
                                    aria-current={isCurrent ? 'page' : undefined}
                                    aria-label={`Page ${pageNumber}`}
                                    className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-sm tabular-nums transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] ${
                                      isCurrent
                                        ? 'bg-[#1f1c1a] font-semibold text-[#faf8f5]'
                                        : 'border border-[#dfd5c8] bg-white text-[#665e57] hover:text-[#1f1c1a]'
                                    }`}
                                  >
                                    {pageNumber}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setCurrentPage((page) => Math.min(totalPages, page + 1))}
                          disabled={safeCurrentPage >= totalPages}
                          className="inline-flex min-h-[44px] items-center justify-center gap-1 rounded-full border border-[#dfd5c8] bg-white px-4 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          Next
                          <ChevronRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </nav>
                    )}

                    {nextCursor && (
                      <div className="pt-2 text-center">
                        <button
                          type="button"
                          onClick={handleLoadMore}
                          disabled={loadingMore}
                          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#dfd5c8] bg-white px-6 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
                        >
                          {loadingMore && (
                            <LogoLoader size={18} label="Loading more memories…" />
                          )}
                          {loadingMore ? 'Loading more…' : 'Load More Memories'}
                        </button>
                      </div>
                    )}
                  </>
                )}
            </section>
          </div>
        )}
      </main>

      {toast && (
        <div
          role={toast.isError ? 'alert' : 'status'}
          aria-live={toast.isError ? 'assertive' : 'polite'}
          className={`fixed right-4 bottom-5 left-4 z-40 mx-auto max-w-md rounded-2xl border px-4 py-3 text-center text-xs font-medium shadow-xl sm:text-sm ${
            toast.isError
              ? 'border-red-200 bg-red-700 text-white'
              : 'border-[#dfd5c8] bg-[#1f1c1a] text-[#faf8f5]'
          }`}
        >
          {toast.message}
        </div>
      )}

      {eventSummary && (
        <>
          <DesignStudioModal
            open={designOpen}
            onClose={() => setDesignOpen(false)}
            event={eventSummary}
            totalCount={eventSummary.polaroidCount}
            onSaved={(updatedEvent) => {
              setEventSummary((prev) =>
                prev ? { ...prev, themeConfig: updatedEvent.themeConfig } : prev
              );
              showToast('Design saved! Your Album Cover and Photobooth Strip are now live.');
            }}
          />

          <QrShareModal
            open={qrOpen}
            onClose={() => setQrOpen(false)}
            coupleNames={eventSummary.coupleNames}
            slug={eventSummary.slug}
          />

          <EditWeddingDetailsModal
            open={editOpen}
            event={eventSummary}
            onClose={() => setEditOpen(false)}
            onSaved={(updatedEvent) => {
              setEventSummary((prev) => (prev ? { ...prev, ...updatedEvent } : prev));
              showToast('Wedding details updated.');
            }}
          />
        </>
      )}

      <MediaPreviewDialog
        photo={previewPhoto}
        onClose={() => setPreviewPhoto(null)}
        onRequestDelete={(photo) => setDeleteTarget(photo)}
      />

      <DeleteMediaDialog
        photo={deleteTarget}
        deleting={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}

export default function EventCoupleDashboardPage() {
  return (
    <ProtectedRoute loadingLabel="Loading wedding workspace…">
      {(user) => <EventCoupleDashboardContent host={user} />}
    </ProtectedRoute>
  );
}
