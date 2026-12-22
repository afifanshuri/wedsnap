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
  ChevronLeft,
  ChevronRight,
  Disc3,
  Mic,
  Play,
} from 'lucide-react';
import type { WeddingPhoto } from '@wedsnap/shared';
import { LogoLoader } from '@/components/LogoLoader';
import { formatTapeDuration } from './VhsTapeRackView';
import { VinylDisc } from './VinylDisc';
import { VinylPlayerModal } from './VinylPlayerModal';

export { VinylDisc };

interface VinylRackViewProps {
  coupleNames: string;
  records: WeddingPhoto[];
  justPressedId: string | null;
  nextCursor: string | null;
  loadingMore: boolean;
  onLoadMore: () => void;
  onOpenRecorder: () => void;
}

type CarouselTier = 'desktop' | 'tablet' | 'mobile';

interface CarouselViewport {
  tier: CarouselTier;
  discSize: number;
  stageMinHeight: number;
  neighborShiftPct: number;
}

interface CarouselDragState {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastTime: number;
  velocityX: number;
  locked: 'none' | 'horizontal' | 'vertical';
}

const SSR_CAROUSEL_VIEWPORT: CarouselViewport = {
  tier: 'desktop',
  discSize: 256,
  stageMinHeight: 300,
  neighborShiftPct: 62,
};

const FLAT_LAYER_TRANSITION =
  'transform 420ms cubic-bezier(0.22, 1, 0.36, 1), opacity 340ms cubic-bezier(0.22, 1, 0.36, 1)';

function getCarouselViewport(): CarouselViewport {
  if (typeof window === 'undefined') return SSR_CAROUSEL_VIEWPORT;
  const width = window.innerWidth;
  if (width >= 1024) return SSR_CAROUSEL_VIEWPORT;
  if (width >= 640) {
    return {
      tier: 'tablet',
      discSize: 224,
      stageMinHeight: 268,
      neighborShiftPct: 60,
    };
  }
  return {
    tier: 'mobile',
    discSize: 192,
    stageMinHeight: 236,
    neighborShiftPct: 54,
  };
}

function positiveMod(n: number, m: number): number {
  if (m <= 0) return 0;
  return ((n % m) + m) % m;
}

function shortestCircularOffset(index: number, active: number, total: number): number {
  if (total <= 1) return 0;
  if (total === 2) return index === active ? 0 : 1;
  let diff = (((index - active) % total) + total) % total;
  if (diff > total / 2) diff -= total;
  return diff;
}

