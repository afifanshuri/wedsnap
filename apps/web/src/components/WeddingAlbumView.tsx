'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  Aperture,
  ArrowRight,
  BookOpen,
  Calendar,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Sparkles,
} from 'lucide-react';
import type { WeddingEvent, WeddingPhoto } from '@wedsnap/shared';
import { PolaroidCard } from './PolaroidCard';

interface WeddingAlbumViewProps {
  event: WeddingEvent;
  photos: WeddingPhoto[];
  totalCount: number;
  nextCursor: string | null;
  loadingMore: boolean;
  pendingNewCount: number;
  modalOpen: boolean;
  justStuckPhotoId?: string | null;
  stickRequestVersion?: number;
  onClearJustStuck?: () => void;
  onJumpToNewest: () => void;
  onLoadMore: () => void;
  onSelectPhoto: (index: number) => void;
  onLike: (photoId: string) => void;
  onOpenPolaroid: () => void;
  onPageChange?: (spreadIndex: number) => void;
}

interface TurnState {
  phase: 'dragging' | 'animating';
  direction: 'forward' | 'backward';
  targetSpread: number;
  progress: number;
  commit: boolean;
  durationMs: number;
}

interface DragTracker {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastTime: number;
  velocityX: number;
  locked: 'none' | 'horizontal' | 'vertical';
  direction: 'forward' | 'backward' | null;
  targetSpread: number;
  pageWidth: number;
}

const DESKTOP_TILTS = [-1.5, 1.2, 1.1, -1.4] as const;
const SSR_DEFAULT_LAYOUT = { isDesktop: true, photosPerSpread: 4 };

function getViewportLayout() {
  if (typeof window === 'undefined') {
    return SSR_DEFAULT_LAYOUT;
  }
  const width = window.innerWidth;
  if (width >= 1024) return { isDesktop: true, photosPerSpread: 4 };
  if (width >= 640) return { isDesktop: false, photosPerSpread: 2 };
  return { isDesktop: false, photosPerSpread: 1 };
}

function isInteractiveNoFlip(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('[data-no-flip="true"], a, input, textarea, select'));
}

