'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Aperture,
  Calendar,
  Camera,
  ImagePlus,
  Lock,
  MapPin,
  Pause,
  Play,
  Radio,
  RefreshCw,
} from 'lucide-react';
import type {
  EventThemeConfig,
  MediaKind,
  PaginatedPhotosResponse,
  WeddingEvent,
  WeddingPhoto,
} from '@wedsnap/shared';
import { API_BASE_URL, getPhotos } from '@/lib/api';
import {
  ExperienceModeSwitcher,
  isExperienceMode,
  type ExperienceMode,
} from './ExperienceCarousel';
import { PhotoLightbox } from './PhotoLightbox';
import { PhotoboothModal } from './PhotoboothModal';
import { PhotoboothWallView } from './PhotoboothWallView';
import { PolaroidCameraModal } from './PolaroidCameraModal';
import { UploadModal } from './UploadModal';
import { VhsTapeRackView } from './VhsTapeRackView';
import { VinylRackView } from './VinylRackView';
import { VoiceRecorderModal } from './VoiceRecorderModal';
import { WedSnapBrand } from './WedSnapBrand';
import { VideoRecorderModal } from './VideoRecorderModal';
import { WeddingAlbumView } from './WeddingAlbumView';

interface GalleryViewProps {
  event: WeddingEvent;
  initialPhotos: PaginatedPhotosResponse;
}

type LightboxTarget = { kind: 'polaroid' | 'photobooth'; index: number } | null;

function resolveMediaKind(photo: WeddingPhoto): MediaKind {
  return photo.mediaKind ?? 'polaroid';
}

