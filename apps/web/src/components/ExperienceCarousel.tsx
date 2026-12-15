'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Aperture,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Film,
  Grid2x2,
  Video,
} from 'lucide-react';

export type ExperienceMode = 'polaroid' | 'photobooth' | 'video';

export const EXPERIENCE_MODES: readonly ExperienceMode[] = [
  'polaroid',
  'photobooth',
  'video',
] as const;

export function isExperienceMode(value: string | null): value is ExperienceMode {
  return value === 'polaroid' || value === 'photobooth' || value === 'video';
}

interface ExperienceModeMeta {
  key: ExperienceMode;
  title: string;
  switcherLabel: string;
  shortLabel: string;
  tagline: string;
  ctaLabel: string;
}

const EXPERIENCE_MODE_LIST: readonly ExperienceModeMeta[] = [
  {
    key: 'polaroid',
    title: 'Polaroid',
    switcherLabel: 'Polaroid Album',
    shortLabel: 'Polaroid',
    tagline: 'Snap instant Polaroids into the Wedding Album Book',
    ctaLabel: 'Take a Polaroid',
  },
  {
    key: 'photobooth',
    title: 'Photobooth',
    switcherLabel: 'Photobooth Wall',
    shortLabel: 'Photobooth',
    tagline: 'Take a 4-cut photo strip for the Photobooth Wall',
    ctaLabel: 'Start 4-Cut Booth',
  },
  {
    key: 'video',
    title: 'Video Record',
    switcherLabel: 'Cassette Rack',
    shortLabel: 'Cassettes',
    tagline: 'Record a wedding wish onto the Cassette Rack',
    ctaLabel: 'Record a Wish',
  },
];

function PolaroidIllustration() {
  return (
    <svg
      viewBox="0 0 240 150"
      className="h-full w-full"
      aria-hidden="true"
      focusable="false"
    >
      {/* Subtle warm editorial backdrop dots */}
      <circle cx="42" cy="34" r="24" fill="#efe6d8" opacity="0.7" />
      <circle cx="202" cy="116" r="18" fill="#e8dfd3" opacity="0.65" />

      {/* Tilted Polaroid print with archival corner mounts */}
      <g transform="translate(120 76) rotate(-3)">
        <rect
          x="-46"
          y="-54"
          width="92"
          height="108"
          rx="5"
          fill="#fffdf9"
          stroke="#dfd5c8"
          strokeWidth="1.5"
        />
        {/* Photo frame */}
        <rect x="-37" y="-45" width="74" height="68" rx="3" fill="#f3ebe0" />
        {/* Warm editorial horizon & heart motif */}
        <path
          d="M-37 10 Q-14 -6 6 6 T37 2 L37 23 L-37 23 Z"
          fill="#e3d5c3"
        />
        <circle cx="-18" cy="-24" r="7" fill="#b86b52" opacity="0.22" />
        <path
          d="M0 -18 C-4 -24 -13 -22 -13 -14 C-13 -7 0 1 0 1 C0 1 13 -7 13 -14 C13 -22 4 -24 0 -18 Z"
          fill="#b86b52"
        />
        {/* Archival corner mounts */}
        <path d="M-40 -48 L-28 -48 L-40 -36 Z" fill="#d5c8b6" />
        <path d="M40 26 L28 26 L40 14 Z" fill="#d5c8b6" />
        {/* Handwritten caption lines */}
        <rect x="-24" y="34" width="48" height="3.5" rx="1.75" fill="#cfc3b4" />
        <rect x="-14" y="42" width="28" height="2.5" rx="1.25" fill="#e3d9cc" />
      </g>

      {/* Sage camera viewfinder accent */}
      <g transform="translate(178 36)">
        <rect
          x="-16"
          y="-12"
          width="32"
          height="24"
          rx="6"
          fill="#24201d"
        />
        <circle cx="0" cy="0" r="6.5" fill="#3a3430" stroke="#e9e2d8" strokeWidth="1.5" />
        <circle cx="10" cy="-6" r="2.2" fill="#6c7c6b" />
      </g>
    </svg>
  );
}