export function VinylRackView({
  coupleNames,
  records,
  justPressedId,
  nextCursor,
  loadingMore,
  onLoadMore,
  onOpenRecorder,
}: VinylRackViewProps) {
  const dragRef = useRef<CarouselDragState | null>(null);
  const didDragRef = useRef(false);

  const [viewport, setViewport] = useState<CarouselViewport>(SSR_CAROUSEL_VIEWPORT);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [frontIndex, setFrontIndex] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [reducedFadeKey, setReducedFadeKey] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const recordCount = records.length;
  const safeFrontIndex = recordCount > 0 ? positiveMod(frontIndex, recordCount) : 0;
  const frontRecord = recordCount > 0 ? records[safeFrontIndex] ?? null : null;

  useEffect(() => {
    const syncViewport = () => {
      const next = getCarouselViewport();
      setViewport((prev) => (prev.tier === next.tier ? prev : next));
    };
    syncViewport();
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  // Keep frontIndex valid when records array changes
  useEffect(() => {
    if (recordCount === 0) {
      setFrontIndex(0);
      setActiveIndex(null);
      return;
    }
    setFrontIndex((prev) => positiveMod(prev, recordCount));
  }, [recordCount]);

  // Center newly pressed vinyl record
  useEffect(() => {
    if (!justPressedId) return;
    const idx = records.findIndex((r) => r.id === justPressedId);
    if (idx >= 0) {
      setFrontIndex(idx);
    }
  }, [justPressedId, records]);

  const stepBy = useCallback(
    (delta: number) => {
      if (recordCount <= 1) return;
      setHasNavigated(true);
      setFrontIndex((prev) => positiveMod(prev + delta, recordCount));
      setReducedFadeKey((k) => k + 1);
    },
    [recordCount]
  );

  const goToIndex = useCallback(
    (index: number) => {
      if (recordCount === 0) return;
      const target = positiveMod(index, recordCount);
      setHasNavigated(true);
      setFrontIndex(target);
      setReducedFadeKey((k) => k + 1);
    },
    [recordCount]
  );

  const handleStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (recordCount <= 1 || reducedMotion) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-carousel-control="true"]')) return;

    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: performance.now(),
      velocityX: 0,
      locked: 'none',
    };
    didDragRef.current = false;
  };

  const handleStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;

    if (drag.locked === 'none') {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      if (Math.abs(dy) > Math.abs(dx)) {
        drag.locked = 'vertical';
        dragRef.current = null;
        return;
      }
      drag.locked = 'horizontal';
      didDragRef.current = true;
      setIsDragging(true);
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture errors
      }
    }

    if (drag.locked !== 'horizontal') return;

    const now = performance.now();
    const dt = Math.max(8, now - drag.lastTime);
    drag.velocityX = (e.clientX - drag.lastX) / dt;
    drag.lastX = e.clientX;
    drag.lastTime = now;

    const clamped = Math.max(-130, Math.min(130, dx));
    setDragOffsetPx(clamped);
  };

  const finishStageDrag = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;

    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore release errors
      }
    }

    if (drag.locked !== 'horizontal') return;

    const dx = e.clientX - drag.startX;
    setIsDragging(false);
    setDragOffsetPx(0);
    window.setTimeout(() => {
      didDragRef.current = false;
    }, 60);

    if (!cancelled && (Math.abs(dx) >= 48 || Math.abs(drag.velocityX) >= 0.35)) {
      stepBy(dx < 0 ? 1 : -1);
    }
  };

  const layeredSlots = useMemo(() => {
    if (recordCount === 0) return [];
    return records
      .map((record, recordIndex) => ({
        record,
        recordIndex,
        offset: shortestCircularOffset(recordIndex, safeFrontIndex, recordCount),
      }))
      .filter((item) => Math.abs(item.offset) <= 2);
  }, [safeFrontIndex, recordCount, records]);

  const frontTitle = frontRecord?.caption?.trim() || 'Voice Wish';
  const liveAnnouncement =
    hasNavigated && frontRecord
      ? `Vinyl ${safeFrontIndex + 1} of ${recordCount}: ${frontTitle} by ${frontRecord.guestName}`
      : '';

  return (
    <>
      <section
        role="region"
        aria-roledescription="carousel"
        aria-label="Wedding voice wishes vinyl rack"
        className="rounded-3xl border border-[#d9cbb8] bg-[#e8dfd3] p-4 shadow-inner sm:p-6 lg:p-8"
      >
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {liveAnnouncement}
        </div>

        {/* Header */}
        <div className="mb-4 flex items-stretch justify-between gap-3 sm:mb-6">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold tracking-[0.16em] text-[#9c563f] uppercase sm:text-[11px] sm:tracking-[0.2em]">
              VOICE WISHES
            </p>
            <h2 className="font-serif-display text-xl font-semibold text-[#1f1c1a] sm:text-2xl">
              Vinyl Record Rack
            </h2>
          </div>

          <button
            type="button"
            onClick={onOpenRecorder}
            className="inline-flex min-h-[44px] shrink-0 self-stretch items-center justify-center gap-1.5 rounded-2xl bg-[#b86b52] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-white shadow-sm transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:min-h-[48px] sm:gap-2 sm:px-5 sm:text-sm"
          >
            <Mic className="h-4 w-4 shrink-0" aria-hidden="true" />
            Record Voice
          </button>
        </div>

        {recordCount === 0 ? (
          <div className="relative mx-auto my-4 flex max-w-2xl flex-col items-center pt-4 pb-2">
            <div className="relative z-10 mx-auto max-w-md rounded-2xl border border-[#d8c7b0]/90 bg-[#faf6ee]/95 px-6 py-8 text-center shadow-lg">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#1e1b18] text-[#faf6ee]">
                <Disc3 className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="font-serif-display mt-4 text-xl font-semibold text-[#1f1c1a]">
                Press the first voice wish on the rack
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#665e57]">
                Record up to a 60-second toast or message for {coupleNames} and press your
                custom vinyl disc.
              </p>
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={onOpenRecorder}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  Record Voice
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Flat Layered Circular Vinyl Carousel Stage (Zero rotateY Skewing) */}
            <div className="relative mx-auto max-w-5xl">
              {recordCount > 1 && (
                <>
                  <button
                    type="button"
                    data-carousel-control="true"
                    onClick={() => stepBy(-1)}
                    aria-label="Previous vinyl record"
                    className="absolute top-[46%] left-0 z-40 hidden min-h-[44px] min-w-[44px] -translate-y-1/2 cursor-pointer touch-manipulation items-center justify-center rounded-full border border-[#d6c8b6] bg-[#fffdf9]/95 text-[#1f1c1a] shadow-md backdrop-blur-xs transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:inline-flex"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    data-carousel-control="true"
                    onClick={() => stepBy(1)}
                    aria-label="Next vinyl record"
                    className="absolute top-[46%] right-0 z-40 hidden min-h-[44px] min-w-[44px] -translate-y-1/2 cursor-pointer touch-manipulation items-center justify-center rounded-full border border-[#d6c8b6] bg-[#fffdf9]/95 text-[#1f1c1a] shadow-md backdrop-blur-xs transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:inline-flex"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </>
              )}

              <div
                onPointerDown={handleStagePointerDown}
                onPointerMove={handleStagePointerMove}
                onPointerUp={(e) => finishStageDrag(e, false)}
                onPointerCancel={(e) => finishStageDrag(e, true)}
                style={{
                  touchAction: 'pan-y',
                  minHeight: `${viewport.stageMinHeight}px`,
                }}
                className={[
                  'relative flex flex-col items-center justify-end overflow-hidden pt-6 pb-3 select-none sm:px-14',
                  recordCount > 1 && !reducedMotion
                    ? isDragging
                      ? 'cursor-grabbing'
                      : 'cursor-grab'
                    : '',
                ].join(' ')}
              >
                {reducedMotion && frontRecord ? (
                  <div
                    key={`rm-${frontRecord.id}-${reducedFadeKey}`}
                    style={{ width: `${viewport.discSize}px` }}
                    className="album-reduced-fade relative z-30 mb-4"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveIndex(safeFrontIndex)}
                      aria-label={`Play "${frontTitle}" by ${frontRecord.guestName}, ${formatTapeDuration(frontRecord.durationMs)}`}
                      className="block w-full cursor-pointer touch-manipulation rounded-full text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#b86b52]"
                    >
                      <VinylDisc
                        guestName={frontRecord.guestName}
                        caption={frontTitle}
                        durationLabel={formatTapeDuration(frontRecord.durationMs)}
                        accentIndex={safeFrontIndex}
                        compact={viewport.tier === 'mobile'}
                      />
                    </button>
                  </div>
                ) : (
                  <div
                    className="relative z-20 mb-4 flex items-center justify-center"
                    style={{
                      width: `${viewport.discSize}px`,
                      height: `${viewport.discSize}px`,
                    }}
                  >
                    {layeredSlots.map(({ record, recordIndex, offset }) => {
                      const isCenter = offset === 0;
                      const isNeighbor = offset === -1 || offset === 1;
                      const isReceded = Math.abs(offset) >= 2;

                      const shiftPct = isCenter
                        ? 0
                        : isNeighbor
                          ? offset * viewport.neighborShiftPct
                          : (offset < 0 ? -1 : 1) * 86;
                      const dragShiftPx = isCenter
                        ? dragOffsetPx
                        : isNeighbor
                          ? dragOffsetPx * 0.65
                          : 0;
                      const yPx = isCenter ? 0 : isNeighbor ? 10 : 16;
                      const scale = isCenter ? 1 : isNeighbor ? 0.82 : 0.7;
                      const opacity = isCenter ? 1 : isNeighbor ? 0.8 : 0;
                      const zIndex = isCenter ? 30 : isNeighbor ? 20 : 10;
                      const dimAlpha = isCenter ? 0 : isNeighbor ? 0.16 : 0.25;

                      const durationLabel = formatTapeDuration(record.durationMs);
                      const wishTitle = record.caption?.trim() || 'Voice Wish';
                      const isJustPressed = isCenter && record.id === justPressedId;

                      return (
                        <div
                          key={record.id}
                          role="group"
                          aria-roledescription="slide"
                          aria-label={`${recordIndex + 1} of ${recordCount}`}
                          aria-hidden={isReceded ? true : undefined}
                          style={{
                            transform: `translate3d(calc(${shiftPct}% + ${dragShiftPx}px), ${yPx}px, 0) scale(${scale})`,
                            opacity,
                            zIndex,
                            transition: isDragging ? 'none' : FLAT_LAYER_TRANSITION,
                          }}
                          className={[
                            'absolute inset-0',
                            isReceded ? 'pointer-events-none' : 'pointer-events-auto',
                          ].join(' ')}
                        >
                          <button
                            type="button"
                            tabIndex={isReceded ? -1 : 0}
                            onClick={() => {
                              if (didDragRef.current) return;
                              if (isCenter) {
                                setActiveIndex(recordIndex);
                              } else if (isNeighbor) {
                                stepBy(offset);
                              }
                            }}
                            title={`${wishTitle} — ${record.guestName} (${durationLabel})`}
                            aria-label={
                              isCenter
                                ? `Play "${wishTitle}" by ${record.guestName}, ${durationLabel}`
                                : `Bring ${wishTitle} by ${record.guestName} to center`
                            }
                            className={[
                              'relative block h-full w-full cursor-pointer touch-manipulation rounded-full text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#b86b52]',
                              isCenter ? 'group' : '',
                              isJustPressed ? 'cassette-slide-in' : '',
                            ].join(' ')}
                          >
                            <VinylDisc
                              guestName={record.guestName}
                              caption={wishTitle}
                              durationLabel={durationLabel}
                              accentIndex={recordIndex}
                              compact={viewport.tier === 'mobile'}
                            />

                            {dimAlpha > 0 && (
                              <span
                                aria-hidden="true"
                                style={{ backgroundColor: `rgba(28, 22, 16, ${dimAlpha})` }}
                                className="pointer-events-none absolute inset-0 rounded-full"
                              />
                            )}

                            {isCenter && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute bottom-2 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/20 bg-[#1c1a18]/90 px-2.5 py-0.5 text-[10px] leading-tight font-semibold tracking-wide text-[#faf6ee] opacity-95 shadow-xs transition group-hover:bg-[#b86b52] group-hover:opacity-100"
                              >
                                <Play className="h-2.5 w-2.5 fill-current" />
                                PLAY
                              </span>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Active Track Caption & Dot Indicators */}
            {frontRecord && (
              <div className="mt-3 text-center">
                <p className="font-serif-display truncate text-base font-semibold text-[#1f1c1a] sm:text-lg">
                  {frontTitle}
                </p>
                <p className="text-xs text-[#665e57]">
                  by {frontRecord.guestName || 'Wedding Guest'} ·{' '}
                  <span className="font-mono tabular-nums">
                    {formatTapeDuration(frontRecord.durationMs)}
                  </span>
                </p>
              </div>
            )}

            {recordCount > 1 && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
                {records.map((record, idx) => {
                  const active = idx === safeFrontIndex;
                  return (
                    <button
                      key={record.id}
                      type="button"
                      onClick={() => goToIndex(idx)}
                      aria-label={`Select vinyl ${idx + 1} of ${recordCount}`}
                      aria-current={active ? 'true' : undefined}
                      className="inline-flex min-h-[28px] min-w-[20px] items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                    >
                      <span
                        className={`block rounded-full transition-all ${
                          active
                            ? 'h-2 w-6 bg-[#b86b52]'
                            : 'h-2 w-2 bg-[#c8b9a6] hover:bg-[#9c8c79]'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            )}

            {nextCursor && (
              <div className="mt-5 flex justify-center">
                <button
                  type="button"
                  onClick={onLoadMore}
                  disabled={loadingMore}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#d6c8b6] bg-[#faf6ee] px-6 text-sm font-medium text-[#1f1c1a] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
                >
                  {loadingMore && <LogoLoader size={16} label="Loading more vinyls" />}
                  {loadingMore ? 'Loading more…' : 'Load more vinyls'}
                </button>
              </div>
            )}
          </>
        )}
      </section>

      <VinylPlayerModal
        tracks={records}
        activeIndex={activeIndex}
        onClose={() => setActiveIndex(null)}
        onSelectIndex={(idx) => {
          setActiveIndex(idx);
          setFrontIndex(idx);
        }}
      />
    </>
  );
}
