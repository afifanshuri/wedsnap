'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Aperture,
  BookOpen,
  Calendar,
  Camera,
  ImagePlus,
  LayoutGrid,
  MapPin,
  Palette,
  QrCode,
  Radio,
} from 'lucide-react';
import type {
  EventThemeConfig,
  MediaKind,
  PaginatedPhotosResponse,
  WeddingEvent,
  WeddingPhoto,
} from '@wedsnap/shared';
import { API_BASE_URL, getPhotos, likePhoto } from '@/lib/api';
import { DesignStudioModal } from './DesignStudioModal';
import {
  ExperienceCarousel,
  ExperienceModeSwitcher,
  isExperienceMode,
  type ExperienceMode,
} from './ExperienceCarousel';
import { PhotoLightbox } from './PhotoLightbox';
import { PhotoboothModal } from './PhotoboothModal';
import { PhotoboothWallView } from './PhotoboothWallView';
import { PolaroidCameraModal } from './PolaroidCameraModal';
import { PolaroidCard } from './PolaroidCard';
import { QrShareModal } from './QrShareModal';
import { UploadModal } from './UploadModal';
import { VhsTapeRackView } from './VhsTapeRackView';
import { VideoRecorderModal } from './VideoRecorderModal';
import { WeddingAlbumView } from './WeddingAlbumView';

interface GalleryViewProps {
  event: WeddingEvent;
  initialPhotos: PaginatedPhotosResponse;
}