function PhotoboothIllustration() {
  return (
    <svg
      viewBox="0 0 240 150"
      className="h-full w-full"
      aria-hidden="true"
      focusable="false"
    >
      {/* Cork/linen pinboard background hint */}
      <rect
        x="24"
        y="14"
        width="192"
        height="122"
        rx="14"
        fill="#ece2d4"
        stroke="#dfd3c3"
        strokeWidth="1.5"
      />

      {/* Secondary staggered strip behind */}
      <g transform="translate(154 78) rotate(6)" opacity="0.65">
        <rect
          x="-22"
          y="-52"
          width="44"
          height="104"
          rx="3"
          fill="#fffdf9"
          stroke="#dfd5c8"
          strokeWidth="1.2"
        />
        <rect x="-16" y="-44" width="32" height="18" rx="1.5" fill="#e8dfd3" />
        <rect x="-16" y="-22" width="32" height="18" rx="1.5" fill="#e2d6c6" />
        <rect x="-16" y="0" width="32" height="18" rx="1.5" fill="#e8dfd3" />
        <rect x="-16" y="22" width="32" height="18" rx="1.5" fill="#e2d6c6" />
      </g>

      {/* Primary vertical 4-cut strip */}
      <g transform="translate(106 78) rotate(-2.5)">
        <rect
          x="-27"
          y="-58"
          width="54"
          height="116"
          rx="3"
          fill="#fffdf9"
          stroke="#d9cec0"
          strokeWidth="1.5"
        />
        {/* 4 pose frames */}
        {[
          { y: -50, tint: '#f3ebe0', num: '1' },
          { y: -27, tint: '#eadfce', num: '2' },
          { y: -4, tint: '#f3ebe0', num: '3' },
          { y: 19, tint: '#eadfce', num: '4' },
        ].map((frame) => (
          <g key={frame.num}>
            <rect
              x="-20"
              y={frame.y}
              width="40"
              height="19"
              rx="2"
              fill={frame.tint}
            />
            <circle cx="-8" cy={frame.y + 8} r="3" fill="#b86b52" opacity="0.45" />
            <circle cx="5" cy={frame.y + 9} r="3.5" fill="#6c7c6b" opacity="0.45" />
            <text
              x="16"
              y={frame.y + 15}
              fontSize="7"
              fontWeight="600"
              fill="#665e57"
              textAnchor="end"
            >
              {frame.num}
            </text>
          </g>
        ))}
        {/* Tiny couple date footer */}
        <rect x="-14" y="45" width="28" height="2.8" rx="1.4" fill="#b86b52" opacity="0.7" />
        <rect x="-9" y="50" width="18" height="2" rx="1" fill="#bfb4a6" />
      </g>

      {/* Translucent archival masking tape pin at top */}
      <rect
        x="86"
        y="12"
        width="36"
        height="11"
        rx="2"
        transform="rotate(-7 104 17)"
        fill="#faf6ee"
        fillOpacity="0.82"
        stroke="#dfd3c3"
        strokeWidth="1"
      />
    </svg>
  );
}