export function GalleryView({ event, initialPhotos }: GalleryViewProps) {
  const [photos, setPhotos] = useState<WeddingPhoto[]>(initialPhotos.items);
  const [pendingAlbumPhotos, setPendingAlbumPhotos] = useState<WeddingPhoto[]>([]);
  const [kindCursors, setKindCursors] = useState<Record<MediaKind, string | null>>({
    polaroid: initialPhotos.nextCursor,
    photobooth: null,
    video: null,
    audio: null,
  });
  const [kindCounts, setKindCounts] = useState<Record<MediaKind, number>>(() => {
    const polaroidCount = initialPhotos.items.filter(
      (p) => resolveMediaKind(p) === 'polaroid'
    ).length;
    const photoboothCount = initialPhotos.items.filter(
      (p) => resolveMediaKind(p) === 'photobooth'
    ).length;
    const videoCount = initialPhotos.items.filter(
      (p) => resolveMediaKind(p) === 'video'
    ).length;
    const audioCount = initialPhotos.items.filter(
      (p) => resolveMediaKind(p) === 'audio'
    ).length;
    return {
      polaroid: Math.max(
        polaroidCount,
        initialPhotos.totalCount - photoboothCount - videoCount - audioCount
      ),
      photobooth: photoboothCount,
      video: videoCount,
      audio: audioCount,
    };
  });
  const [totalCount, setTotalCount] = useState<number>(initialPhotos.totalCount);
  const [loadingMoreKind, setLoadingMoreKind] = useState<MediaKind | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);
  const [livePaused, setLivePaused] = useState(false);
  const [livePopoverOpen, setLivePopoverOpen] = useState(false);
  const [liveReceivedCount, setLiveReceivedCount] = useState(0);
  const [pausedSsePhotos, setPausedSsePhotos] = useState<WeddingPhoto[]>([]);
  const [refreshingFeed, setRefreshingFeed] = useState(false);
  const livePopoverId = useId();

  const [experienceMode, setExperienceMode] = useState<ExperienceMode>('polaroid');
  const [albumPage, setAlbumPage] = useState(0);
  const [justStuckPhotoId, setJustStuckPhotoId] = useState<string | null>(null);
  const [stickRequestVersion, setStickRequestVersion] = useState(0);
  const [justPinnedStripId, setJustPinnedStripId] = useState<string | null>(null);
  const [justSlidTapeId, setJustSlidTapeId] = useState<string | null>(null);
  const [justRecordedAudioId, setJustRecordedAudioId] = useState<string | null>(null);

  const [polaroidOpen, setPolaroidOpen] = useState(false);
  const [photoboothOpen, setPhotoboothOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const [vinylOpen, setVinylOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [themeConfig, setThemeConfig] = useState<EventThemeConfig | undefined>(
    event.themeConfig
  );
  const [eventMeta, setEventMeta] = useState({
    title: event.title,
    coupleNames: event.coupleNames,
    eventDate: event.eventDate,
    location: event.location,
    welcomeMessage: event.welcomeMessage,
    uploadsLocked: Boolean(event.uploadsLocked),
    paymentStatus: event.paymentStatus ?? 'paid',
  });
  const [lightboxTarget, setLightboxTarget] = useState<LightboxTarget>(null);

  const uploadsDisabled = eventMeta.uploadsLocked || eventMeta.paymentStatus === 'draft';

  const stageRef = useRef<HTMLDivElement | null>(null);
  const albumPageRef = useRef<number>(albumPage);
  const livePausedRef = useRef<boolean>(livePaused);
  const liveMenuRef = useRef<HTMLDivElement | null>(null);
  const liveButtonRef = useRef<HTMLButtonElement | null>(null);
  const knownIdsRef = useRef<Set<string>>(new Set(initialPhotos.items.map((p) => p.id)));
  const photoKindMapRef = useRef<Map<string, MediaKind>>(
    new Map(initialPhotos.items.map((p) => [p.id, resolveMediaKind(p)]))
  );
  const stickTimerRef = useRef<number | null>(null);
  const arrivalTimerRef = useRef<number | null>(null);

  const liveEvent = useMemo<WeddingEvent>(
    () => ({ ...event, ...eventMeta, themeConfig }),
    [event, eventMeta, themeConfig]
  );

  const polaroidPhotos = useMemo(
    () => photos.filter((p) => resolveMediaKind(p) === 'polaroid'),
    [photos]
  );
  const photoboothPhotos = useMemo(
    () => photos.filter((p) => resolveMediaKind(p) === 'photobooth'),
    [photos]
  );
  const videoPhotos = useMemo(
    () => photos.filter((p) => resolveMediaKind(p) === 'video'),
    [photos]
  );
  const vinylPhotos = useMemo(
    () => photos.filter((p) => resolveMediaKind(p) === 'audio'),
    [photos]
  );

  const syncPhotos = useCallback(async () => {
    const [polaroidPage, boothPage, videoPage, audioPage] = await Promise.all([
      getPhotos(event.slug, undefined, 24, 'polaroid'),
      getPhotos(event.slug, undefined, 24, 'photobooth'),
      getPhotos(event.slug, undefined, 24, 'video'),
      getPhotos(event.slug, undefined, 24, 'audio'),
    ]);

    setKindCursors({
      polaroid: polaroidPage.nextCursor,
      photobooth: boothPage.nextCursor,
      video: videoPage.nextCursor,
      audio: audioPage.nextCursor,
    });
    setKindCounts({
      polaroid: polaroidPage.totalCount,
      photobooth: boothPage.totalCount,
      video: videoPage.totalCount,
      audio: audioPage.totalCount,
    });
    setTotalCount(
      polaroidPage.totalCount +
        boothPage.totalCount +
        videoPage.totalCount +
        audioPage.totalCount
    );

    const combined = [
      ...polaroidPage.items,
      ...boothPage.items,
      ...videoPage.items,
      ...audioPage.items,
    ];
    const combinedIds = new Set(combined.map((p) => p.id));

    setPausedSsePhotos((prev) => prev.filter((p) => !combinedIds.has(p.id)));
    setPhotos((prev) => {
      const existing = new Set(prev.map((p) => p.id));
      const additions = combined.filter((p) => !existing.has(p.id));
      if (additions.length === 0) return prev;
      for (const item of additions) {
        knownIdsRef.current.add(item.id);
      }
      return [...prev, ...additions].sort(
        (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
      );
    });
  }, [event.slug]);

  // Hydrate per-kind collections & counts so Photobooth Wall and VHS Tape Rack are always in sync
  useEffect(() => {
    let cancelled = false;
    syncPhotos().catch(() => {
      if (cancelled) return;
      // Keep initial SSR items if background hydration fails
    });
    return () => {
      cancelled = true;
    };
  }, [syncPhotos]);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get('mode');
    if (isExperienceMode(param)) {
      setExperienceMode(param);
    }
  }, []);

  const handleSelectExperienceMode = useCallback((nextMode: ExperienceMode) => {
    setExperienceMode(nextMode);
    try {
      const url = new URL(window.location.href);
      if (nextMode === 'polaroid') {
        url.searchParams.delete('mode');
      } else {
        url.searchParams.set('mode', nextMode);
      }
      window.history.replaceState(null, '', url.toString());
    } catch {
      // Ignore history API restrictions
    }
  }, []);

  const scrollStageIntoView = useCallback(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    stageRef.current?.scrollIntoView({
      behavior: prefersReduced ? 'auto' : 'smooth',
      block: 'start',
    });
  }, []);

  useEffect(() => {
    albumPageRef.current = albumPage;
  }, [albumPage]);

  useEffect(() => {
    livePausedRef.current = livePaused;
  }, [livePaused]);

  useEffect(() => {
    if (!livePopoverOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setLivePopoverOpen(false);
        liveButtonRef.current?.focus();
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (liveMenuRef.current && !liveMenuRef.current.contains(e.target as Node)) {
        setLivePopoverOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('pointerdown', handlePointerDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [livePopoverOpen]);

  useEffect(() => {
    for (const p of photos) {
      photoKindMapRef.current.set(p.id, resolveMediaKind(p));
    }
    for (const p of pendingAlbumPhotos) {
      photoKindMapRef.current.set(p.id, resolveMediaKind(p));
    }
  }, [photos, pendingAlbumPhotos]);

  useEffect(() => {
    return () => {
      if (stickTimerRef.current !== null) {
        window.clearTimeout(stickTimerRef.current);
      }
      if (arrivalTimerRef.current !== null) {
        window.clearTimeout(arrivalTimerRef.current);
      }
    };
  }, []);

  const clearJustStuck = useCallback(() => {
    if (stickTimerRef.current !== null) {
      window.clearTimeout(stickTimerRef.current);
      stickTimerRef.current = null;
    }
    setJustStuckPhotoId(null);
  }, []);

  const flushPendingPhotos = useCallback(() => {
    setPendingAlbumPhotos((pending) => {
      if (pending.length === 0) return pending;
      setPhotos((prev) => {
        const existing = new Set(prev.map((p) => p.id));
        const uniquePending = pending.filter((p) => !existing.has(p.id));
        return uniquePending.length > 0 ? [...uniquePending, ...prev] : prev;
      });
      return [];
    });
  }, []);

  const prependUniquePhoto = useCallback((incoming: WeddingPhoto) => {
    if (knownIdsRef.current.has(incoming.id)) return;
    knownIdsRef.current.add(incoming.id);
    const kind = resolveMediaKind(incoming);
    setTotalCount((c) => c + 1);
    setKindCounts((prev) => ({ ...prev, [kind]: prev[kind] + 1 }));
    setPhotos((prev) => (prev.some((p) => p.id === incoming.id) ? prev : [incoming, ...prev]));
  }, []);

  const handlePolaroidUploaded = useCallback(
    (createdPhoto: WeddingPhoto) => {
      // Flush any queued SSE photos first so the newly posted Polaroid lands in Page 1, Slot 0
      flushPendingPhotos();
      prependUniquePhoto(createdPhoto);
      handleSelectExperienceMode('polaroid');
      setJustStuckPhotoId(createdPhoto.id);
      setStickRequestVersion((v) => v + 1);

      if (stickTimerRef.current !== null) {
        window.clearTimeout(stickTimerRef.current);
      }
      stickTimerRef.current = window.setTimeout(() => {
        setJustStuckPhotoId(null);
        stickTimerRef.current = null;
      }, 1400);
    },
    [flushPendingPhotos, handleSelectExperienceMode, prependUniquePhoto]
  );

  const handlePhotoboothUploaded = useCallback(
    (createdStrip: WeddingPhoto) => {
      prependUniquePhoto(createdStrip);
      handleSelectExperienceMode('photobooth');
      setJustPinnedStripId(createdStrip.id);
      scrollStageIntoView();

      if (arrivalTimerRef.current !== null) {
        window.clearTimeout(arrivalTimerRef.current);
      }
      arrivalTimerRef.current = window.setTimeout(() => {
        setJustPinnedStripId(null);
        arrivalTimerRef.current = null;
      }, 900);
    },
    [handleSelectExperienceMode, prependUniquePhoto, scrollStageIntoView]
  );

  const handleVideoUploaded = useCallback(
    (createdTape: WeddingPhoto) => {
      prependUniquePhoto(createdTape);
      handleSelectExperienceMode('video');
      setJustSlidTapeId(createdTape.id);
      scrollStageIntoView();

      if (arrivalTimerRef.current !== null) {
        window.clearTimeout(arrivalTimerRef.current);
      }
      arrivalTimerRef.current = window.setTimeout(() => {
        setJustSlidTapeId(null);
        arrivalTimerRef.current = null;
      }, 900);
    },
    [handleSelectExperienceMode, prependUniquePhoto, scrollStageIntoView]
  );

  const handleVinylUploaded = useCallback(
    (createdVinyl: WeddingPhoto) => {
      prependUniquePhoto(createdVinyl);
      handleSelectExperienceMode('vinyl');
      setJustRecordedAudioId(createdVinyl.id);
      scrollStageIntoView();

      if (arrivalTimerRef.current !== null) {
        window.clearTimeout(arrivalTimerRef.current);
      }
      arrivalTimerRef.current = window.setTimeout(() => {
        setJustRecordedAudioId(null);
        arrivalTimerRef.current = null;
      }, 900);
    },
    [handleSelectExperienceMode, prependUniquePhoto, scrollStageIntoView]
  );

  const applyIncomingPhoto = useCallback((incoming: WeddingPhoto) => {
    const kind = resolveMediaKind(incoming);
    setTotalCount((c) => c + 1);
    setKindCounts((prev) => ({ ...prev, [kind]: prev[kind] + 1 }));

    // Keep inner album spreads anchored while notifying guest non-jarringly
    if (kind === 'polaroid' && albumPageRef.current > 0) {
      setPendingAlbumPhotos((prev) =>
        prev.some((p) => p.id === incoming.id) ? prev : [incoming, ...prev]
      );
      return;
    }

    setPhotos((prev) => (prev.some((p) => p.id === incoming.id) ? prev : [incoming, ...prev]));
  }, []);

  const handleIncomingSsePhoto = useCallback(
    (incoming: WeddingPhoto) => {
      if (knownIdsRef.current.has(incoming.id)) return;
      knownIdsRef.current.add(incoming.id);
      setLiveReceivedCount((c) => c + 1);

      if (livePausedRef.current) {
        setPausedSsePhotos((prev) =>
          prev.some((p) => p.id === incoming.id) ? prev : [incoming, ...prev]
        );
        return;
      }

      applyIncomingPhoto(incoming);
    },
    [applyIncomingPhoto]
  );

  const handleToggleLivePause = useCallback(() => {
    if (livePaused) {
      setLivePaused(false);
      setPausedSsePhotos((buffered) => {
        if (buffered.length === 0) return buffered;
        for (let i = buffered.length - 1; i >= 0; i--) {
          applyIncomingPhoto(buffered[i]);
        }
        return [];
      });
      return;
    }
    setLivePaused(true);
  }, [applyIncomingPhoto, livePaused]);

  const handleRefreshFeed = useCallback(async () => {
    if (refreshingFeed) return;
    setRefreshingFeed(true);
    try {
      await syncPhotos();
    } catch {
      // Keep current feed items if manual refresh fails
    } finally {
      setRefreshingFeed(false);
    }
  }, [refreshingFeed, syncPhotos]);

  const handleAlbumPageChange = useCallback(
    (spreadIndex: number) => {
      setAlbumPage(spreadIndex);
      if (spreadIndex === 0) {
        flushPendingPhotos();
      }
    },
    [flushPendingPhotos]
  );

  // Live SSE feed for instant guest photo arrivals & likes
  useEffect(() => {
    const source = new EventSource(
      `${API_BASE_URL}/api/events/${encodeURIComponent(event.slug)}/stream`
    );

    source.addEventListener('connected', () => setLiveConnected(true));

    source.addEventListener('photo.created', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as { photo: WeddingPhoto };
        handleIncomingSsePhoto(data.photo);
      } catch {
        // Ignore malformed event
      }
    });

    source.addEventListener('photo.deleted', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as { photoId?: string };
        const deletedId = data.photoId;
        if (!deletedId) return;

        const existed = knownIdsRef.current.has(deletedId);
        const removedKind = photoKindMapRef.current.get(deletedId) ?? null;
        knownIdsRef.current.delete(deletedId);
        photoKindMapRef.current.delete(deletedId);

        setPhotos((prev) => prev.filter((p) => p.id !== deletedId));
        setPendingAlbumPhotos((prev) => prev.filter((p) => p.id !== deletedId));
        setPausedSsePhotos((prev) => prev.filter((p) => p.id !== deletedId));

        if (existed) {
          setTotalCount((c) => Math.max(0, c - 1));
          if (removedKind) {
            setKindCounts((prev) => ({
              ...prev,
              [removedKind]: Math.max(0, prev[removedKind] - 1),
            }));
          }
        }
        setLightboxTarget(null);
      } catch {
        // Ignore malformed event
      }
    });

    source.addEventListener('event.updated', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as {
          event?: Partial<WeddingEvent>;
        };
        if (!data.event) return;
        const patch = data.event;
        setEventMeta((prev) => ({
          title: patch.title ?? prev.title,
          coupleNames: patch.coupleNames ?? prev.coupleNames,
          eventDate: patch.eventDate ?? prev.eventDate,
          location: patch.location ?? prev.location,
          welcomeMessage: patch.welcomeMessage ?? prev.welcomeMessage,
          uploadsLocked:
            patch.uploadsLocked !== undefined ? Boolean(patch.uploadsLocked) : prev.uploadsLocked,
          paymentStatus: patch.paymentStatus ?? prev.paymentStatus,
        }));
      } catch {
        // Ignore malformed event
      }
    });

    source.addEventListener('event.themeUpdated', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as {
          themeConfig?: EventThemeConfig;
        };
        if (data.themeConfig) {
          setThemeConfig(data.themeConfig);
        }
      } catch {
        // Ignore malformed event
      }
    });

    source.onerror = () => setLiveConnected(false);

    return () => {
      source.close();
    };
  }, [event.slug, handleIncomingSsePhoto]);

  async function loadMore(kind: MediaKind) {
    const cursor = kindCursors[kind];
    if (!cursor || loadingMoreKind !== null) return;
    setLoadingMoreKind(kind);
    try {
      const page = await getPhotos(event.slug, cursor, 24, kind);
      setPhotos((prev) => {
        const existing = new Set(prev.map((p) => p.id));
        const nextItems = page.items.filter((p) => !existing.has(p.id));
        for (const item of nextItems) {
          knownIdsRef.current.add(item.id);
        }
        return [...prev, ...nextItems];
      });
      setKindCursors((prev) => ({ ...prev, [kind]: page.nextCursor }));
      setKindCounts((prev) => ({ ...prev, [kind]: page.totalCount }));
    } finally {
      setLoadingMoreKind(null);
    }
  }

  const lightboxCollection =
    lightboxTarget?.kind === 'photobooth' ? photoboothPhotos : polaroidPhotos;
  const activePhoto =
    lightboxTarget !== null ? lightboxCollection[lightboxTarget.index] ?? null : null;
  const anyModalOpen =
    polaroidOpen ||
    photoboothOpen ||
    videoOpen ||
    vinylOpen ||
    uploadOpen ||
    lightboxTarget !== null;

  return (
    <div className="min-h-screen bg-[#faf8f5]">
      <header className="relative z-30 border-b border-[#e9e2d8] bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-1.5 px-3 py-3 sm:gap-2 sm:px-6 sm:py-4">
          <Link
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="WedSnap landing page (opens in a new tab)"
            className="inline-flex min-h-[44px] shrink-0 items-center text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
          >
            <WedSnapBrand size="sm" />
          </Link>

          <div ref={liveMenuRef} className="relative flex items-center gap-1 min-[380px]:gap-1.5 sm:gap-2.5">
            <button
              ref={liveButtonRef}
              type="button"
              aria-expanded={livePopoverOpen}
              aria-haspopup="dialog"
              aria-controls={livePopoverId}
              onClick={() => setLivePopoverOpen((open) => !open)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#e9e2d8] bg-[#faf8f5] px-3.5 py-2 text-xs font-medium text-[#665e57] transition hover:border-[#d5c8b8] hover:text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
            >
              <Radio
                className={`h-3.5 w-3.5 ${
                  livePaused
                    ? 'text-[#b86b52]'
                    : liveConnected
                      ? 'text-[#6c7c6b]'
                      : 'text-stone-400'
                }`}
                aria-hidden="true"
              />
              <span>
                {livePaused ? 'Paused' : liveConnected ? 'Live feed' : 'Connecting…'}
              </span>
            </button>

            {livePopoverOpen && (
              <div
                id={livePopoverId}
                role="dialog"
                aria-label="Live feed status"
                className="absolute top-full right-0 z-50 mt-2 w-72 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-[#e6dacb] bg-white p-4 shadow-xl ring-1 ring-black/5"
              >
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      livePaused
                        ? 'bg-[#b86b52]'
                        : liveConnected
                          ? 'bg-[#6c7c6b]'
                          : 'bg-stone-400'
                    }`}
                  />
                  <p className="text-sm font-semibold text-[#1f1c1a]">
                    {livePaused
                      ? 'Live updates paused'
                      : liveConnected
                        ? 'Connected to live stream'
                        : 'Reconnecting…'}
                  </p>
                </div>

                <div className="mt-2 space-y-1 text-xs text-[#665e57]">
                  <p>
                    {liveReceivedCount}{' '}
                    {liveReceivedCount === 1 ? 'new memory' : 'new memories'} received live
                  </p>
                  {livePaused && (
                    <p className="font-medium text-[#9e533b]">
                      {pausedSsePhotos.length}{' '}
                      {pausedSsePhotos.length === 1 ? 'memory' : 'memories'} buffered while paused
                    </p>
                  )}
                </div>

                <div className="mt-3.5 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleToggleLivePause}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-3.5 py-2 text-xs font-semibold text-[#1f1c1a] transition hover:border-[#b86b52] hover:bg-[#f6f1ea] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                  >
                    {livePaused ? (
                      <>
                        <Play className="h-3.5 w-3.5 text-[#6c7c6b]" aria-hidden="true" />
                        Resume live updates
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5 text-[#b86b52]" aria-hidden="true" />
                        Pause live updates
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={refreshingFeed}
                    onClick={handleRefreshFeed}
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#1f1c1a] px-3.5 py-2 text-xs font-semibold text-[#faf8f5] transition hover:bg-[#332e2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${refreshingFeed ? 'animate-spin' : ''}`}
                      aria-hidden="true"
                    />
                    {refreshingFeed ? 'Refreshing…' : 'Refresh feed'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-3 sm:px-6 sm:py-7">
        <section className="relative mb-5 flex min-h-[44svh] flex-col items-center justify-center overflow-hidden rounded-3xl border border-[#e5dacb] bg-gradient-to-b from-[#fffdf9] via-[#faf5ee] to-[#f4ece0] px-6 py-10 text-center shadow-[0_12px_36px_-18px_rgba(31,28,26,0.16)] ring-1 ring-inset ring-[#e8ded0]/70 sm:mb-7 sm:min-h-[48vh] sm:px-10 sm:py-14">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(184,107,82,0.09),transparent_65%)]"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-4 left-4 h-5 w-5 border-t border-l border-[#d8c7b2]/80 sm:top-6 sm:left-6 sm:h-6 sm:w-6"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-4 right-4 h-5 w-5 border-t border-r border-[#d8c7b2]/80 sm:top-6 sm:right-6 sm:h-6 sm:w-6"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-4 left-4 h-5 w-5 border-b border-l border-[#d8c7b2]/80 sm:bottom-6 sm:left-6 sm:h-6 sm:w-6"
          />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute right-4 bottom-4 h-5 w-5 border-r border-b border-[#d8c7b2]/80 sm:right-6 sm:bottom-6 sm:h-6 sm:w-6"
          />

          <div className="relative z-10 flex max-w-2xl flex-col items-center">
            <p className="inline-flex items-center rounded-full border border-[#e6d9c9] bg-[#fffcf7]/85 px-3.5 py-1 text-[11px] font-semibold tracking-[0.22em] text-[#9e533b] uppercase shadow-xs">
              Live Wedding Keepsake Studio
            </p>
            <h1 className="font-serif-display mt-4 text-4xl leading-[1.08] font-semibold tracking-tight text-[#1f1c1a] sm:mt-5 sm:text-5xl lg:text-6xl">
              {eventMeta.coupleNames}
            </h1>

            <div
              aria-hidden="true"
              className="mt-4 flex w-full max-w-[200px] items-center justify-center gap-3 sm:mt-5"
            >
              <span className="h-px flex-1 bg-gradient-to-r from-transparent to-[#d4c2ac]" />
              <svg
                viewBox="0 0 16 16"
                className="h-3 w-3 shrink-0 text-[#b86b52]"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.25"
              >
                <path d="M8 1.5 14.5 8 8 14.5 1.5 8Z" />
                <circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none" />
              </svg>
              <span className="h-px flex-1 bg-gradient-to-l from-transparent to-[#d4c2ac]" />
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5 text-xs text-[#5d554e] sm:mt-5 sm:gap-3 sm:text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e6dacb]/80 bg-[#fffcf8]/80 px-3 py-1">
                <Calendar className="h-3.5 w-3.5 text-[#9e533b]" aria-hidden="true" />
                {eventMeta.eventDate}
              </span>
              {eventMeta.location && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e6dacb]/80 bg-[#fffcf8]/80 px-3 py-1">
                  <MapPin className="h-3.5 w-3.5 text-[#9e533b]" aria-hidden="true" />
                  {eventMeta.location}
                </span>
              )}
              <span className="inline-flex items-center rounded-full border border-[#e2d5c4] bg-[#efe8de]/90 px-3.5 py-1 text-xs font-medium text-[#1f1c1a]">
                {totalCount} {totalCount === 1 ? 'memory' : 'memories'}
              </span>
            </div>

            {eventMeta.welcomeMessage && (
              <p className="mt-4 max-w-xl text-sm leading-relaxed text-[#5d554e] sm:mt-5 sm:text-base">
                {eventMeta.welcomeMessage}
              </p>
            )}

            {uploadsDisabled && (
              <div
                role="status"
                className="mt-5 inline-flex items-center gap-2 rounded-full border border-[#dfd5c8] bg-[#f3ede4] px-4 py-2 text-xs font-medium text-[#1f1c1a] sm:text-sm"
              >
                <Lock className="h-4 w-4 shrink-0 text-[#9e533b]" aria-hidden="true" />
                <span>
                  {eventMeta.uploadsLocked
                    ? 'Guest uploads are now closed by the couple.'
                    : 'This wedding album is in preview mode while the couple prepares it.'}
                </span>
              </div>
            )}
          </div>
        </section>

        <ExperienceModeSwitcher
          activeMode={experienceMode}
          onSelectMode={handleSelectExperienceMode}
          counts={kindCounts}
        />

        <div
          id="experience-stage"
          ref={stageRef}
          role="tabpanel"
          aria-labelledby={`mode-tab-${experienceMode}`}
          className="scroll-mt-24 pt-2.5 sm:pt-5"
        >
          {experienceMode === 'polaroid' ? (
            <>
              {polaroidPhotos.length > 0 && (
                <div className="mx-auto mb-2.5 flex w-full max-w-[440px] items-center justify-between gap-2 sm:mb-4 sm:max-w-[600px] lg:max-w-6xl">
                  <div>
                    <p className="text-[10px] font-semibold tracking-[0.16em] text-[#9c563f] uppercase sm:text-[11px] sm:tracking-[0.2em]">
                      KEEPSAKE ALBUM
                    </p>
                    <h2 className="font-serif-display text-xl font-semibold text-[#1f1c1a] sm:text-2xl">
                      Polaroid Album
                    </h2>
                  </div>

                  <button
                    type="button"
                    disabled={uploadsDisabled}
                    onClick={() => setPolaroidOpen(true)}
                    className="inline-flex min-h-[48px] shrink-0 self-stretch items-center justify-center gap-1.5 rounded-2xl bg-[#b86b52] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-white shadow-sm transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:cursor-not-allowed disabled:opacity-45 sm:gap-2 sm:px-5 sm:text-sm"
                  >
                    <Aperture className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="sm:hidden">Polaroid</span>
                    <span className="hidden sm:inline">Take Polaroid</span>
                  </button>
                </div>
              )}

              {polaroidPhotos.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-[#dfd5c8] bg-white px-6 py-16 text-center">
                  <Camera className="mx-auto h-10 w-10 text-[#b86b52]" aria-hidden="true" />
                  <h2 className="font-serif-display mt-4 text-2xl font-semibold text-[#1f1c1a]">
                    Be the first to share a moment
                  </h2>
                  <p className="mx-auto mt-2 max-w-md text-sm text-[#665e57]">
                    Upload candid shots from your phone — no app download or guest account required.
                  </p>
                  <div className="mt-6 flex flex-col items-center justify-center gap-3 min-[400px]:flex-row">
                    <button
                      type="button"
                      disabled={uploadsDisabled}
                      onClick={() => setPolaroidOpen(true)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#1f1c1a] px-6 py-3 text-sm font-semibold text-[#faf8f5] transition hover:bg-[#332e2b] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Aperture className="h-4 w-4" aria-hidden="true" />
                      Take First Polaroid
                    </button>
                    <button
                      type="button"
                      disabled={uploadsDisabled}
                      onClick={() => setUploadOpen(true)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#9e533b] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      Upload Photos
                    </button>
                  </div>
                </div>
              ) : (
                <WeddingAlbumView
                  event={liveEvent}
                  photos={polaroidPhotos}
                  totalCount={kindCounts.polaroid}
                  nextCursor={kindCursors.polaroid}
                  loadingMore={loadingMoreKind === 'polaroid'}
                  pendingNewCount={pendingAlbumPhotos.length}
                  modalOpen={anyModalOpen}
                  justStuckPhotoId={justStuckPhotoId}
                  stickRequestVersion={stickRequestVersion}
                  onClearJustStuck={clearJustStuck}
                  onJumpToNewest={flushPendingPhotos}
                  onLoadMore={() => loadMore('polaroid')}
                  onSelectPhoto={(index) =>
                    setLightboxTarget({ kind: 'polaroid', index })
                  }
                  onOpenPolaroid={() => {
                    if (!uploadsDisabled) setPolaroidOpen(true);
                  }}
                  onPageChange={handleAlbumPageChange}
                />
              )}
            </>
          ) : experienceMode === 'photobooth' ? (
            <PhotoboothWallView
              coupleNames={eventMeta.coupleNames}
              strips={photoboothPhotos}
              justPinnedId={justPinnedStripId}
              nextCursor={kindCursors.photobooth}
              loadingMore={loadingMoreKind === 'photobooth'}
              onLoadMore={() => loadMore('photobooth')}
              onSelectStrip={(index) =>
                setLightboxTarget({ kind: 'photobooth', index })
              }
              onOpenBooth={() => {
                if (!uploadsDisabled) setPhotoboothOpen(true);
              }}
            />
          ) : experienceMode === 'video' ? (
            <VhsTapeRackView
              coupleNames={eventMeta.coupleNames}
              tapes={videoPhotos}
              justSlidId={justSlidTapeId}
              nextCursor={kindCursors.video}
              loadingMore={loadingMoreKind === 'video'}
              onLoadMore={() => loadMore('video')}
              onOpenRecorder={() => {
                if (!uploadsDisabled) setVideoOpen(true);
              }}
            />
          ) : (
            <VinylRackView
              coupleNames={eventMeta.coupleNames}
              records={vinylPhotos}
              justPressedId={justRecordedAudioId}
              nextCursor={kindCursors.audio}
              loadingMore={loadingMoreKind === 'audio'}
              onLoadMore={() => loadMore('audio')}
              onOpenRecorder={() => {
                if (!uploadsDisabled) setVinylOpen(true);
              }}
            />
          )}
        </div>
      </main>

      <PolaroidCameraModal
        open={polaroidOpen}
        onClose={() => setPolaroidOpen(false)}
        slug={event.slug}
        onUploaded={handlePolaroidUploaded}
        onOpenUploadModal={() => {
          setPolaroidOpen(false);
          setUploadOpen(true);
        }}
      />

      <PhotoboothModal
        open={photoboothOpen}
        onClose={() => setPhotoboothOpen(false)}
        slug={event.slug}
        coupleNames={event.coupleNames}
        eventDate={event.eventDate}
        themeConfig={themeConfig}
        onUploaded={handlePhotoboothUploaded}
      />

      <VideoRecorderModal
        open={videoOpen}
        onClose={() => setVideoOpen(false)}
        slug={event.slug}
        coupleNames={event.coupleNames}
        onUploaded={handleVideoUploaded}
      />

      <VoiceRecorderModal
        open={vinylOpen}
        onClose={() => setVinylOpen(false)}
        slug={event.slug}
        coupleNames={event.coupleNames}
        onUploaded={handleVinylUploaded}
      />

      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        slug={event.slug}
        onUploaded={prependUniquePhoto}
      />

      <PhotoLightbox
        photo={activePhoto}
        onClose={() => setLightboxTarget(null)}
        onPrev={() =>
          setLightboxTarget((curr) =>
            curr && curr.index > 0 ? { ...curr, index: curr.index - 1 } : curr
          )
        }
        onNext={() =>
          setLightboxTarget((curr) =>
            curr && curr.index < lightboxCollection.length - 1
              ? { ...curr, index: curr.index + 1 }
              : curr
          )
        }
        hasPrev={lightboxTarget !== null && lightboxTarget.index > 0}
        hasNext={
          lightboxTarget !== null &&
          lightboxTarget.index < lightboxCollection.length - 1
        }
      />
    </div>
  );
}
