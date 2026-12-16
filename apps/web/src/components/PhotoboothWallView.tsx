'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { Camera, ChevronLeft, ChevronRight, Grid2x2, MoveHorizontal } from 'lucide-react';
import type { WeddingPhoto } from '@wedsnap/shared';
import { LogoLoader } from '@/components/LogoLoader';

interface PhotoboothWallViewProps {
  coupleNames: string;
  strips: WeddingPhoto[];
  justPinnedId: string | null;
  nextCursor: string | null;
  loadingMore: boolean;
  onLoadMore: () => void;
  onSelectStrip: (index: number) => void;
  onOpenBooth: () => void;
}

const PIN_STYLES = [
  { tilt: '-1.4deg', pin: 'tape-angled' },
  { tilt: '1.1deg', pin: 'pushpin-terracotta' },
  { tilt: '-0.8deg', pin: 'tape-flat' },
  { tilt: '1.3deg', pin: 'pushpin-brass' },
] as const;

const MAX_SWING_DEG = 9;
const MAX_DRIVE_VEL = 1800;
const VEL_SMOOTHING_RATE = 18;
const SETTLE_ANGLE_EPS = 0.02;
const SETTLE_VEL_EPS = 0.08;
const SETTLE_DRIVE_EPS = 2;

interface PendulumState {
  angle: number;
  vel: number;
}