function VideoIllustration() {
  return (
    <svg
      viewBox="0 0 240 150"
      className="h-full w-full"
      aria-hidden="true"
      focusable="false"
    >
      {/* Subtle corner camcorder reticles */}
      <g stroke="#b86b52" strokeWidth="1.5" strokeLinecap="round" opacity="0.55" fill="none">
        <path d="M22 30 L22 20 L32 20" />
        <path d="M218 30 L218 20 L208 20" />
        <path d="M22 120 L22 130 L32 130" />
        <path d="M218 120 L218 130 L208 130" />
      </g>

      {/* REC indicator */}
      <g transform="translate(36 32)">
        <circle cx="0" cy="0" r="3.5" fill="#c84b31" />
        <text x="8" y="3" fontSize="8" fontWeight="700" fill="#665e57" letterSpacing="1">
          REC
        </text>
      </g>

      {/* Matte charcoal VHS cassette shell */}
      <g transform="translate(120 82)">
        <rect
          x="-72"
          y="-38"
          width="144"
          height="74"
          rx="8"
          fill="#262220"
          stroke="#3a3430"
          strokeWidth="1.5"
        />
        {/* Molded top guard */}
        <rect x="-66" y="-33" width="132" height="9" rx="3" fill="#322d2a" />

        {/* Twin tape reels */}
        <g transform="translate(-38 6)">
          <circle cx="0" cy="0" r="15" fill="#171412" stroke="#463f3a" strokeWidth="1.2" />
          <circle cx="0" cy="0" r="6" fill="#faf6ee" />
          <circle cx="0" cy="0" r="2.2" fill="#262220" />
        </g>
        <g transform="translate(38 6)">
          <circle cx="0" cy="0" r="15" fill="#171412" stroke="#463f3a" strokeWidth="1.2" />
          <circle cx="0" cy="0" r="6" fill="#faf6ee" />
          <circle cx="0" cy="0" r="2.2" fill="#262220" />
        </g>

        {/* Cream handwritten sticker */}
        <rect
          x="-24"
          y="-13"
          width="48"
          height="36"
          rx="3"
          fill="#faf6ee"
        />
        <rect x="-24" y="-13" width="48" height="6" rx="2" fill="#b86b52" />
        <text
          x="0"
          y="4"
          fontSize="7.5"
          fontStyle="italic"
          fontWeight="600"
          fill="#1f1c1a"
          textAnchor="middle"
        >
          Wedding
        </text>
        <text
          x="0"
          y="14"
          fontSize="7.5"
          fontStyle="italic"
          fontWeight="600"
          fill="#1f1c1a"
          textAnchor="middle"
        >
          Wish
        </text>
      </g>

      {/* Warm oak shelf lip */}
      <rect x="32" y="124" width="176" height="6" rx="3" fill="#b99f84" />
    </svg>
  );
}

function ModeIllustration({ mode }: { mode: ExperienceMode }) {
  if (mode === 'polaroid') return <PolaroidIllustration />;
  if (mode === 'photobooth') return <PhotoboothIllustration />;
  return <VideoIllustration />;
}

function ModeIcon({ mode, className }: { mode: ExperienceMode; className?: string }) {
  if (mode === 'polaroid') return <Aperture className={className} aria-hidden="true" />;
  if (mode === 'photobooth') return <Grid2x2 className={className} aria-hidden="true" />;
  return <Video className={className} aria-hidden="true" />;
}

export interface ExperienceCarouselProps {
  activeMode: ExperienceMode;
  onSelectMode: (mode: ExperienceMode) => void;
  onLaunchMode: (mode: ExperienceMode) => void;
  counts?: Partial<Record<ExperienceMode, number>>;
}

