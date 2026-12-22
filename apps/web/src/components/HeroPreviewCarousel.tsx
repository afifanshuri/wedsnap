'use client';

import { useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { VinylDisc } from './VinylDisc';

interface PreviewMode {
  id: string;
  pillLabel: string;
  statusLabel: string;
}

const PREVIEW_MODES: readonly PreviewMode[] = [
  {
    id: 'polaroid',
    pillLabel: 'Polaroid',
    statusLabel: 'Polaroid Wall · Instant sync',
  },
  {
    id: 'photobooth',
    pillLabel: 'Photobooth',
    statusLabel: '4-Cut Photobooth · Reception strips',
  },
  {
    id: 'video',
    pillLabel: 'Video',
    statusLabel: 'VHS Guestbook · 15s video wishes',
  },
  {
    id: 'voice',
    pillLabel: 'Voice',
    statusLabel: 'Vinyl Rack · 60s voice wishes',
  },
];

const AUTO_ADVANCE_MS = 3500;

export function HeroPreviewCarousel() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPointerInside, setIsPointerInside] = useState(false);
  const [isFocusWithin, setIsFocusWithin] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mediaQuery.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      setPrefersReducedMotion(event.matches);
    };

    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const isPaused = isPointerInside || isFocusWithin || prefersReducedMotion;

  useEffect(() => {
    if (isPaused) {
      return;
    }

    const timer = window.setTimeout(() => {
      setActiveIndex((prev) => (prev + 1) % PREVIEW_MODES.length);
    }, AUTO_ADVANCE_MS);

    return () => window.clearTimeout(timer);
  }, [activeIndex, isPaused]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    if (activeIndex === 2 && !prefersReducedMotion) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [activeIndex, prefersReducedMotion]);

  const handleSelectMode = (index: number) => {
    setActiveIndex(index);
  };

  const handleTabKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    let nextIndex: number | null = null;
    if (event.key === 'ArrowRight') {
      nextIndex = (index + 1) % PREVIEW_MODES.length;
    } else if (event.key === 'ArrowLeft') {
      nextIndex = (index - 1 + PREVIEW_MODES.length) % PREVIEW_MODES.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = PREVIEW_MODES.length - 1;
    }

    if (nextIndex !== null) {
      event.preventDefault();
      setActiveIndex(nextIndex);
      tabRefs.current[nextIndex]?.focus();
    }
  };

  const slideBaseClass =
    'col-start-1 row-start-1 flex items-center justify-center p-3 sm:p-4 transition-all duration-500 ease-out motion-reduce:transition-none motion-reduce:translate-y-0';

  const getSlideStateClass = (index: number) =>
    activeIndex === index
      ? 'z-10 opacity-100 translate-y-0 pointer-events-auto'
      : 'z-0 opacity-0 translate-y-2 pointer-events-none';

  return (
    <section
      aria-roledescription="carousel"
      aria-label="Preview of live Polaroid, 4-cut photobooth, VHS video, and vinyl voice wishes"
      className="rounded-3xl border border-[#e9e2d8] bg-white/80 p-4 shadow-[0_12px_36px_-22px_rgba(31,28,26,0.18)] sm:p-5"
      onMouseEnter={() => setIsPointerInside(true)}
      onPointerEnter={() => setIsPointerInside(true)}
      onMouseLeave={() => setIsPointerInside(false)}
      onFocusCapture={() => setIsFocusWithin(true)}
      onBlurCapture={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsFocusWithin(false);
        }
      }}
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <span className="inline-flex shrink-0 items-center gap-2 rounded-full border border-[#e9e2d8] bg-[#faf8f5] px-3 py-1 text-xs font-medium text-[#1f1c1a]">
          <span className="h-2 w-2 rounded-full bg-[#6c7c6b]" aria-hidden="true" />
          Scan Table QR • Live
        </span>
        <span className="truncate text-xs font-medium text-[#665e57]">
          {PREVIEW_MODES[activeIndex].statusLabel}
        </span>
      </div>

      <div
        aria-live="off"
        className="relative grid h-[228px] w-full overflow-hidden rounded-2xl bg-[#faf8f5]/60 sm:h-[252px]"
      >
        {/* Slide 0: Polaroid Wall */}
        <div
          aria-hidden={activeIndex !== 0}
          className={`${slideBaseClass} gap-3 sm:gap-5 ${getSlideStateClass(0)}`}
        >
          <figure className="w-[136px] -rotate-3 rounded-2xl border border-[#e9e2d8] bg-white p-2 shadow-sm sm:w-[162px] sm:p-2.5">
            <div className="aspect-[4/3.4] overflow-hidden rounded-xl bg-[#f4eee6]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/samples/polaroids/first-dance.jpg"
                alt="Couple sharing their first dance under warm reception lights"
                className="h-full w-full object-cover"
              />
            </div>
            <figcaption className="mt-2 truncate text-[11px] font-medium text-[#1f1c1a] sm:text-xs">
              First Dance · 10:14 PM
            </figcaption>
          </figure>

          <figure className="w-[136px] translate-y-1.5 rotate-2 rounded-2xl border border-[#e9e2d8] bg-white p-2 shadow-sm sm:w-[162px] sm:p-2.5">
            <div className="aspect-[4/3.4] overflow-hidden rounded-xl bg-[#f4eee6]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/samples/polaroids/table-toast.jpg"
                alt="Wedding guests raising glasses for a toast at Table 4"
                className="h-full w-full object-cover"
              />
            </div>
            <figcaption className="mt-2 truncate text-[11px] font-medium text-[#1f1c1a] sm:text-xs">
              Table 4 · Maya &amp; Liam
            </figcaption>
          </figure>
        </div>

        {/* Slide 1: 4-Cut Photobooth */}
        <div
          aria-hidden={activeIndex !== 1}
          className={`${slideBaseClass} gap-5 sm:gap-8 ${getSlideStateClass(1)}`}
        >
          <div className="relative -rotate-3 rounded-xl border border-[#e9e2d8] bg-white p-1.5 shadow-sm sm:p-2">
            <span
              aria-hidden="true"
              className="absolute -top-2 left-1/2 h-3.5 w-10 -translate-x-1/2 -rotate-2 rounded-sm bg-[#e9dfd1]/90 shadow-[0_1px_2px_rgba(31,28,26,0.12)]"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/samples/strips/photobooth-sparklers.jpg"
              alt="4-cut photobooth strip of wedding guests with sparklers"
              className="h-[172px] w-auto rounded-lg object-cover sm:h-[196px]"
            />
          </div>

          <div className="relative translate-y-1 rotate-3 rounded-xl border border-[#e9e2d8] bg-white p-1.5 shadow-sm sm:p-2">
            <span
              aria-hidden="true"
              className="absolute -top-2 left-1/2 h-3.5 w-10 -translate-x-1/2 rotate-2 rounded-sm bg-[#e9dfd1]/90 shadow-[0_1px_2px_rgba(31,28,26,0.12)]"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/samples/strips/photobooth-best-dressed.jpg"
              alt="4-cut photobooth strip of best-dressed wedding guests"
              className="h-[172px] w-auto rounded-lg object-cover sm:h-[196px]"
            />
          </div>
        </div>

        {/* Slide 2: VHS Video Record */}
        <div
          aria-hidden={activeIndex !== 2}
          className={`${slideBaseClass} ${getSlideStateClass(2)}`}
        >
          <div className="relative h-[192px] w-full max-w-[300px] sm:h-[212px] sm:max-w-[404px]">
            {/* Retro TV / Video Player (Top-Right) */}
            <div className="ml-auto w-[216px] sm:w-[268px]">
              <div className="rounded-2xl border border-[#3a3430] bg-[#1f1c1a] p-1.5 shadow-lg sm:p-2">
                <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-[#141210]">
                  <video
                    ref={videoRef}
                    src="/samples/videos/vhs-wish.mp4"
                    poster="/samples/videos/vhs-poster.jpg"
                    autoPlay
                    muted
                    loop
                    playsInline
                    className="h-full w-full object-cover"
                    aria-label="Preview of Noah and Kenji's wedding video wish"
                  />
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded bg-[#141210]/75 px-1.5 py-0.5 font-mono text-[9px] font-medium tracking-wider text-[#faf8f5] uppercase backdrop-blur-[2px] sm:top-2 sm:left-2 sm:text-[10px]"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[#d9534f]" />
                    REC 00:08
                  </span>
                </div>
                <div
                  className="mt-1.5 flex items-center justify-between px-1"
                  aria-hidden="true"
                >
                  <span className="font-mono text-[9px] tracking-[0.18em] text-[#a89f96] uppercase">
                    WEDSNAP TV
                  </span>
                  <span className="h-1.5 w-1.5 rounded-full bg-[#6c7c6b]" />
                </div>
              </div>
            </div>

            {/* Compact VHS Cassette Tape (Bottom-Left) */}
            <div className="absolute bottom-0 left-0 z-10 w-[168px] -rotate-3 rounded-xl border border-[#3a3430] bg-[#262220] p-2 text-[#faf8f5] shadow-[0_10px_24px_-8px_rgba(31,28,26,0.45)] sm:w-[198px] sm:p-2.5">
              <div className="flex items-center justify-between gap-1.5">
                <span className="font-mono text-[9px] tracking-wider text-[#e9e2d8] uppercase sm:text-[10px]">
                  VHS · 0:08
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#b86b52] px-2 py-0.5 text-[9px] font-semibold text-white sm:text-[10px]">
                  <Play className="h-2 w-2 fill-current" aria-hidden="true" />
                  Play
                </span>
              </div>

              <div className="mt-1.5 rounded-md bg-[#faf8f5] px-2 py-1.5 text-[#1f1c1a] shadow-inner sm:mt-2 sm:px-2.5">
                <p className="truncate text-[10px] font-semibold sm:text-[11px]">
                  See You on the Dance Floor!
                </p>
                <p className="truncate text-[9px] text-[#665e57] sm:text-[10px]">
                  — Noah &amp; Kenji
                </p>
              </div>

              <div className="mt-2 flex items-center justify-center gap-3" aria-hidden="true">
                <span className="flex h-4 w-4 items-center justify-center rounded-full border border-[#665e57] bg-[#1a1715]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#e9e2d8]" />
                </span>
                <span className="h-2.5 w-10 rounded-full border border-[#3a3430] bg-[#1a1715]" />
                <span className="flex h-4 w-4 items-center justify-center rounded-full border border-[#665e57] bg-[#1a1715]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#e9e2d8]" />
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Slide 3: Voice / Vinyl Turntable */}
        <div
          aria-hidden={activeIndex !== 3}
          className={`${slideBaseClass} ${getSlideStateClass(3)}`}
        >
          <div className="relative w-[264px] rounded-2xl border border-[#3a3430] bg-[#2a2421] p-3 shadow-[0_14px_30px_-14px_rgba(31,28,26,0.45)] sm:w-[308px] sm:p-3.5">
            {/* Subtle power LED */}
            <span
              aria-hidden="true"
              className="absolute top-3 left-3 h-1.5 w-1.5 rounded-full bg-[#6c7c6b]"
            />

            {/* Pivoted metallic tonearm */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-2.5 right-3 z-20 flex flex-col items-center"
            >
              <span className="flex h-4 w-4 items-center justify-center rounded-full border border-[#665e57] bg-[#3a3430] shadow-sm">
                <span className="h-1.5 w-1.5 rounded-full bg-[#c9bfb4]" />
              </span>
              <span className="-mt-1 flex origin-top rotate-[40deg] flex-col items-center sm:rotate-[24deg]">
                <span className="h-12 w-1 rounded-full bg-gradient-to-b from-[#d6cfc7] via-[#9e948a] to-[#665e57] sm:h-[78px]" />
                <span className="-mt-0.5 h-2.5 w-2 rounded-sm bg-[#1f1c1a] ring-1 ring-[#c9bfb4]/50" />
              </span>
            </div>

            <div className="flex items-center gap-3 sm:gap-3.5">
              {/* Platter well */}
              <div className="relative h-[142px] w-[142px] shrink-0 rounded-full bg-[#1a1715] p-1.5 ring-1 ring-white/10 sm:h-[164px] sm:w-[164px]">
                <VinylDisc
                  guestName="Mom & Dad"
                  caption="Our Endless Love & Blessing"
                  durationLabel="0:12"
                  accentIndex={2}
                  compact
                  spinning={activeIndex === 3 && !prefersReducedMotion}
                />
              </div>

              {/* Compact voice readout */}
              <div className="flex min-w-0 flex-1 flex-col justify-end self-end pb-0.5 text-left">
                <div className="inline-flex w-fit items-center gap-1.5 rounded-full bg-[#b86b52]/20 px-2 py-0.5 text-[#f4eee6]">
                  <span className="flex h-3 items-end gap-0.5" aria-hidden="true">
                    {[
                      { heightClass: 'h-1.5', delay: '0ms' },
                      { heightClass: 'h-3', delay: '150ms' },
                      { heightClass: 'h-2', delay: '300ms' },
                      { heightClass: 'h-2.5', delay: '450ms' },
                    ].map((bar, barIndex) => (
                      <span
                        key={barIndex}
                        style={
                          activeIndex === 3 && !prefersReducedMotion
                            ? { animationDelay: bar.delay }
                            : undefined
                        }
                        className={`w-0.5 rounded-full bg-[#e6a48e] ${bar.heightClass} ${
                          activeIndex === 3 && !prefersReducedMotion ? 'animate-pulse' : ''
                        }`}
                      />
                    ))}
                  </span>
                  <span className="font-mono text-[10px] font-semibold tabular-nums">
                    0:12
                  </span>
                </div>

                <p className="mt-2 truncate text-xs font-semibold text-[#faf8f5]">
                  Mom &amp; Dad
                </p>
                <p className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-[#c9bfb4]">
                  &ldquo;Our Endless Love &amp; Blessing&rdquo;
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Choose preview mode"
        className="mt-3 flex items-center justify-center gap-1.5 sm:gap-2"
      >
        {PREVIEW_MODES.map((mode, index) => {
          const isActive = activeIndex === index;
          return (
            <button
              key={mode.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              aria-selected={isActive}
              tabIndex={isActive ? 0 : -1}
              onClick={() => handleSelectMode(index)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              className={`min-h-[44px] whitespace-nowrap rounded-full px-2.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:min-h-[36px] sm:px-3.5 ${
                isActive
                  ? 'bg-[#1f1c1a] text-[#faf8f5]'
                  : 'border border-[#e9e2d8] bg-[#faf8f5] text-[#665e57] hover:bg-[#f2e6df] hover:text-[#1f1c1a]'
              }`}
            >
              {mode.pillLabel}
            </button>
          );
        })}
      </div>
    </section>
  );
}