function PinOrnament({ variant }: { variant: (typeof PIN_STYLES)[number]['pin'] }) {
  if (variant === 'tape-angled') {
    return (
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-1.5 left-1/2 z-10 h-2.5 w-8 -translate-x-1/2 -rotate-6 rounded-[2px] border border-[#dfd3c3]/80 bg-[var(--booth-tape)] shadow-2xs backdrop-blur-[1px] sm:-top-2.5 sm:h-4 sm:w-12"
      />
    );
  }
  if (variant === 'tape-flat') {
    return (
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-1.5 left-1/2 z-10 h-2.5 w-9 -translate-x-1/2 rotate-2 rounded-[2px] border border-[#dfd3c3]/80 bg-[var(--booth-tape)] shadow-2xs backdrop-blur-[1px] sm:-top-2.5 sm:h-3.5 sm:w-14"
      />
    );
  }
  if (variant === 'pushpin-terracotta') {
    return (
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-1.5 left-1/2 z-10 h-3 w-3 -translate-x-1/2 rounded-full border border-[#8e4730] bg-[#b86b52] shadow-md after:absolute after:top-0.5 after:left-0.5 after:h-1 after:w-1 after:rounded-full after:bg-white/45 sm:-top-2 sm:h-4 sm:w-4 sm:after:left-1 sm:after:h-1.5 sm:after:w-1.5"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -top-1.5 left-1/2 z-10 h-3 w-3 -translate-x-1/2 rounded-full border border-[#8c6438] bg-[#b88a5a] shadow-md after:absolute after:top-0.5 after:left-0.5 after:h-1 after:w-1 after:rounded-full after:bg-white/50 sm:-top-2 sm:h-4 sm:w-4 sm:after:left-1 sm:after:h-1.5 sm:after:w-1.5"
    />
  );
}

export function PhotoboothWallView({
  coupleNames,
  strips,
  justPinnedId,
  nextCursor,
  loadingMore,
  onLoadMore,
  onSelectStrip,
  onOpenBooth,
}: PhotoboothWallViewProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const stripElsRef = useRef<(HTMLElement | null)[]>([]);
  const pendulumRef = useRef<PendulumState[]>([]);
  const rafIdRef = useRef<number | null>(null);
  const lastScrollLeftRef = useRef(0);
  const smoothedVelRef = useRef(0);
  const [canScrollPrev, setCanScrollPrev] = useState(false);
  const [canScrollNext, setCanScrollNext] = useState(false);

  const updateScrollButtons = useCallback(() => {
    const track = trackRef.current;
    if (!track) {
      setCanScrollPrev(false);
      setCanScrollNext(false);
      return;
    }
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
    setCanScrollPrev(track.scrollLeft > 2);
    setCanScrollNext(track.scrollLeft < maxScroll - 2);
  }, []);

  const scrollTrackBy = useCallback((direction: -1 | 1) => {
    trackRef.current?.scrollBy({
      left: direction * 340,
      behavior: 'smooth',
    });
  }, []);

  const startPendulumLoop = useCallback(() => {
    if (
      typeof window === 'undefined' ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      rafIdRef.current !== null
    ) {
      return;
    }

    let lastTime = performance.now();

    const tick = (now: number) => {
      const track = trackRef.current;
      if (!track) {
        rafIdRef.current = null;
        return;
      }

      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth);
      const scrollLeft = Math.max(0, Math.min(maxScroll, track.scrollLeft));
      const scrollDelta = scrollLeft - lastScrollLeftRef.current;
      lastScrollLeftRef.current = scrollLeft;

      // Symmetric, frame-rate-independent EMA low-pass filter prevents discrete wheel/boundary spikes
      const rawVel = dt > 0 ? scrollDelta / dt : 0;
      const clampedRawVel = Math.max(-MAX_DRIVE_VEL, Math.min(MAX_DRIVE_VEL, rawVel));
      const alpha = 1 - Math.exp(-dt * VEL_SMOOTHING_RATE);
      smoothedVelRef.current += (clampedRawVel - smoothedVelRef.current) * alpha;
      const scrollVel = smoothedVelRef.current;

      const els = stripElsRef.current;
      const states = pendulumRef.current;
      let active = Math.abs(scrollDelta) > 0.1 || Math.abs(scrollVel) > SETTLE_DRIVE_EPS;

      for (let i = 0; i < els.length; i += 1) {
        const node = els[i];
        if (!node) continue;

        let s = states[i];
        if (!s) {
          s = { angle: 0, vel: 0 };
          states[i] = s;
        }

        // Subtle per-strip stiffness/damping offset so neighboring strips swing organically
        const stiffness = 136 + ((i * 19) % 28);
        const damping = 8.4 + ((i * 7) % 10) * 0.22;
        const driveGain = 0.68 + ((i * 13) % 7) * 0.016;

        const acc = -stiffness * s.angle - damping * s.vel - scrollVel * driveGain;
        s.vel += acc * dt;
        s.angle += s.vel * dt;

        if (s.angle > MAX_SWING_DEG) {
          s.angle = MAX_SWING_DEG;
          if (s.vel > 0) s.vel = 0;
        } else if (s.angle < -MAX_SWING_DEG) {
          s.angle = -MAX_SWING_DEG;
          if (s.vel < 0) s.vel = 0;
        }

        node.style.setProperty('--strip-swing', `${s.angle.toFixed(3)}deg`);

        if (Math.abs(s.angle) > SETTLE_ANGLE_EPS || Math.abs(s.vel) > SETTLE_VEL_EPS) {
          active = true;
        }
      }

      if (active) {
        rafIdRef.current = window.requestAnimationFrame(tick);
      } else {
        for (let i = 0; i < els.length; i += 1) {
          els[i]?.style.setProperty('--strip-swing', '0deg');
          if (states[i]) {
            states[i].angle = 0;
            states[i].vel = 0;
          }
        }
        smoothedVelRef.current = 0;
        rafIdRef.current = null;
      }
    };

    rafIdRef.current = window.requestAnimationFrame(tick);
  }, []);

  const handleTrackScroll = useCallback(() => {
    startPendulumLoop();
    updateScrollButtons();
  }, [startPendulumLoop, updateScrollButtons]);

  useEffect(() => {
    stripElsRef.current.length = strips.length;
    pendulumRef.current.length = strips.length;
    if (trackRef.current) {
      lastScrollLeftRef.current = trackRef.current.scrollLeft;
    }
    updateScrollButtons();
  }, [strips.length, nextCursor, updateScrollButtons]);

  useEffect(() => {
    window.addEventListener('resize', updateScrollButtons);
    return () => {
      window.removeEventListener('resize', updateScrollButtons);
    };
  }, [updateScrollButtons]);

  useEffect(() => {
    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        smoothedVelRef.current = 0;
        rafIdRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (justPinnedId && trackRef.current) {
      trackRef.current.scrollTo({ left: 0 });
    }
  }, [justPinnedId]);

  return (
    <section
      aria-label="Live Photobooth Wall"
      className="booth-pinboard-surface rounded-3xl border-[6px] border-[#dfd3c3] p-4 shadow-inner sm:p-6 lg:p-8"
    >
      {/* Wall Header */}
      <div className="mb-5 flex items-stretch justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold tracking-[0.2em] text-[#9c563f] uppercase">
            Live Pinboard
          </p>
          <h2 className="font-serif-display text-xl font-semibold text-[#1f1c1a] sm:text-2xl">
            Photobooth Wall
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {strips.length > 0 && (
            <div className="hidden items-center gap-1.5 sm:inline-flex">
              <button
                type="button"
                onClick={() => scrollTrackBy(-1)}
                disabled={!canScrollPrev}
                aria-label="Scroll photobooth strips left"
                className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[#d6c8b6] bg-[#fffdf9] text-[#1f1c1a] shadow-xs transition hover:bg-[#f5efe6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:pointer-events-none disabled:opacity-40"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => scrollTrackBy(1)}
                disabled={!canScrollNext}
                aria-label="Scroll photobooth strips right"
                className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-[#d6c8b6] bg-[#fffdf9] text-[#1f1c1a] shadow-xs transition hover:bg-[#f5efe6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:pointer-events-none disabled:opacity-40"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenBooth}
            className="inline-flex min-h-[48px] shrink-0 self-stretch items-center justify-center gap-1.5 rounded-2xl bg-[#b86b52] px-3.5 py-2 text-xs font-semibold whitespace-nowrap text-white shadow-sm transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:gap-2 sm:px-5 sm:text-sm"
          >
            <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="sm:hidden">4-Cut Strip</span>
            <span className="hidden sm:inline">Take 4-Cut Strip</span>
          </button>
        </div>
      </div>

      {strips.length === 0 ? (
        <div className="mx-auto my-6 max-w-md rounded-2xl border border-[#e9e2d8] bg-[#fffdf9] px-6 py-10 text-center shadow-md">
          <div className="mx-auto mb-4 h-3 w-16 rounded-xs bg-[var(--booth-tape)] ring-1 ring-[#dfd3c3]" />
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f5efe6] text-[#b86b52]">
            <Grid2x2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <h3 className="font-serif-display mt-4 text-xl font-semibold text-[#1f1c1a]">
            The Photobooth Wall is ready for its first strip!
          </h3>
          <p className="mt-2 text-sm leading-relaxed text-[#665e57]">
            Strike 4 quick poses with a 3-second countdown and pin your dated wedding
            strip for {coupleNames}.
          </p>
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={onOpenBooth}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              Take 4-Cut Strip
            </button>
          </div>
        </div>
      ) : (
        <>
          <div
            ref={trackRef}
            onScroll={handleTrackScroll}
            role="region"
            aria-label="Swipeable 4-cut photobooth strips"
            tabIndex={0}
            className="booth-carousel-track no-scrollbar -mx-4 flex snap-x snap-proximity items-start gap-3.5 overflow-x-auto px-4 pt-3 pb-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:-mx-2 sm:gap-4 sm:px-2 sm:pt-4 sm:pb-6 lg:gap-6"
          >
            {strips.map((strip, index) => {
              const styleMeta = PIN_STYLES[index % PIN_STYLES.length];
              const isJustPinned = strip.id === justPinnedId;

              return (
                <article
                  key={strip.id}
                  ref={(el) => {
                    stripElsRef.current[index] = el;
                  }}
                  style={{ '--strip-tilt': styleMeta.tilt } as CSSProperties}
                  className={[
                    'booth-strip-card relative flex w-[116px] shrink-0 snap-start flex-col min-[400px]:w-[122px] sm:w-[152px] lg:w-[210px]',
                    isJustPinned ? 'booth-pin-settle' : '',
                  ].join(' ')}
                >
                  <PinOrnament variant={styleMeta.pin} />

                  <button
                    type="button"
                    onClick={() => onSelectStrip(index)}
                    aria-label={`View 4-cut photo strip by ${strip.guestName}`}
                    className="group block w-full overflow-hidden rounded-[3px] text-left shadow-[0_10px_24px_-8px_rgba(31,28,26,0.32)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                  >
                    <img
                      src={strip.url}
                      alt={strip.caption || `4-cut photobooth strip by ${strip.guestName}`}
                      fetchPriority={index === 0 ? 'high' : undefined}
                      loading={index < 3 ? 'eager' : 'lazy'}
                      decoding="async"
                      className="block h-auto w-full object-cover"
                    />
                  </button>

                  <div className="mt-2.5 px-0.5 text-center">
                    <p className="truncate text-[11px] font-medium tracking-[0.02em] text-[#4a433d] sm:text-xs">
                      {strip.guestName}
                    </p>
                    {strip.caption && (
                      <p className="hidden truncate text-[11px] text-[#665e57] sm:block">
                        {strip.caption}
                      </p>
                    )}
                  </div>
                </article>
              );
            })}

            {nextCursor && (
              <div className="flex w-[176px] shrink-0 snap-start flex-col items-center justify-center self-stretch rounded-2xl border border-dashed border-[#cdbca6] bg-[#fffdf9]/80 px-4 py-8 text-center">
                <p className="font-serif-display text-sm font-medium text-[#1f1c1a]">
                  More 4-cut strips
                </p>
                <button
                  type="button"
                  onClick={onLoadMore}
                  disabled={loadingMore}
                  className="mt-3 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#d6c8b6] bg-white px-5 py-2 text-xs font-semibold text-[#1f1c1a] shadow-xs transition hover:bg-[#faf8f5] disabled:opacity-60"
                >
                  {loadingMore && <LogoLoader size={18} label="Loading more strips…" />}
                  {loadingMore ? 'Loading…' : 'Load More'}
                </button>
              </div>
            )}
        </div>
        {(canScrollNext || canScrollPrev) && (
          <div className="pointer-events-none mt-1 flex items-center justify-center sm:hidden">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#d6c8b6]/80 bg-[#fffdf9]/85 px-3 py-1 text-[11px] font-medium text-[#665e57] shadow-xs">
              <MoveHorizontal
                className="h-3.5 w-3.5 animate-pulse motion-reduce:animate-none"
                aria-hidden="true"
              />
              <span>Swipe to browse strips</span>
            </span>
          </div>
        )}
      </>
      )}
    </section>
  );
}