export function ExperienceCarousel({
  activeMode,
  onSelectMode,
  onLaunchMode,
  counts,
}: ExperienceCarouselProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const programmaticScrollRef = useRef(false);
  const programmaticTimerRef = useRef<number | null>(null);
  const scrollFallbackTimerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const hasInteractedRef = useRef(false);

  const activeIndex = Math.max(0, EXPERIENCE_MODES.indexOf(activeMode));

  const prefersReducedMotion = useCallback(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }, []);

  const announceMode = useCallback((mode: ExperienceMode) => {
    const idx = EXPERIENCE_MODES.indexOf(mode);
    const meta = EXPERIENCE_MODE_LIST[idx];
    if (!meta) return;
    setAnnouncement(`${meta.title}, option ${idx + 1} of ${EXPERIENCE_MODE_LIST.length}`);
  }, []);

  const scrollMobileTrackToIndex = useCallback(
    (index: number, instant = false) => {
      const track = trackRef.current;
      const slide = slideRefs.current[index];
      if (!track || !slide) return;
      // Only scroll when track is actually horizontally scrollable (mobile layout)
      if (track.scrollWidth <= track.clientWidth + 4) return;

      const targetLeft =
        slide.offsetLeft - (track.clientWidth - slide.clientWidth) / 2;

      programmaticScrollRef.current = true;
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current);
      }

      track.scrollTo({
        left: Math.max(0, targetLeft),
        behavior: instant || prefersReducedMotion() ? 'auto' : 'smooth',
      });

      programmaticTimerRef.current = window.setTimeout(() => {
        programmaticScrollRef.current = false;
        programmaticTimerRef.current = null;
      }, 420);
    },
    [prefersReducedMotion]
  );

  // Keep mobile scroll position synced when activeMode changes externally (tabs, arrows, dots, URL)
  useEffect(() => {
    scrollMobileTrackToIndex(activeIndex, !hasInteractedRef.current);
  }, [activeIndex, scrollMobileTrackToIndex]);

  useEffect(() => {
    return () => {
      if (programmaticTimerRef.current !== null) {
        window.clearTimeout(programmaticTimerRef.current);
      }
      if (scrollFallbackTimerRef.current !== null) {
        window.clearTimeout(scrollFallbackTimerRef.current);
      }
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, []);

  const detectCenteredSlide = useCallback(() => {
    const track = trackRef.current;
    if (!track || track.scrollWidth <= track.clientWidth + 4) return;

    const trackCenter = track.scrollLeft + track.clientWidth / 2;
    let nearestIndex = activeIndex;
    let nearestDistance = Number.POSITIVE_INFINITY;

    slideRefs.current.forEach((slide, idx) => {
      if (!slide) return;
      const slideCenter = slide.offsetLeft + slide.clientWidth / 2;
      const distance = Math.abs(slideCenter - trackCenter);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = idx;
      }
    });

    const nextMode = EXPERIENCE_MODES[nearestIndex];
    if (nextMode && nextMode !== activeMode) {
      hasInteractedRef.current = true;
      onSelectMode(nextMode);
      announceMode(nextMode);
    }
  }, [activeIndex, activeMode, announceMode, onSelectMode]);

  // Listen for native scrollend with debounced scroll fallback for Safari/older browsers
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const handleSettled = () => {
      if (programmaticScrollRef.current) return;
      detectCenteredSlide();
    };

    const supportsScrollEnd = 'onscrollend' in window;

    const handleScroll = () => {
      if (programmaticScrollRef.current) return;
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          if (!programmaticScrollRef.current) {
            detectCenteredSlide();
          }
        });
      }
      if (!supportsScrollEnd) {
        if (scrollFallbackTimerRef.current !== null) {
          window.clearTimeout(scrollFallbackTimerRef.current);
        }
        scrollFallbackTimerRef.current = window.setTimeout(handleSettled, 140);
      }
    };

    track.addEventListener('scroll', handleScroll, { passive: true });
    if (supportsScrollEnd) {
      track.addEventListener('scrollend', handleSettled);
    }

    return () => {
      track.removeEventListener('scroll', handleScroll);
      if (supportsScrollEnd) {
        track.removeEventListener('scrollend', handleSettled);
      }
    };
  }, [detectCenteredSlide]);

  const selectByIndex = useCallback(
    (nextIndex: number) => {
      const wrapped =
        ((nextIndex % EXPERIENCE_MODES.length) + EXPERIENCE_MODES.length) %
        EXPERIENCE_MODES.length;
      const nextMode = EXPERIENCE_MODES[wrapped];
      hasInteractedRef.current = true;
      onSelectMode(nextMode);
      announceMode(nextMode);
      scrollMobileTrackToIndex(wrapped);
    },
    [announceMode, onSelectMode, scrollMobileTrackToIndex]
  );

  const handleRegionKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.isContentEditable)
    ) {
      return;
    }

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      selectByIndex(activeIndex - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      selectByIndex(activeIndex + 1);
    }
  };

  return (
    <section
      role="region"
      aria-roledescription="carousel"
      aria-label="Choose a wedding keepsake mode"
      onKeyDown={handleRegionKeyDown}
      className="relative mx-auto max-w-5xl"
    >
      <div className="mb-3 flex items-center justify-between px-1 sm:mb-4">
        <p className="text-[11px] font-semibold tracking-[0.2em] text-[#b86b52] uppercase">
          Choose Your Keepsake
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => selectByIndex(activeIndex - 1)}
            aria-label="Previous experience mode"
            className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] touch-manipulation items-center justify-center rounded-full border border-[#dfd5c8] bg-white/95 text-[#1f1c1a] shadow-xs transition hover:border-[#b86b52]/60 hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => selectByIndex(activeIndex + 1)}
            aria-label="Next experience mode"
            className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] touch-manipulation items-center justify-center rounded-full border border-[#dfd5c8] bg-white/95 text-[#1f1c1a] shadow-xs transition hover:border-[#b86b52]/60 hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Swipeable mobile track -> centered 3-card desktop showcase */}
      <div
        ref={trackRef}
        className="experience-carousel-track -mx-4 flex items-stretch gap-3.5 overflow-x-auto px-[11vw] py-3 sm:-mx-6 md:mx-0 md:grid md:grid-cols-3 md:gap-5 md:overflow-visible md:px-0 md:py-4"
      >
        {EXPERIENCE_MODE_LIST.map((item, index) => {
          const isActive = item.key === activeMode;
          const count = counts?.[item.key];

          return (
            <div
              key={item.key}
              ref={(el) => {
                slideRefs.current[index] = el;
              }}
              role="group"
              aria-roledescription="slide"
              aria-label={`${index + 1} of ${EXPERIENCE_MODE_LIST.length}: ${item.title}`}
              onClick={() => {
                if (!isActive) {
                  selectByIndex(index);
                }
              }}
              className={[
                'experience-card-motion flex w-[78vw] max-w-[300px] shrink-0 snap-center flex-col rounded-3xl border bg-[#f5efe6] p-4 text-left md:w-auto md:max-w-none',
                isActive
                  ? 'translate-y-[-4px] scale-100 border-[#b86b52]/65 bg-white opacity-100 shadow-xl ring-1 ring-[#b86b52]/20'
                  : 'cursor-pointer translate-y-1 scale-[0.93] border-[#e9e2d8] opacity-80 shadow-xs hover:opacity-95',
              ].join(' ')}
            >
              {/* Warm-editorial inline SVG illustration */}
              <div className="relative aspect-[16/10] w-full overflow-hidden rounded-2xl border border-[#e9e2d8] bg-[#faf8f5]">
                <ModeIllustration mode={item.key} />
                {typeof count === 'number' && count > 0 && (
                  <span className="absolute top-2.5 right-2.5 rounded-full border border-[#e9e2d8] bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-[#1f1c1a] backdrop-blur-xs">
                    {count}
                  </span>
                )}
              </div>

              <div className="mt-3.5 flex flex-1 flex-col">
                <div className="flex items-center gap-2">
                  <ModeIcon
                    mode={item.key}
                    className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#b86b52]' : 'text-[#665e57]'}`}
                  />
                  <h2 className="font-serif-display text-lg font-semibold text-[#1f1c1a] sm:text-xl">
                    {item.title}
                  </h2>
                </div>

                <p className="mt-1.5 flex-1 text-xs leading-relaxed text-[#665e57] sm:text-sm">
                  {item.tagline}
                </p>

                <div className="mt-4">
                  {isActive ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onLaunchMode(item.key);
                      }}
                      className="inline-flex min-h-[44px] w-full touch-manipulation items-center justify-center gap-2 rounded-full bg-[#b86b52] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                    >
                      {item.ctaLabel}
                      <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        selectByIndex(index);
                      }}
                      className="inline-flex min-h-[44px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white/80 px-4 py-2.5 text-sm font-medium text-[#1f1c1a] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                    >
                      Select {item.title}
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Dot indicators (>= 44x44px touch targets) */}
      <nav aria-label="Choose experience slide" className="mt-1 flex items-center justify-center gap-1">
        {EXPERIENCE_MODE_LIST.map((item, index) => {
          const isActive = item.key === activeMode;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => selectByIndex(index)}
              aria-label={`Show ${item.title} (${index + 1} of ${EXPERIENCE_MODE_LIST.length})`}
              aria-current={isActive ? 'true' : undefined}
              className="inline-flex min-h-[44px] min-w-[44px] touch-manipulation items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
            >
              <span
                className={[
                  'block h-2 rounded-full transition-colors',
                  isActive ? 'w-6 bg-[#b86b52]' : 'w-2 bg-[#d8cfc3]',
                ].join(' ')}
              />
            </button>
          );
        })}
      </nav>

      {/* Polite screen-reader status region */}
      <p className="sr-only" role="status" aria-live="polite">
        {announcement}
      </p>
    </section>
  );
}