type GalleryViewMode = 'album' | 'grid';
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
    return {
      polaroid: Math.max(polaroidCount, initialPhotos.totalCount - photoboothCount - videoCount),
      photobooth: photoboothCount,
      video: videoCount,
    };
  });
  const [totalCount, setTotalCount] = useState<number>(initialPhotos.totalCount);
  const [loadingMoreKind, setLoadingMoreKind] = useState<MediaKind | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);

  const [experienceMode, setExperienceMode] = useState<ExperienceMode>('polaroid');
  const [viewMode, setViewMode] = useState<GalleryViewMode>('album');
  const [albumPage, setAlbumPage] = useState(0);
  const [justStuckPhotoId, setJustStuckPhotoId] = useState<string | null>(null);
  const [stickRequestVersion, setStickRequestVersion] = useState(0);
  const [justPinnedStripId, setJustPinnedStripId] = useState<string | null>(null);
  const [justSlidTapeId, setJustSlidTapeId] = useState<string | null>(null);

  const [polaroidOpen, setPolaroidOpen] = useState(false);
  const [photoboothOpen, setPhotoboothOpen] = useState(false);
  const [videoOpen, setVideoOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [designOpen, setDesignOpen] = useState(false);
  const [themeConfig, setThemeConfig] = useState<EventThemeConfig | undefined>(
    event.themeConfig
  );
  const [designToast, setDesignToast] = useState<string | null>(null);
  const [lightboxTarget, setLightboxTarget] = useState<LightboxTarget>(null);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const viewModeRef = useRef<GalleryViewMode>(viewMode);
  const albumPageRef = useRef<number>(albumPage);
  const knownIdsRef = useRef<Set<string>>(new Set(initialPhotos.items.map((p) => p.id)));
  const stickTimerRef = useRef<number | null>(null);
  const arrivalTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const liveEvent = useMemo<WeddingEvent>(
    () => ({ ...event, themeConfig }),
    [event, themeConfig]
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

  // Hydrate per-kind collections & counts so Photobooth Wall and VHS Tape Rack are always in sync
  useEffect(() => {
    let cancelled = false;

    Promise.all([
      getPhotos(event.slug, undefined, 24, 'polaroid'),
      getPhotos(event.slug, undefined, 24, 'photobooth'),
      getPhotos(event.slug, undefined, 24, 'video'),
    ])
      .then(([polaroidPage, boothPage, videoPage]) => {
        if (cancelled) return;

        setKindCursors({
          polaroid: polaroidPage.nextCursor,
          photobooth: boothPage.nextCursor,
          video: videoPage.nextCursor,
        });
        setKindCounts({
          polaroid: polaroidPage.totalCount,
          photobooth: boothPage.totalCount,
          video: videoPage.totalCount,
        });
        setTotalCount(
          polaroidPage.totalCount + boothPage.totalCount + videoPage.totalCount
        );

        const combined = [
          ...polaroidPage.items,
          ...boothPage.items,
          ...videoPage.items,
        ];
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
      })
      .catch(() => {
        // Keep initial SSR items if background hydration fails
      });

    return () => {
      cancelled = true;
    };
  }, [event.slug]);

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

  const handleLaunchExperienceMode = useCallback(
    (mode: ExperienceMode) => {
      handleSelectExperienceMode(mode);
      if (mode === 'polaroid') {
        setPolaroidOpen(true);
        return;
      }
      if (mode === 'photobooth') {
        setPhotoboothOpen(true);
        return;
      }
      setVideoOpen(true);
    },
    [handleSelectExperienceMode]
  );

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
    viewModeRef.current = viewMode;
  }, [viewMode]);

  useEffect(() => {
    albumPageRef.current = albumPage;
  }, [albumPage]);

  useEffect(() => {
    return () => {
      if (stickTimerRef.current !== null) {
        window.clearTimeout(stickTimerRef.current);
      }
      if (arrivalTimerRef.current !== null) {
        window.clearTimeout(arrivalTimerRef.current);
      }
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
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
      setViewMode('album');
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

  const handleIncomingSsePhoto = useCallback((incoming: WeddingPhoto) => {
    if (knownIdsRef.current.has(incoming.id)) return;
    knownIdsRef.current.add(incoming.id);
    const kind = resolveMediaKind(incoming);
    setTotalCount((c) => c + 1);
    setKindCounts((prev) => ({ ...prev, [kind]: prev[kind] + 1 }));

    // Keep inner album spreads anchored while notifying guest non-jarringly
    if (kind === 'polaroid' && viewModeRef.current === 'album' && albumPageRef.current > 0) {
      setPendingAlbumPhotos((prev) =>
        prev.some((p) => p.id === incoming.id) ? prev : [incoming, ...prev]
      );
      return;
    }

    setPhotos((prev) => (prev.some((p) => p.id === incoming.id) ? prev : [incoming, ...prev]));
  }, []);

  // Flush queued SSE photos when switching to Grid or returning to Album Cover
  const handleSwitchViewMode = useCallback(
    (nextMode: GalleryViewMode) => {
      if (nextMode === 'grid') {
        flushPendingPhotos();
      }
      setViewMode(nextMode);
    },
    [flushPendingPhotos]
  );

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

    source.addEventListener('photo.liked', (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as {
          photoId: string;
          likes: number;
        };
        setPhotos((prev) =>
          prev.map((p) => (p.id === data.photoId ? { ...p, likes: data.likes } : p))
        );
        setPendingAlbumPhotos((prev) =>
          prev.map((p) => (p.id === data.photoId ? { ...p, likes: data.likes } : p))
        );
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

  async function handleLike(photoId: string) {
    // Optimistic update
    setPhotos((prev) =>
      prev.map((p) => (p.id === photoId ? { ...p, likes: p.likes + 1 } : p))
    );
    try {
      const updated = await likePhoto(event.slug, photoId);
      setPhotos((prev) =>
        prev.map((p) => (p.id === photoId ? { ...p, likes: updated.likes } : p))
      );
    } catch {
      // Revert on failure
      setPhotos((prev) =>
        prev.map((p) => (p.id === photoId ? { ...p, likes: Math.max(0, p.likes - 1) } : p))
      );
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
    uploadOpen ||
    qrOpen ||
    designOpen ||
    lightboxTarget !== null;

  const handleDesignSaved = useCallback((updatedEvent: WeddingEvent) => {
    setThemeConfig(updatedEvent.themeConfig);
    setDesignToast('Design saved! Your Album Cover and Photobooth Strip are now live.');
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setDesignToast(null);
      toastTimerRef.current = null;
    }, 4000);
  }, []);
  const isAlbumView = viewMode === 'album';

  return (
    <div className="min-h-screen bg-[#faf8f5]">
      <header className="border-b border-[#e9e2d8] bg-white/85 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4 sm:px-6">
          <Link href="/" className="font-serif-display text-xl font-semibold text-[#1f1c1a]">
            WedSnap
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <span className="hidden items-center gap-1.5 rounded-full bg-[#faf8f5] px-3 py-1.5 text-xs font-medium text-[#665e57] sm:inline-flex">
              <Radio
                className={`h-3.5 w-3.5 ${liveConnected ? 'text-[#6c7c6b]' : 'text-stone-400'}`}
                aria-hidden="true"
              />
              {liveConnected ? 'Live feed' : 'Connecting…'}
            </span>

            <button
              type="button"
              onClick={() => setDesignOpen(true)}
              aria-label="Customize Design"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-2.5 py-2 text-xs font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:px-4 sm:text-sm"
            >
              <Palette className="h-4 w-4 shrink-0 text-[#b86b52]" aria-hidden="true" />
              <span className="hidden sm:inline">Customize Design</span>
            </button>

            <button
              type="button"
              onClick={() => setQrOpen(true)}
              aria-label="Share QR"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-2.5 py-2 text-xs font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] sm:px-4 sm:text-sm"
            >
              <QrCode className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Share QR</span>
            </button>

            <button
              type="button"
              onClick={() => setPolaroidOpen(true)}
              aria-label="Take Polaroid"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[#1f1c1a] px-3.5 py-2 text-xs font-semibold text-[#faf8f5] transition hover:bg-[#332e2b] sm:px-4 sm:text-sm"
            >
              <Aperture className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Polaroid</span>
              <span className="hidden sm:inline">Take Polaroid</span>
            </button>

            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              aria-label="Upload Photos"
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[#b86b52] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-[#9e533b] sm:px-5 sm:text-sm"
            >
              <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Upload</span>
              <span className="hidden sm:inline">Upload Photos</span>
            </button>
          </div>
        </div>
      </header>

      {designToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-4 bottom-5 left-4 z-40 mx-auto max-w-md rounded-2xl border border-[#dfd5c8] bg-[#1f1c1a] px-4 py-3 text-center text-xs font-medium text-[#faf8f5] shadow-xl sm:text-sm"
        >
          {designToast}
        </div>
      )}

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <section className="mb-5 text-center sm:mb-6">
          <p className="text-xs font-semibold tracking-[0.2em] text-[#b86b52] uppercase">
            Live Wedding Keepsake Studio
          </p>
          <h1 className="font-serif-display mt-1.5 text-3xl font-semibold text-[#1f1c1a] sm:text-4xl">
            {event.coupleNames}
          </h1>

          <div className="mt-2.5 flex flex-wrap items-center justify-center gap-3.5 text-sm text-[#665e57]">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-[#b86b52]" aria-hidden="true" />
              {event.eventDate}
            </span>
            {event.location && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-[#b86b52]" aria-hidden="true" />
                {event.location}
              </span>
            )}
            <span className="rounded-full bg-[#efe8de] px-3 py-0.5 text-xs font-medium text-[#1f1c1a]">
              {totalCount} {totalCount === 1 ? 'memory' : 'memories'}
            </span>
          </div>

          {event.welcomeMessage && (
            <p className="mx-auto mt-3 max-w-2xl text-sm leading-relaxed text-[#665e57]">
              {event.welcomeMessage}
            </p>
          )}
        </section>

        <div className="mb-4 sm:mb-6">
          <ExperienceCarousel
            activeMode={experienceMode}
            onSelectMode={handleSelectExperienceMode}
            onLaunchMode={handleLaunchExperienceMode}
            counts={kindCounts}
          />
        </div>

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
          className="scroll-mt-24 pt-6 sm:pt-8"
        >
          {experienceMode === 'polaroid' ? (
            <>
              {polaroidPhotos.length > 0 && (
                <div className="mt-4 mb-6 flex justify-center pt-3">
                  <div
                    role="group"
                    aria-label="Gallery view mode"
                    className="inline-flex items-center rounded-full border border-[#dfd5c8] bg-[#f3ede4] p-1"
                  >
                    <button
                      type="button"
                      aria-pressed={viewMode === 'album'}
                      onClick={() => handleSwitchViewMode('album')}
                      className={[
                        'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-4 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                        viewMode === 'album'
                          ? 'bg-white font-semibold text-[#1f1c1a] shadow-xs'
                          : 'text-[#665e57] hover:text-[#1f1c1a]',
                      ].join(' ')}
                    >
                      <BookOpen className="h-4 w-4" aria-hidden="true" />
                      Album
                    </button>
                    <button
                      type="button"
                      aria-pressed={viewMode === 'grid'}
                      onClick={() => handleSwitchViewMode('grid')}
                      className={[
                        'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-4 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                        viewMode === 'grid'
                          ? 'bg-white font-semibold text-[#1f1c1a] shadow-xs'
                          : 'text-[#665e57] hover:text-[#1f1c1a]',
                      ].join(' ')}
                    >
                      <LayoutGrid className="h-4 w-4" aria-hidden="true" />
                      Grid
                    </button>
                  </div>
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
                      onClick={() => setPolaroidOpen(true)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#1f1c1a] px-6 py-3 text-sm font-semibold text-[#faf8f5] transition hover:bg-[#332e2b]"
                    >
                      <Aperture className="h-4 w-4" aria-hidden="true" />
                      Take First Polaroid
                    </button>
                    <button
                      type="button"
                      onClick={() => setUploadOpen(true)}
                      className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#9e533b]"
                    >
                      <ImagePlus className="h-4 w-4" aria-hidden="true" />
                      Upload Photos
                    </button>
                  </div>
                </div>
              ) : isAlbumView ? (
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
                  onLike={handleLike}
                  onOpenPolaroid={() => setPolaroidOpen(true)}
                  onPageChange={handleAlbumPageChange}
                />
              ) : (
                <>
                  <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                    {polaroidPhotos.map((photo, index) => (
                      <PolaroidCard
                        key={photo.id}
                        photo={photo}
                        variant="grid"
                        priority={index < 2}
                        onSelect={() =>
                          setLightboxTarget({ kind: 'polaroid', index })
                        }
                        onLike={handleLike}
                      />
                    ))}
                  </div>

                  {kindCursors.polaroid && (
                    <div className="mt-10 text-center">
                      <button
                        type="button"
                        onClick={() => loadMore('polaroid')}
                        disabled={loadingMoreKind === 'polaroid'}
                        className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white px-7 py-2.5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] disabled:opacity-60"
                      >
                        {loadingMoreKind === 'polaroid'
                          ? 'Loading more memories…'
                          : 'Load More Photos'}
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          ) : experienceMode === 'photobooth' ? (
            <PhotoboothWallView
              coupleNames={event.coupleNames}
              strips={photoboothPhotos}
              justPinnedId={justPinnedStripId}
              nextCursor={kindCursors.photobooth}
              loadingMore={loadingMoreKind === 'photobooth'}
              onLoadMore={() => loadMore('photobooth')}
              onSelectStrip={(index) =>
                setLightboxTarget({ kind: 'photobooth', index })
              }
              onLike={handleLike}
              onOpenBooth={() => setPhotoboothOpen(true)}
            />
          ) : (
            <VhsTapeRackView
              coupleNames={event.coupleNames}
              tapes={videoPhotos}
              justSlidId={justSlidTapeId}
              nextCursor={kindCursors.video}
              loadingMore={loadingMoreKind === 'video'}
              onLoadMore={() => loadMore('video')}
              onLike={handleLike}
              onOpenRecorder={() => setVideoOpen(true)}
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

      <DesignStudioModal
        open={designOpen}
        onClose={() => setDesignOpen(false)}
        event={liveEvent}
        totalCount={kindCounts.polaroid}
        onSaved={handleDesignSaved}
      />

      <VideoRecorderModal
        open={videoOpen}
        onClose={() => setVideoOpen(false)}
        slug={event.slug}
        coupleNames={event.coupleNames}
        onUploaded={handleVideoUploaded}
      />

      <UploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        slug={event.slug}
        onUploaded={prependUniquePhoto}
      />

      <QrShareModal
        open={qrOpen}
        onClose={() => setQrOpen(false)}
        coupleNames={event.coupleNames}
        slug={event.slug}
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
        onLike={handleLike}
      />
    </div>
  );
}