export function WeddingAlbumView({
  event,
  photos,
  totalCount,
  nextCursor,
  loadingMore,
  pendingNewCount,
  modalOpen,
  justStuckPhotoId = null,
  stickRequestVersion = 0,
  onClearJustStuck,
  onJumpToNewest,
  onLoadMore,
  onSelectPhoto,
  onLike,
  onOpenPolaroid,
  onPageChange,
}: WeddingAlbumViewProps) {
  // Deterministic SSR initial state prevents React hydration mismatch on < 1024px viewports (BUG-5)
  const [layout, setLayout] = useState(SSR_DEFAULT_LAYOUT);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [currentSpread, setCurrentSpread] = useState(0); // 0 = Cover, 1..N = Photo spreads
  const [turn, setTurn] = useState<TurnState | null>(null);
  const [reducedFadeKey, setReducedFadeKey] = useState(0);
  const [stickAnnouncement, setStickAnnouncement] = useState('');

  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragTracker | null>(null);
  const didDragRef = useRef(false);
  const prevPerSpreadRef = useRef(SSR_DEFAULT_LAYOUT.photosPerSpread);
  const finishTimerRef = useRef<number | null>(null);
  const lastHandledStickVersionRef = useRef(0);

  const totalSpreads = Math.max(1, Math.ceil(photos.length / layout.photosPerSpread));

  // Track responsive breakpoints & preserve guest's photo anchor on resize
  useEffect(() => {
    const updateLayout = () => {
      const next = getViewportLayout();
      setLayout((prev) => {
        if (prev.isDesktop === next.isDesktop && prev.photosPerSpread === next.photosPerSpread) {
          return prev;
        }
        return next;
      });
    };

    updateLayout();
    window.addEventListener('resize', updateLayout);
    return () => window.removeEventListener('resize', updateLayout);
  }, []);

  useEffect(() => {
    const prevPerSpread = prevPerSpreadRef.current;
    if (prevPerSpread !== layout.photosPerSpread) {
      prevPerSpreadRef.current = layout.photosPerSpread;
      setCurrentSpread((prev) => {
        if (prev === 0) return 0;
        const anchorPhotoIndex = (prev - 1) * prevPerSpread;
        return Math.max(1, Math.floor(anchorPhotoIndex / layout.photosPerSpread) + 1);
      });
      setTurn(null);
    }
  }, [layout.photosPerSpread]);

  // Clamp spread if photos array shrinks
  useEffect(() => {
    setCurrentSpread((prev) => Math.min(prev, totalSpreads));
  }, [totalSpreads]);

  // Notify parent when page changes (used for non-jarring SSE handling)
  useEffect(() => {
    onPageChange?.(currentSpread);
  }, [currentSpread, onPageChange]);

  // Track prefers-reduced-motion
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setPrefersReducedMotion(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  // Clear pending animation timer on unmount
  useEffect(() => {
    return () => {
      if (finishTimerRef.current !== null) {
        window.clearTimeout(finishTimerRef.current);
      }
    };
  }, []);

  const clearFinishTimer = useCallback(() => {
    if (finishTimerRef.current !== null) {
      window.clearTimeout(finishTimerRef.current);
      finishTimerRef.current = null;
    }
  }, []);

  // Jump cleanly to Page 1 whenever a guest posts a new Polaroid to stick into the album
  useEffect(() => {
    if (stickRequestVersion <= 0 || stickRequestVersion === lastHandledStickVersionRef.current) {
      return;
    }
    lastHandledStickVersionRef.current = stickRequestVersion;
    clearFinishTimer();
    setTurn(null);
    setCurrentSpread(1);
    setStickAnnouncement('Your Polaroid has been placed on Page 1 of the wedding album.');
    if (prefersReducedMotion) {
      setReducedFadeKey((k) => k + 1);
    }
  }, [clearFinishTimer, prefersReducedMotion, stickRequestVersion]);

  useEffect(() => {
    if (!justStuckPhotoId) {
      setStickAnnouncement('');
    }
  }, [justStuckPhotoId]);

  const finalizeTurn = useCallback(
    (commit: boolean, targetSpread: number) => {
      clearFinishTimer();
      if (commit) {
        setCurrentSpread(targetSpread);
      }
      setTurn(null);
    },
    [clearFinishTimer]
  );

  const goToSpread = useCallback(
    (target: number) => {
      const clamped = Math.max(0, Math.min(totalSpreads, target));
      if (clamped === currentSpread || turn !== null) return;
      onClearJustStuck?.();

      if (prefersReducedMotion) {
        setCurrentSpread(clamped);
        setReducedFadeKey((k) => k + 1);
        return;
      }

      const direction: 'forward' | 'backward' = clamped > currentSpread ? 'forward' : 'backward';
      const durationMs = 600;

      // Mount turning leaf at progress 0, then animate to 1 on next frame
      setTurn({
        phase: 'animating',
        direction,
        targetSpread: clamped,
        progress: 0,
        commit: true,
        durationMs,
      });

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setTurn((prev) =>
            prev && prev.phase === 'animating' ? { ...prev, progress: 1 } : prev
          );
        });
      });

      clearFinishTimer();
      finishTimerRef.current = window.setTimeout(() => {
        finalizeTurn(true, clamped);
      }, durationMs + 70);
    },
    [clearFinishTimer, currentSpread, finalizeTurn, onClearJustStuck, prefersReducedMotion, totalSpreads, turn]
  );

  const handleNext = useCallback(() => {
    if (currentSpread < totalSpreads) goToSpread(currentSpread + 1);
  }, [currentSpread, goToSpread, totalSpreads]);

  const handlePrev = useCallback(() => {
    if (currentSpread > 0) goToSpread(currentSpread - 1);
  }, [currentSpread, goToSpread]);

  // Keyboard navigation (disabled when any modal/dialog is open or typing)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (modalOpen) return;
      if (document.querySelector('dialog[open]')) return;
      const active = document.activeElement;
      if (
        active instanceof HTMLElement &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.tagName === 'SELECT' ||
          active.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      } else if (e.key === 'Home' && currentSpread > 0) {
        e.preventDefault();
        goToSpread(0);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [currentSpread, goToSpread, handleNext, handlePrev, modalOpen]);

  // Pointer / Touch Drag physics
  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (turn !== null) return;
    if (isInteractiveNoFlip(e.target)) return;

    const rect = stageRef.current?.getBoundingClientRect();
    const pageWidth = rect ? (layout.isDesktop ? rect.width / 2 : rect.width) : 360;

    didDragRef.current = false;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: e.timeStamp,
      velocityX: 0,
      locked: 'none',
      direction: null,
      targetSpread: currentSpread,
      pageWidth: Math.max(180, pageWidth),
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const dt = Math.max(1, e.timeStamp - drag.lastTime);
    drag.velocityX = (e.clientX - drag.lastX) / dt;
    drag.lastX = e.clientX;
    drag.lastTime = e.timeStamp;

    if (drag.locked === 'vertical') return;

    if (drag.locked === 'none') {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
        drag.locked = 'vertical';
        return;
      }
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        const direction: 'forward' | 'backward' = dx < 0 ? 'forward' : 'backward';
        const targetSpread =
          direction === 'forward' ? currentSpread + 1 : currentSpread - 1;

        if (targetSpread < 0 || targetSpread > totalSpreads) {
          drag.locked = 'vertical';
          return;
        }

        drag.locked = 'horizontal';
        drag.direction = direction;
        drag.targetSpread = targetSpread;
        didDragRef.current = true;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if capture unavailable
        }
      } else {
        return;
      }
    }

    if (!drag.direction) return;
    const signedDelta = drag.direction === 'forward' ? -dx : dx;
    const progress = Math.max(0, Math.min(1, signedDelta / drag.pageWidth));

    if (!prefersReducedMotion) {
      setTurn({
        phase: 'dragging',
        direction: drag.direction,
        targetSpread: drag.targetSpread,
        progress,
        commit: false,
        durationMs: 0,
      });
    }
  };

  const finishDrag = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }

    if (drag.locked !== 'horizontal' || !drag.direction) return;

    const dx = e.clientX - drag.startX;
    const signedDelta = drag.direction === 'forward' ? -dx : dx;
    const progress = Math.max(0, Math.min(1, signedDelta / drag.pageWidth));
    const signedVelocity = drag.direction === 'forward' ? -drag.velocityX : drag.velocityX;
    const shouldCommit = !cancelled && (progress >= 0.25 || signedVelocity >= 0.45);

    window.setTimeout(() => {
      didDragRef.current = false;
    }, 50);

    if (shouldCommit) {
      onClearJustStuck?.();
    }

    if (prefersReducedMotion) {
      if (shouldCommit) {
        setCurrentSpread(drag.targetSpread);
        setReducedFadeKey((k) => k + 1);
      }
      return;
    }

    const durationMs = shouldCommit
      ? Math.max(220, Math.round((1 - progress) * 600))
      : 280;

    setTurn({
      phase: 'animating',
      direction: drag.direction,
      targetSpread: drag.targetSpread,
      progress: shouldCommit ? 1 : 0,
      commit: shouldCommit,
      durationMs,
    });

    clearFinishTimer();
    finishTimerRef.current = window.setTimeout(() => {
      finalizeTurn(shouldCommit, drag.targetSpread);
    }, durationMs + 70);
  };

  const handleSelectPhotoSafe = useCallback(
    (photoIndex: number) => {
      if (didDragRef.current) return;
      onSelectPhoto(photoIndex);
    },
    [onSelectPhoto]
  );

  const handleJumpClick = () => {
    clearFinishTimer();
    setTurn(null);
    onJumpToNewest();
    setCurrentSpread(1);
    if (prefersReducedMotion) {
      setReducedFadeKey((k) => k + 1);
    }
  };

  // Helpers to slice photos for a given spread (1-based)
  const getSpreadPhotos = useCallback(
    (spreadIndex: number) => {
      if (spreadIndex <= 0) return [];
      const start = (spreadIndex - 1) * layout.photosPerSpread;
      return photos.slice(start, start + layout.photosPerSpread).map((photo, offset) => ({
        photo,
        globalIndex: start + offset,
      }));
    },
    [layout.photosPerSpread, photos]
  );

  // Page status announcement & footer label
  const pageStatus = useMemo(() => {
    if (currentSpread === 0) {
      return {
        label: 'Cover',
        announcement: `Wedding album cover for ${event.coupleNames}`,
      };
    }
    if (layout.isDesktop) {
      const leftFolio = currentSpread * 2 - 1;
      const rightFolio = currentSpread * 2;
      const totalPages = totalSpreads * 2;
      return {
        label: `Pages ${leftFolio}–${rightFolio} of ${totalPages}`,
        announcement: `Showing pages ${leftFolio} and ${rightFolio} of ${totalPages}`,
      };
    }
    return {
      label: `Page ${currentSpread} of ${totalSpreads}`,
      announcement: `Showing page ${currentSpread} of ${totalSpreads}`,
    };
  }, [currentSpread, event.coupleNames, layout.isDesktop, totalSpreads]);

  // Render Embossed Wedding Book Cover
  const renderCover = (interactive: boolean) => (
    <div
      onClick={
        interactive
          ? () => {
              if (!didDragRef.current) goToSpread(1);
            }
          : undefined
      }
      className={[
        'album-cover-linen relative flex h-full w-full overflow-hidden rounded-l-md rounded-r-2xl border border-[#dfd4c4] text-center select-none',
        interactive ? 'cursor-pointer' : '',
      ].join(' ')}
    >
      {/* Left terracotta hardbound spine ridge */}
      <div
        aria-hidden="true"
        className="relative w-7 shrink-0 bg-[#9c563f] sm:w-9"
      >
        <div className="absolute inset-y-0 right-0 w-[2px] bg-gradient-to-r from-black/25 to-white/20" />
      </div>

      {/* Main embossed linen face */}
      <div className="relative flex flex-1 flex-col items-center justify-between p-5 sm:p-7">
        {/* Embossed champagne-gold inner frame */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-3.5 rounded-lg border border-[#b88a5a]/45 shadow-[inset_0_1px_0_rgba(255,253,249,0.75)] sm:inset-5"
        />

        <div className="relative z-10 mt-3 sm:mt-5">
          <p className="text-[11px] font-semibold tracking-[0.24em] text-[#9c563f] uppercase">
            Keepsake Album
          </p>
        </div>

        <div className="relative z-10 my-auto px-3">
          <h2 className="font-serif-display text-3xl font-semibold leading-tight text-[#1f1c1a] sm:text-4xl">
            {event.coupleNames}
          </h2>

          <div
            aria-hidden="true"
            className="mx-auto my-4 flex items-center justify-center gap-3 text-[#b88a5a]"
          >
            <span className="h-px w-10 bg-[#b88a5a]/50" />
            <span className="text-xs">✦</span>
            <span className="h-px w-10 bg-[#b88a5a]/50" />
          </div>

          <div className="space-y-1.5 text-sm text-[#665e57]">
            <p className="inline-flex items-center justify-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-[#b86b52]" aria-hidden="true" />
              {event.eventDate}
            </p>
            {event.location && (
              <p className="flex items-center justify-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 text-[#b86b52]" aria-hidden="true" />
                <span>{event.location}</span>
              </p>
            )}
          </div>

          {event.welcomeMessage && (
            <p className="font-serif-display mx-auto mt-4 line-clamp-2 max-w-[260px] text-xs italic leading-relaxed text-[#665e57]">
              “{event.welcomeMessage}”
            </p>
          )}

          <div className="mt-5">
            <span className="inline-flex items-center rounded-full bg-[#e9dfd2]/85 px-3.5 py-1 text-xs font-medium text-[#1f1c1a] shadow-[inset_0_1px_1px_rgba(31,28,26,0.08)]">
              {totalCount} {totalCount === 1 ? 'Memory' : 'Memories'}
            </span>
          </div>
        </div>

        <div className="relative z-10 mb-2 flex flex-col items-center gap-2 sm:mb-3">
          <button
            type="button"
            data-no-flip="true"
            onClick={(e) => {
              e.stopPropagation();
              goToSpread(1);
            }}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1f1c1a]"
          >
            Open Album
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <p className="text-[11px] text-[#7a7067]">
            Swipe left or tap cover to open
          </p>
        </div>
      </div>

      {/* Right stacked paper-block edge */}
      <div
        aria-hidden="true"
        className="album-paper-edge-right w-2 shrink-0 border-l border-[#dfd5c8]"
      />
    </div>
  );

  // Render Load More or Editorial Colophon card for the final page
  const renderEndCard = (compact: boolean) => {
    if (nextCursor) {
      return (
        <div
          className={[
            'flex flex-col items-center justify-center rounded-xl border border-dashed border-[#d8cbb9] bg-[#faf6ef]/90 text-center',
            compact ? 'px-4 py-4' : 'px-5 py-7',
          ].join(' ')}
        >
          <BookOpen className="h-5 w-5 text-[#b86b52]" aria-hidden="true" />
          <p className="font-serif-display mt-2 text-sm font-medium text-[#1f1c1a]">
            More wedding memories await
          </p>
          <button
            type="button"
            data-no-flip="true"
            disabled={loadingMore}
            onClick={(e) => {
              e.stopPropagation();
              onLoadMore();
            }}
            className="mt-3 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#9e533b] disabled:opacity-60"
          >
            {loadingMore ? 'Opening more pages…' : 'Load More Pages'}
          </button>
        </div>
      );
    }

    return (
      <div
        className={[
          'flex flex-col items-center justify-center rounded-xl border border-[#ece4d8] bg-[#faf6ef]/70 text-center',
          compact ? 'px-4 py-3.5' : 'px-5 py-6',
        ].join(' ')}
      >
        <Sparkles className="h-4 w-4 text-[#b88a5a]" aria-hidden="true" />
        <p className="font-serif-display mt-1.5 text-sm italic text-[#665e57]">
          The story continues…
        </p>
        <button
          type="button"
          data-no-flip="true"
          onClick={(e) => {
            e.stopPropagation();
            onOpenPolaroid();
          }}
          className="mt-2.5 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-4 py-2 text-xs font-semibold text-[#1f1c1a] transition hover:bg-[#f5efe6]"
        >
          <Aperture className="h-3.5 w-3.5 text-[#b86b52]" aria-hidden="true" />
          Take a Polaroid
        </button>
      </div>
    );
  };

  // Render one half of a Desktop spread ('left' or 'right')
  const renderDesktopHalf = (
    spreadIndex: number,
    side: 'left' | 'right',
    interactive: boolean
  ) => {
    const items = getSpreadPhotos(spreadIndex);
    const halfItems = side === 'left' ? items.slice(0, 2) : items.slice(2, 4);
    const folio = side === 'left' ? spreadIndex * 2 - 1 : spreadIndex * 2;
    const isFinalRightPage = side === 'right' && spreadIndex === totalSpreads;
    const tiltOffset = side === 'left' ? 0 : 2;

    return (
      <div
        className={[
          'relative flex h-full w-full flex-col justify-between bg-[var(--album-page-bg)] px-7 pt-6 pb-4',
          side === 'left'
            ? 'rounded-l-2xl border-r border-[#ece4d8]/80'
            : 'rounded-r-2xl',
        ].join(' ')}
      >
        <div className="flex flex-1 flex-col justify-center gap-5">
          {halfItems.map(({ photo, globalIndex }, slot) => (
            <div
              key={photo.id}
              className={
                slot === 0
                  ? 'mx-auto w-full max-w-[330px] -translate-x-1.5'
                  : 'mx-auto w-full max-w-[330px] translate-x-1.5'
              }
            >
              <PolaroidCard
                photo={photo}
                variant="album"
                compact
                tiltDeg={DESKTOP_TILTS[tiltOffset + slot]}
                priority={spreadIndex === 1 && globalIndex < 2}
                isJustStuck={Boolean(
                  interactive && justStuckPhotoId && photo.id === justStuckPhotoId && spreadIndex === 1
                )}
                onSelect={() => {
                  if (interactive) handleSelectPhotoSafe(globalIndex);
                }}
                onLike={onLike}
              />
            </div>
          ))}

          {isFinalRightPage && (
            <div className="mx-auto w-full max-w-[310px]">
              {renderEndCard(halfItems.length >= 2)}
            </div>
          )}
        </div>

        <div
          className={[
            'mt-2 flex items-center text-xs text-[#8a8076]',
            side === 'left' ? 'justify-start' : 'justify-end',
          ].join(' ')}
        >
          <span className="font-serif-display">{folio}</span>
        </div>
      </div>
    );
  };

  // Render a single Mobile/Tablet page (1 or 2 Polaroids)
  const renderMobilePage = (spreadIndex: number, interactive: boolean) => {
    const items = getSpreadPhotos(spreadIndex);
    const isFinalPage = spreadIndex === totalSpreads;

    return (
      <div className="relative flex h-full min-h-[430px] w-full flex-col justify-between overflow-hidden rounded-l-md rounded-r-2xl border border-[#e5dccf] bg-[var(--album-page-bg)] py-5 pr-5 pl-6">
        {/* Subtle left spine crease */}
        <div
          aria-hidden="true"
          className="album-mobile-spine pointer-events-none absolute inset-y-0 left-0 w-3.5"
        />

        <div className="my-auto flex flex-col gap-5">
          {items.map(({ photo, globalIndex }, slot) => (
            <div key={photo.id} className="mx-auto w-full max-w-[350px]">
              <PolaroidCard
                photo={photo}
                variant="album"
                compact={layout.photosPerSpread === 2}
                tiltDeg={(spreadIndex + slot) % 2 === 1 ? -1.1 : 1.1}
                priority={spreadIndex === 1 && globalIndex === 0}
                isJustStuck={Boolean(
                  interactive && justStuckPhotoId && photo.id === justStuckPhotoId && spreadIndex === 1
                )}
                onSelect={() => {
                  if (interactive) handleSelectPhotoSafe(globalIndex);
                }}
                onLike={onLike}
              />
            </div>
          ))}

          {isFinalPage && (
            <div className="mx-auto w-full max-w-[340px]">
              {renderEndCard(true)}
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-end text-xs text-[#8a8076]">
          <span className="font-serif-display">{spreadIndex}</span>
        </div>

        {/* Right stacked paper edge */}
        <div
          aria-hidden="true"
          className="album-paper-edge-right pointer-events-none absolute inset-y-0 right-0 w-1.5 border-l border-[#e7dfd3]"
        />
      </div>
    );
  };

  // Determine 3D turning leaf angle & GPU-only shadow opacities
  const angleDeg = turn
    ? turn.direction === 'forward'
      ? -turn.progress * 180
      : -180 + turn.progress * 180
    : 0;
  const curlOpacity = turn ? Math.sin(turn.progress * Math.PI) * 0.85 : 0;
  const underShadowOpacity = turn
    ? turn.direction === 'forward'
      ? (1 - turn.progress) * 0.32
      : turn.progress * 0.32
    : 0;

  const leafTransition =
    turn && turn.phase === 'animating'
      ? `transform ${turn.durationMs}ms ${
          turn.commit
            ? 'cubic-bezier(0.32, 0.72, 0.24, 1)'
            : 'cubic-bezier(0.22, 1, 0.36, 1)'
        }`
      : 'none';

  const isBookOpenDesktop =
    layout.isDesktop && (currentSpread > 0 || (turn !== null && !prefersReducedMotion));

  return (
    <section
      role="region"
      aria-label="Wedding photo album"
      className="mx-auto flex w-full max-w-5xl flex-col items-center"
    >
      {/* Screen-reader polite page & album-stick announcement */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {stickAnnouncement || pageStatus.announcement}
      </div>

      {/* Non-jarring Live SSE pill when viewing inner pages */}
      <div className="mb-4 min-h-[44px] flex items-center justify-center" aria-live="polite">
        {pendingNewCount > 0 && (
          <button
            type="button"
            onClick={handleJumpClick}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#1f1c1a] px-4 py-2 text-xs font-medium text-[#faf8f5] shadow-md transition hover:bg-[#332e2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 rounded-full bg-[#6c7c6b]"
            />
            {pendingNewCount === 1
              ? 'New photo added · Jump to Page 1'
              : `${pendingNewCount} new photos · Jump to Page 1`}
          </button>
        )}
      </div>

      {/* 3D Book Stage */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishDrag(e, false)}
        onPointerCancel={(e) => finishDrag(e, true)}
        style={{ touchAction: 'pan-y' }}
        className={[
          'album-stage relative w-full select-none',
          isBookOpenDesktop
            ? 'max-w-5xl'
            : layout.isDesktop
              ? 'max-w-[440px]'
              : layout.photosPerSpread === 2
                ? 'max-w-[540px]'
                : 'max-w-[400px]',
        ].join(' ')}
      >
        {/* DESKTOP VIEW (>= 1024px) */}
        {layout.isDesktop ? (
          currentSpread === 0 && !turn ? (
            <div
              key={prefersReducedMotion ? `cover-${reducedFadeKey}` : 'cover'}
              className={[
                'album-book-shadow aspect-[3/4] max-h-[620px] w-full rounded-l-md rounded-r-2xl',
                prefersReducedMotion ? 'album-reduced-fade' : '',
              ].join(' ')}
            >
              {renderCover(true)}
            </div>
          ) : (
            <div
              key={prefersReducedMotion ? `spread-${currentSpread}-${reducedFadeKey}` : 'spread'}
              className={[
                'album-book-shadow relative grid min-h-[600px] w-full grid-cols-2 rounded-2xl border border-[#e2d8ca] bg-[var(--album-page-bg)]',
                prefersReducedMotion ? 'album-reduced-fade' : '',
              ].join(' ')}
            >
              {/* Outer left & right stacked paper edges */}
              <div
                aria-hidden="true"
                className="album-paper-edge-left pointer-events-none absolute inset-y-2 -left-1.5 z-0 w-1.5 rounded-l-md border border-r-0 border-[#dfd5c8]"
              />
              <div
                aria-hidden="true"
                className="album-paper-edge-right pointer-events-none absolute inset-y-2 -right-1.5 z-0 w-1.5 rounded-r-md border border-l-0 border-[#dfd5c8]"
              />

              {/* Underlying Left Page */}
              <div className="relative z-10 h-full">
                {turn ? (
                  turn.direction === 'forward' ? (
                    currentSpread === 0 ? (
                      <div className="h-full w-full rounded-l-2xl bg-[#f4eee5]/60" />
                    ) : (
                      renderDesktopHalf(currentSpread, 'left', false)
                    )
                  ) : turn.targetSpread === 0 ? (
                    <div className="h-full w-full rounded-l-2xl bg-[#f4eee5]/60" />
                  ) : (
                    renderDesktopHalf(turn.targetSpread, 'left', false)
                  )
                ) : (
                  renderDesktopHalf(currentSpread, 'left', true)
                )}
              </div>

              {/* Underlying Right Page */}
              <div className="relative z-10 h-full">
                {turn ? (
                  turn.direction === 'forward' ? (
                    renderDesktopHalf(turn.targetSpread, 'right', false)
                  ) : (
                    renderDesktopHalf(currentSpread, 'right', false)
                  )
                ) : (
                  renderDesktopHalf(currentSpread, 'right', true)
                )}

                {/* Underlying right-page cast shadow during turn */}
                {turn && (
                  <div
                    aria-hidden="true"
                    style={{ opacity: underShadowOpacity }}
                    className="pointer-events-none absolute inset-0 z-20 rounded-r-2xl bg-[#1f1c1a]"
                  />
                )}
              </div>

              {/* Center Spine Crease */}
              <div
                aria-hidden="true"
                className="album-spine-crease pointer-events-none absolute inset-y-0 left-1/2 z-20 w-12 -translate-x-1/2"
              />

              {/* Outer Edge Click Hotzones (when idle) */}
              {!turn && (
                <>
                  <button
                    type="button"
                    data-no-flip="true"
                    onClick={handlePrev}
                    aria-label="Turn to previous pages"
                    className="group absolute inset-y-6 left-0 z-30 w-12 cursor-pointer rounded-l-2xl bg-transparent transition hover:bg-gradient-to-r hover:from-[#1f1c1a]/[0.04] hover:to-transparent focus-visible:outline-2 focus-visible:outline-[#b86b52]"
                  >
                    <span className="sr-only">Previous pages</span>
                  </button>
                  {currentSpread < totalSpreads && (
                    <button
                      type="button"
                      data-no-flip="true"
                      onClick={handleNext}
                      aria-label="Turn to next pages"
                      className="group absolute inset-y-6 right-0 z-30 w-12 cursor-pointer rounded-r-2xl bg-transparent transition hover:bg-gradient-to-l hover:from-[#1f1c1a]/[0.04] hover:to-transparent focus-visible:outline-2 focus-visible:outline-[#b86b52]"
                    >
                      <span className="sr-only">Next pages</span>
                    </button>
                  )}
                </>
              )}

              {/* 3D Turning Leaf (Desktop right half rotating around center spine) */}
              {turn && !prefersReducedMotion && (
                <div
                  onTransitionEnd={(e) => {
                    if (e.propertyName === 'transform' && turn.phase === 'animating') {
                      finalizeTurn(turn.commit, turn.targetSpread);
                    }
                  }}
                  style={{
                    transform: `rotateY(${angleDeg}deg)`,
                    transition: leafTransition,
                  }}
                  className="album-leaf album-leaf-active pointer-events-none absolute inset-y-0 right-0 z-30 w-1/2"
                >
                  {/* Front face (visible 0deg -> -90deg) */}
                  <div className="album-leaf-face absolute inset-0 overflow-hidden rounded-r-2xl">
                    {turn.direction === 'forward'
                      ? currentSpread === 0
                        ? renderCover(false)
                        : renderDesktopHalf(currentSpread, 'right', false)
                      : turn.targetSpread === 0
                        ? renderCover(false)
                        : renderDesktopHalf(turn.targetSpread, 'right', false)}
                    <div
                      aria-hidden="true"
                      style={{ opacity: curlOpacity }}
                      className="album-curl-shade pointer-events-none absolute inset-0"
                    />
                  </div>

                  {/* Back face (visible -90deg -> -180deg) */}
                  <div className="album-leaf-face album-leaf-back absolute inset-0 overflow-hidden rounded-l-2xl">
                    {turn.direction === 'forward'
                      ? renderDesktopHalf(turn.targetSpread, 'left', false)
                      : renderDesktopHalf(currentSpread, 'left', false)}
                    <div
                      aria-hidden="true"
                      style={{ opacity: curlOpacity }}
                      className="album-curl-shade pointer-events-none absolute inset-0"
                    />
                  </div>
                </div>
              )}
            </div>
          )
        ) : (
          /* MOBILE / TABLET SINGLE-PAGE VIEW (< 1024px) */
          <div
            key={prefersReducedMotion ? `mobile-${currentSpread}-${reducedFadeKey}` : 'mobile'}
            className={[
              'album-book-shadow relative w-full rounded-l-md rounded-r-2xl',
              currentSpread === 0 && !turn ? 'aspect-[3/4] max-h-[72dvh]' : '',
              prefersReducedMotion ? 'album-reduced-fade' : '',
            ].join(' ')}
          >
            {/* Base Page */}
            <div className="relative z-10 h-full w-full">
              {turn ? (
                turn.direction === 'forward' ? (
                  renderMobilePage(turn.targetSpread, false)
                ) : (
                  renderMobilePage(currentSpread, false)
                )
              ) : currentSpread === 0 ? (
                renderCover(true)
              ) : (
                renderMobilePage(currentSpread, true)
              )}

              {turn && (
                <div
                  aria-hidden="true"
                  style={{ opacity: underShadowOpacity }}
                  className="pointer-events-none absolute inset-0 z-20 rounded-r-2xl bg-[#1f1c1a]"
                />
              )}
            </div>

            {/* 3D Turning Leaf (Mobile single-page leaf rotating around left spine) */}
            {turn && !prefersReducedMotion && (
              <div
                onTransitionEnd={(e) => {
                  if (e.propertyName === 'transform' && turn.phase === 'animating') {
                    finalizeTurn(turn.commit, turn.targetSpread);
                  }
                }}
                style={{
                  transform: `rotateY(${angleDeg}deg)`,
                  transition: leafTransition,
                }}
                className="album-leaf album-leaf-active pointer-events-none absolute inset-0 z-30"
              >
                {/* Front face */}
                <div className="album-leaf-face absolute inset-0 overflow-hidden rounded-r-2xl">
                  {turn.direction === 'forward'
                    ? currentSpread === 0
                      ? renderCover(false)
                      : renderMobilePage(currentSpread, false)
                    : turn.targetSpread === 0
                      ? renderCover(false)
                      : renderMobilePage(turn.targetSpread, false)}
                  <div
                    aria-hidden="true"
                    style={{ opacity: curlOpacity }}
                    className="album-curl-shade pointer-events-none absolute inset-0"
                  />
                </div>

                {/* Back face (warm archival paper underside) */}
                <div className="album-leaf-face album-leaf-back absolute inset-0 rounded-l-2xl border border-[#e5dccf] bg-[#f4eee4]">
                  <div
                    aria-hidden="true"
                    style={{ opacity: curlOpacity }}
                    className="album-curl-shade pointer-events-none absolute inset-0"
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Album Navigation Bar */}
      <nav
        aria-label="Album page navigation"
        className="mt-6 flex flex-wrap items-center justify-center gap-3"
      >
        <button
          type="button"
          data-no-flip="true"
          onClick={handlePrev}
          disabled={currentSpread === 0 || turn !== null}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-4 py-2 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#f5efe6] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          <span>Previous</span>
        </button>

        <div className="flex items-center gap-2 px-2 text-sm text-[#665e57]">
          <span className="font-serif-display font-medium text-[#1f1c1a]">
            {pageStatus.label}
          </span>
          {currentSpread > 0 && (
            <button
              type="button"
              data-no-flip="true"
              onClick={() => goToSpread(0)}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full px-3 text-xs font-medium text-[#9c563f] underline-offset-2 transition hover:bg-[#f3ede4] hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
            >
              Cover
            </button>
          )}
        </div>

        <button
          type="button"
          data-no-flip="true"
          onClick={handleNext}
          disabled={currentSpread >= totalSpreads || turn !== null}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-4 py-2 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#f5efe6] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <span>{currentSpread === 0 ? 'Open' : 'Next'}</span>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </nav>
    </section>
  );
}