export interface ExperienceModeSwitcherProps {
  activeMode: ExperienceMode;
  onSelectMode: (mode: ExperienceMode) => void;
  counts?: Partial<Record<ExperienceMode, number>>;
}

export function ExperienceModeSwitcher({
  activeMode,
  onSelectMode,
  counts,
}: ExperienceModeSwitcherProps) {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIndex = (index + 1) % EXPERIENCE_MODE_LIST.length;
    } else if (e.key === 'ArrowLeft') {
      nextIndex =
        (index - 1 + EXPERIENCE_MODE_LIST.length) % EXPERIENCE_MODE_LIST.length;
    } else if (e.key === 'Home') {
      nextIndex = 0;
    } else if (e.key === 'End') {
      nextIndex = EXPERIENCE_MODE_LIST.length - 1;
    }

    if (nextIndex !== null) {
      e.preventDefault();
      const nextMode = EXPERIENCE_MODE_LIST[nextIndex].key;
      onSelectMode(nextMode);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  return (
    <div className="sticky top-0 z-20 -mx-4 border-y border-[#e9e2d8]/90 bg-[#faf8f5]/92 px-4 py-2.5 backdrop-blur-md sm:-mx-6 sm:px-6">
      <div className="mx-auto flex max-w-5xl justify-center">
        <div
          role="tablist"
          aria-label="Wedding keepsake modes"
          className="no-scrollbar inline-flex max-w-full items-center gap-1 overflow-x-auto rounded-full border border-[#dfd5c8] bg-[#f3ede4] p-1"
        >
          {EXPERIENCE_MODE_LIST.map((item, index) => {
            const isActive = item.key === activeMode;
            const count = counts?.[item.key];

            return (
              <button
                key={item.key}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                type="button"
                role="tab"
                id={`mode-tab-${item.key}`}
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                onClick={() => onSelectMode(item.key)}
                onKeyDown={(e) => handleKeyDown(e, index)}
                className={[
                  'relative inline-flex min-h-[44px] shrink-0 touch-manipulation items-center justify-center gap-1.5 rounded-full border px-3.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:px-4 sm:text-sm',
                  isActive
                    ? 'border-[#1f1c1a] bg-[#1f1c1a] text-[#faf8f5] shadow-xs'
                    : 'border-transparent text-[#665e57] hover:text-[#1f1c1a]',
                ].join(' ')}
              >
                <ModeIcon mode={item.key} className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                <span className="sm:hidden">{item.shortLabel}</span>
                <span className="hidden sm:inline">{item.switcherLabel}</span>
                {typeof count === 'number' && count > 0 && (
                  <span
                    className={[
                      'rounded-full px-1.5 py-0.5 text-[11px] leading-none font-semibold tabular-nums',
                      isActive
                        ? 'bg-white/20 text-[#faf8f5]'
                        : 'bg-[#e6ddd0] text-[#1f1c1a]',
                    ].join(' ')}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

interface ModeScaffoldProps {
  mode: 'photobooth' | 'video';
  coupleNames: string;
  onReturnToPolaroid: () => void;
}

export function ExperienceModeScaffold({
  mode,
  coupleNames,
  onReturnToPolaroid,
}: ModeScaffoldProps) {
  if (mode === 'photobooth') {
    return (
      <section
        aria-label="Photobooth Wall"
        className="booth-pinboard-surface rounded-3xl border-[6px] border-[#dfd3c3] p-6 shadow-inner sm:p-10"
      >
        <div className="mx-auto max-w-md rounded-2xl border border-[#e9e2d8] bg-[#fffdf9] px-6 py-8 text-center shadow-md">
          <div className="mx-auto mb-4 h-3 w-16 rounded-xs bg-[#faf6ee] opacity-90 shadow-2xs ring-1 ring-[#dfd3c3]" />
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f5efe6] text-[#b86b52]">
            <Grid2x2 className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-4 text-[11px] font-semibold tracking-[0.2em] text-[#b86b52] uppercase">
            4-Cut Photobooth Wall
          </p>
          <h2 className="font-serif-display mt-1.5 text-2xl font-semibold text-[#1f1c1a]">
            {coupleNames}&apos;s Photo Strips
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-[#665e57]">
            Our 4-pose countdown Photobooth Studio &amp; live cork pinboard wall are
            being set up for this celebration. Snap instant Polaroids in the meantime!
          </p>
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={onReturnToPolaroid}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#1f1c1a] px-6 py-2.5 text-sm font-semibold text-[#faf8f5] transition hover:bg-[#332e2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
            >
              <Aperture className="h-4 w-4" aria-hidden="true" />
              Open Polaroid Album
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Cassette Rack"
      className="rounded-3xl border border-[#d9cbb8] bg-[#e8dfd3] p-6 shadow-inner sm:p-10"
    >
      <div className="mx-auto max-w-md">
        <div className="rounded-2xl border border-dashed border-[#b99f84] bg-[#faf8f5]/90 px-6 py-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#262220] text-[#faf6ee]">
            <Film className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="mt-4 text-[11px] font-semibold tracking-[0.2em] text-[#b86b52] uppercase">
            Interactive Cassette Rack
          </p>
          <h2 className="font-serif-display mt-1.5 text-2xl font-semibold text-[#1f1c1a]">
            Wedding Wish Cassettes
          </h2>
          <p className="mt-2.5 text-sm leading-relaxed text-[#665e57]">
            The 15-second Retro Camcorder &amp; wooden Cassette Rack for{' '}
            {coupleNames} are rolling into place next. Capture Polaroid keepsakes while
            we cue the tapes!
          </p>
          <div className="mt-6 flex justify-center">
            <button
              type="button"
              onClick={onReturnToPolaroid}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#1f1c1a] px-6 py-2.5 text-sm font-semibold text-[#faf8f5] transition hover:bg-[#332e2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
            >
              <Aperture className="h-4 w-4" aria-hidden="true" />
              Open Polaroid Album
            </button>
          </div>
        </div>
        {/* Warm oak shelf ledge lip */}
        <div
          aria-hidden="true"
          className="mt-4 h-2.5 w-full rounded-full bg-gradient-to-b from-[#cbb397] to-[#a98d6f] shadow-xs"
        />
      </div>
    </section>
  );
}
