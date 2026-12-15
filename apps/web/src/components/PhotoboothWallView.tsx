'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { Camera, ChevronLeft, ChevronRight, Grid2x2, Heart } from 'lucide-react';
import type { WeddingPhoto } from '@wedsnap/shared';

interface PhotoboothWallViewProps {
  coupleNames: string;
  strips: WeddingPhoto[];
  justPinnedId: string | null;
  nextCursor: string | null;
  loadingMore: boolean;
  onLoadMore: () => void;
  onSelectStrip: (index: number) => void;
  onLike: (photoId: string) => void;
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
        className="pointer-events-none absolute -top-2.5 left-1/2 z-10 h-4 w-12 -translate-x-1/2 -rotate-6 rounded-[2px] border border-[#dfd3c3]/80 bg-[var(--booth-tape)] shadow-2xs backdrop-blur-[1px]"
      />
    );
  }
  if (variant === 'tape-flat') {
    return (
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-2.5 left-1/2 z-10 h-3.5 w-14 -translate-x-1/2 rotate-2 rounded-[2px] border border-[#dfd3c3]/80 bg-[var(--booth-tape)] shadow-2xs backdrop-blur-[1px]"
      />
    );
  }
  if (variant === 'pushpin-terracotta') {
    return (
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-2 left-1/2 z-10 h-4 w-4 -translate-x-1/2 rounded-full border border-[#8e4730] bg-[#b86b52] shadow-md after:absolute after:top-0.5 after:left-1 after:h-1.5 after:w-1.5 after:rounded-full after:bg-white/45"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute -top-2 left-1/2 z-10 h-4 w-4 -translate-x-1/2 rounded-full border border-[#8c6438] bg-[#b88a5a] shadow-md after:absolute after:top-0.5 after:left-1 after:h-1.5 after:w-1.5 after:rounded-full after:bg-white/50"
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
  onLike,
  onOpenBooth,
}: PhotoboothWallViewProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const stripElsRef = useRef<(HTMLElement | null)[]>([]);
  const pendulumRef = useRef<PendulumState[]>([]);
  const rafIdRef = useRef<number | null>(null);
  const lastScrollLeftRef = useRef(0);
  const smoothedVelRef = useRef(0);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const syncScrollControls = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    setCanPrev(el.scrollLeft > 4);
    setCanNext(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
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
    syncScrollControls();
    startPendulumLoop();
  }, [syncScrollControls, startPendulumLoop]);

  useEffect(() => {
    stripElsRef.current.length = strips.length;
    pendulumRef.current.length = strips.length;
    if (trackRef.current) {
      lastScrollLeftRef.current = trackRef.current.scrollLeft;
    }
    syncScrollControls();
    window.addEventListener('resize', syncScrollControls);
    return () => window.removeEventListener('resize', syncScrollControls);
  }, [strips.length, nextCursor, syncScrollControls]);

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

  function scrollByDirection(direction: -1 | 1) {
    const el = trackRef.current;
    if (!el) return;
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const step = Math.max(240, Math.round(el.clientWidth * 0.72));
    el.scrollBy({
      left: direction * step,
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  }

  return (
    <section
      aria-label="Live Photobooth Wall"
      className="booth-pinboard-surface rounded-3xl border-[6px] border-[#dfd3c3] p-4 shadow-inner sm:p-6 lg:p-8"
    >
      {/* Wall Header */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.2em] text-[#9c563f] uppercase">
            Live Pinboard
          </p>
          <h2 className="font-serif-display text-xl font-semibold text-[#1f1c1a] sm:text-2xl">
            Photobooth Wall
          </h2>
        </div>

        <div className="flex items-center gap-2">
          {strips.length > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollByDirection(-1)}
                disabled={!canPrev}
                aria-label="Previous photobooth strips"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#d6c8b6] bg-[#fffdf9] text-[#1f1c1a] shadow-xs transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-35"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => scrollByDirection(1)}
                disabled={!canNext}
                aria-label="Next photobooth strips"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#d6c8b6] bg-[#fffdf9] text-[#1f1c1a] shadow-xs transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-35"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenBooth}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
          >
            <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
            Take 4-Cut Strip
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
        <div className="relative">
          <div
            ref={trackRef}
            onScroll={handleTrackScroll}
            role="region"
            aria-label="Swipeable 4-cut photobooth strips"
            tabIndex={0}
            className="booth-carousel-track no-scrollbar flex snap-x snap-proximity items-start gap-5 overflow-x-auto px-1 pt-4 pb-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:gap-6"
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
                    'booth-strip-card relative flex w-[196px] shrink-0 snap-start flex-col rounded-sm border border-[#e3d8ca] bg-[#fffdf9] p-2 shadow-md sm:w-[220px] lg:w-[236px]',
                    isJustPinned ? 'booth-pin-settle' : '',
                  ].join(' ')}
                >
                  <PinOrnament variant={styleMeta.pin} />

                  <button
                    type="button"
                    onClick={() => onSelectStrip(index)}
                    aria-label={`View 4-cut photo strip by ${strip.guestName}`}
                    className="group block w-full overflow-hidden rounded-[2px] bg-[#f5efe6] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                  >
                    <img
                      src={strip.url}
                      alt={strip.caption || `4-cut photobooth strip by ${strip.guestName}`}
                      loading={index < 4 ? 'eager' : 'lazy'}
                      className="h-auto w-full object-cover"
                    />
                  </button>

                  <div className="mt-2 flex items-center justify-between gap-1 px-0.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#1f1c1a]">
                        {strip.guestName}
                      </p>
                      {strip.caption && (
                        <p className="truncate text-[11px] text-[#665e57]">{strip.caption}</p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onLike(strip.id);
                      }}
                      aria-label={`Like photo strip by ${strip.guestName} (${strip.likes} likes)`}
                      className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-full text-xs font-medium text-[#665e57] transition hover:bg-[#f5efe6] hover:text-[#b86b52] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                    >
                      <Heart
                        className={`h-4 w-4 ${
                          strip.likes > 0 ? 'fill-[#b86b52] text-[#b86b52]' : ''
                        }`}
                        aria-hidden="true"
                      />
                      {strip.likes > 0 && <span className="tabular-nums">{strip.likes}</span>}
                    </button>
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
                  className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#d6c8b6] bg-white px-5 py-2 text-xs font-semibold text-[#1f1c1a] shadow-xs transition hover:bg-[#faf8f5] disabled:opacity-60"
                >
                  {loadingMore ? 'Loading…' : 'Load More'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
