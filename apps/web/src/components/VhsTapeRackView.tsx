'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Heart,
  Play,
  Video,
  X,
} from 'lucide-react';
import type { WeddingPhoto } from '@wedsnap/shared';
import { useDialogLightDismissFallback } from '@/lib/dialog';

interface VhsTapeRackViewProps {
  coupleNames: string;
  tapes: WeddingPhoto[];
  justSlidId: string | null;
  nextCursor: string | null;
  loadingMore: boolean;
  onLoadMore: () => void;
  onLike: (photoId: string) => void;
  onOpenRecorder: () => void;
}

export const CASSETTE_ACCENTS = [
  { bg: '#1b9aaa', text: '#1c1a18' }, // Retro teal (5.3:1 WCAG AA)
  { bg: '#b86b52', text: '#ffffff' }, // Terracotta
  { bg: '#6c7c6b', text: '#ffffff' }, // Sage
  { bg: '#c49a45', text: '#1c1a18' }, // Mustard
  { bg: '#a66868', text: '#ffffff' }, // Dusty rose
] as const;

type CarouselTier = 'desktop' | 'tablet' | 'mobile';
type PlayerPhase = 'inserting' | 'blooming' | 'playing' | 'ejecting';

interface CarouselViewport {
  tier: CarouselTier;
  cardWidth: number;
  cardHeight: number;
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
  cardWidth: 310,
  cardHeight: 194,
  stageMinHeight: 292,
  neighborShiftPct: 60,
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
      cardWidth: 268,
      cardHeight: 168,
      stageMinHeight: 258,
      neighborShiftPct: 60,
    };
  }
  return {
    tier: 'mobile',
    cardWidth: 224,
    cardHeight: 140,
    stageMinHeight: 228,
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

export function formatTapeDuration(durationMs?: number): string {
  if (!durationMs || !Number.isFinite(durationMs) || durationMs <= 0) {
    return '0:15';
  }
  const secs = Math.max(1, Math.round(durationMs / 1000));
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function CassetteScrew({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`pointer-events-none absolute flex h-2.5 w-2.5 items-center justify-center rounded-full border border-black/75 bg-[radial-gradient(circle_at_35%_35%,#e4e0d8_0%,#8e8982_62%,#4a4642_100%)] shadow-[0_1px_1px_rgba(255,255,255,0.18)] ${className}`}
    >
      <span className="h-[1px] w-1.5 rotate-45 bg-[#2a2725]/80" />
      <span className="absolute h-[1px] w-1.5 -rotate-45 bg-[#2a2725]/80" />
    </span>
  );
}

function CassetteReelGear({ compact }: { compact?: boolean }) {
  return (
    <svg
      viewBox="0 0 28 28"
      aria-hidden="true"
      focusable="false"
      className={`cassette-reel-gear shrink-0 ${compact ? 'h-5 w-5' : 'h-6 w-6 sm:h-7 sm:w-7'}`}
    >
      <circle cx="14" cy="14" r="12.5" fill="#2c2926" stroke="#4c4742" strokeWidth="1.2" />
      <circle cx="14" cy="14" r="9.2" fill="#d9d5ce" />
      <circle cx="14" cy="14" r="5.6" fill="#181614" />
      {/* 6 inner sprocket teeth */}
      <g fill="#d9d5ce">
        <rect x="13" y="5.8" width="2" height="2.6" rx="0.5" />
        <rect x="13" y="19.6" width="2" height="2.6" rx="0.5" />
        <rect x="13" y="5.8" width="2" height="2.6" rx="0.5" transform="rotate(60 14 14)" />
        <rect x="13" y="19.6" width="2" height="2.6" rx="0.5" transform="rotate(60 14 14)" />
        <rect x="13" y="5.8" width="2" height="2.6" rx="0.5" transform="rotate(120 14 14)" />
        <rect x="13" y="19.6" width="2" height="2.6" rx="0.5" transform="rotate(120 14 14)" />
      </g>
    </svg>
  );
}

export interface RetroCassetteTapeProps {
  title: string;
  guestName: string;
  durationLabel: string;
  accentIndex?: number;
  compact?: boolean;
}

export function RetroCassetteTape({
  title,
  guestName,
  durationLabel,
  accentIndex = 0,
  compact = false,
}: RetroCassetteTapeProps) {
  const accent = CASSETTE_ACCENTS[Math.abs(accentIndex) % CASSETTE_ACCENTS.length];

  return (
    <div className="cassette-shell relative aspect-[16/10] w-full overflow-hidden rounded-[10px] border border-[#0d0c0b] select-none">
      {/* 4 Tiny Corner Phillips Screws */}
      <CassetteScrew className="top-1.5 left-1.5" />
      <CassetteScrew className="top-1.5 right-1.5" />
      <CassetteScrew className="bottom-1.5 left-1.5" />
      <CassetteScrew className="right-1.5 bottom-1.5" />

      {/* Main Clipped Sticker Label */}
      <div className="cassette-label-clip absolute inset-x-[6.5%] top-[7%] bottom-[17.5%] flex flex-col overflow-hidden rounded-b-[3px] border border-black/45 shadow-[0_1px_2px_rgba(0,0,0,0.55)]">
        {/* 1. Top Ruled Cream Paper Label */}
        <div
          className={`cassette-ruled-paper flex flex-[1.06] flex-col justify-center overflow-hidden border-b border-black/15 ${
            compact ? 'px-2.5 py-0.5' : 'px-3 py-1'
          }`}
        >
          <p
            className={`font-serif-display truncate leading-tight font-semibold italic text-[#1f1c1a] ${
              compact ? 'text-[12px]' : 'text-[13px] sm:text-[14px]'
            }`}
          >
            {title}
          </p>
          <p
            className={`truncate leading-tight font-medium text-[#544d46] ${
              compact ? 'text-[9.5px]' : 'text-[10.5px] sm:text-[11px]'
            }`}
          >
            {guestName}
          </p>
        </div>

        {/* 2. Middle Warm-Silver Band + Recessed Twin-Reel Cutout */}
        <div className="grid flex-[1.12] grid-cols-[1fr_auto_1fr] items-center gap-1 bg-gradient-to-b from-[#d2cec6] via-[#c3bfb7] to-[#b5b0a7] px-2">
          {/* Left: SIDE A micro-label */}
          <div className="flex flex-col items-start justify-center leading-none text-[#1e1b18]">
            <span className="font-mono text-[7px] font-bold tracking-[0.12em] uppercase sm:text-[8px]">
              SIDE
            </span>
            <span className="mt-0.5 inline-flex h-3.5 w-3.5 items-center justify-center border border-[#1e1b18]/75 font-mono text-[8px] font-bold">
              A
            </span>
          </div>

          {/* Center: Dark Recessed Pill Cutout with Geared Reels + Tape-Counter Window */}
          <div className="flex items-center gap-1.5 rounded-full border border-[#3e3934] bg-[#161412] px-1.5 py-1 shadow-[inset_0_2px_5px_rgba(0,0,0,0.88),0_1px_0_rgba(255,255,255,0.3)]">
            <CassetteReelGear compact={compact} />

            {/* Translucent Center Tape-Counter Window with Vertical Tick Marks */}
            <div
              aria-hidden="true"
              className={`relative flex items-center justify-evenly overflow-hidden rounded-[2px] border border-[#4a443e] bg-gradient-to-b from-[#2b2724] via-[#1c1917] to-[#26221f] shadow-[inset_0_1px_4px_rgba(0,0,0,0.85)] ${
                compact ? 'h-5 w-10' : 'h-6 w-12 sm:h-7 sm:w-14'
              }`}
            >
              <span className="pointer-events-none absolute -left-3 h-10 w-5 rounded-full bg-[#3b2f26]/70" />
              <span className="pointer-events-none absolute -right-2.5 h-10 w-4 rounded-full bg-[#3b2f26]/60" />
              {[0, 1, 2, 3, 4].map((tick) => (
                <span
                  key={tick}
                  className="relative z-10 block h-2.5 w-[1px] bg-[#e9e3d8]/75"
                />
              ))}
              <span className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/10 to-transparent" />
            </div>

            <CassetteReelGear compact={compact} />
          </div>

          {/* Right: Duration stamp */}
          <div className="flex flex-col items-end justify-center leading-none text-[#1e1b18]">
            <span className="font-mono text-[9px] font-bold tracking-tight tabular-nums sm:text-[10px]">
              {durationLabel}
            </span>
            <span className="mt-0.5 font-mono text-[6.5px] font-semibold tracking-wider text-[#3d3833] uppercase sm:text-[7px]">
              HI-FI
            </span>
          </div>
        </div>

        {/* 3. Bottom Retro Colored Accent Stripe */}
        <div
          style={{ backgroundColor: accent.bg, color: accent.text }}
          className="flex flex-[0.6] items-center justify-between border-t border-black/15 px-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
        >
          <span className="font-mono text-[9px] font-extrabold tracking-[0.18em] uppercase sm:text-[10px]">
            WEDSNAP
          </span>
          <span className="font-mono text-[8px] font-bold tracking-[0.12em] uppercase opacity-90 sm:text-[9px]">
            LIVE · {durationLabel}
          </span>
        </div>
      </div>

      {/* Lower Trapezoidal Magnetic-Tape Bridge + Center Screw + Alignment Cutouts */}
      <div
        aria-hidden="true"
        className="cassette-bridge absolute bottom-0 left-1/2 flex h-[15.5%] w-[68%] -translate-x-1/2 items-center justify-between px-4 sm:px-5"
      >
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full border border-white/10 bg-[#0b0a09] shadow-inner" />
          <span className="h-1.5 w-2.5 rounded-[1px] bg-[#0b0a09] shadow-inner" />
        </div>
        <CassetteScrew className="relative !top-auto !right-auto !bottom-auto !left-auto" />
        <div className="flex items-center gap-2">
          <span className="h-1.5 w-2.5 rounded-[1px] bg-[#0b0a09] shadow-inner" />
          <span className="h-2 w-2 rounded-full border border-white/10 bg-[#0b0a09] shadow-inner" />
        </div>
      </div>
    </div>
  );
}

function ShelfPlinth({ compact = false }: { compact?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none relative mx-auto flex flex-col items-center ${
        compact ? 'w-[min(92%,420px)]' : 'w-[min(92%,560px)]'
      }`}
    >
      <div className="cassette-shelf-shadow h-3.5 w-[78%] rounded-full" />
      <div className="cassette-shelf-bar -mt-1.5 h-3 w-full rounded-full" />
    </div>
  );
}

export function VhsTapeRackView({
  coupleNames,
  tapes,
  justSlidId,
  nextCursor,
  loadingMore,
  onLoadMore,
  onLike,
  onOpenRecorder,
}: VhsTapeRackViewProps) {
  const playerDialogRef = useRef<HTMLDialogElement>(null);
  const playerVideoRef = useRef<HTMLVideoElement>(null);
  const phaseTimersRef = useRef<number[]>([]);
  const dragRef = useRef<CarouselDragState | null>(null);
  const didDragRef = useRef(false);
  const playerTitleId = useId();

  const [viewport, setViewport] = useState<CarouselViewport>(SSR_CAROUSEL_VIEWPORT);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [frontIndex, setFrontIndex] = useState(0);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [reducedFadeKey, setReducedFadeKey] = useState(0);
  const [hasNavigated, setHasNavigated] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [playerPhase, setPlayerPhase] = useState<PlayerPhase>('playing');
  const [switchOsdVisible, setSwitchOsdVisible] = useState(false);
  const [motionSessionKey, setMotionSessionKey] = useState(0);

  const tapeCount = tapes.length;
  const safeFrontIndex = tapeCount > 0 ? positiveMod(frontIndex, tapeCount) : 0;
  const frontTape = tapeCount > 0 ? tapes[safeFrontIndex] ?? null : null;
  const activeTape = activeIndex !== null ? tapes[activeIndex] ?? null : null;
  const isPlayerOpen = activeTape !== null;

  useDialogLightDismissFallback(playerDialogRef, isPlayerOpen);

  const clearPhaseTimers = useCallback(() => {
    for (const id of phaseTimersRef.current) {
      window.clearTimeout(id);
    }
    phaseTimersRef.current = [];
  }, []);

  const schedulePhaseTimer = useCallback((fn: () => void, delayMs: number) => {
    const id = window.setTimeout(fn, delayMs);
    phaseTimersRef.current.push(id);
  }, []);

  // Sync responsive tier & prefers-reduced-motion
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

  // Keep frontIndex valid when tapes array size changes
  useEffect(() => {
    if (tapeCount === 0) {
      setFrontIndex(0);
      return;
    }
    setFrontIndex((prev) => positiveMod(prev, tapeCount));
  }, [tapeCount]);

  // Align to newest cassette on just-recorded arrival
  useEffect(() => {
    if (!justSlidId || tapeCount === 0) return;
    const idx = tapes.findIndex((t) => t.id === justSlidId);
    if (idx < 0) return;
    setFrontIndex(idx);
    if (reducedMotion) {
      setReducedFadeKey((k) => k + 1);
    }
  }, [justSlidId, reducedMotion, tapeCount, tapes]);

  // Manage native <dialog> showModal / close lifecycle
  useEffect(() => {
    const dialog = playerDialogRef.current;
    if (!dialog) return;

    if (isPlayerOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isPlayerOpen && dialog.open) {
      dialog.close();
    }
  }, [isPlayerOpen]);

  // Clear pending timers on unmount
  useEffect(() => clearPhaseTimers, [clearPhaseTimers]);

  const stopPlayerPlayback = useCallback(() => {
    const video = playerVideoRef.current;
    if (video) {
      video.pause();
      video.currentTime = 0;
    }
  }, []);

  const handleClosePlayer = useCallback(() => {
    clearPhaseTimers();
    stopPlayerPlayback();
    setActiveIndex(null);
    setPlayerPhase('playing');
    setSwitchOsdVisible(false);
  }, [clearPhaseTimers, stopPlayerPlayback]);

  const stepBy = useCallback(
    (delta: number) => {
      if (tapeCount <= 1) return;
      setHasNavigated(true);
      setFrontIndex((prev) => positiveMod(prev + delta, tapeCount));
      if (reducedMotion) {
        setReducedFadeKey((k) => k + 1);
      }
    },
    [reducedMotion, tapeCount]
  );

  const handleSelectTape = useCallback(
    (index: number) => {
      if (didDragRef.current) return;
      clearPhaseTimers();
      setActiveIndex(index);
      setSwitchOsdVisible(false);

      if (prefersReducedMotion()) {
        setPlayerPhase('playing');
        schedulePhaseTimer(() => {
          playerVideoRef.current?.play().catch(() => {});
        }, 40);
        return;
      }

      // 0–350ms poised outside slot → 350–2050ms slow 1700ms motorized insert → 2050–2500ms CRT bloom → playing
      setMotionSessionKey((k) => k + 1);
      setPlayerPhase('inserting');

      schedulePhaseTimer(() => {
        setPlayerPhase('blooming');
      }, 2050);

      schedulePhaseTimer(() => {
        playerVideoRef.current?.play().catch(() => {});
      }, 2150);

      schedulePhaseTimer(() => {
        setPlayerPhase('playing');
      }, 2500);
    },
    [clearPhaseTimers, schedulePhaseTimer]
  );

  const handleSkipIntro = useCallback(() => {
    if (playerPhase !== 'inserting' && playerPhase !== 'blooming') return;
    clearPhaseTimers();
    setSwitchOsdVisible(false);
    setPlayerPhase('playing');
    playerVideoRef.current?.play().catch(() => {});
  }, [clearPhaseTimers, playerPhase]);

  const handleEjectTape = useCallback(() => {
    if (playerPhase === 'ejecting') return;

    if (prefersReducedMotion()) {
      playerDialogRef.current?.close();
      return;
    }

    clearPhaseTimers();
    playerVideoRef.current?.pause();
    setSwitchOsdVisible(false);
    setMotionSessionKey((k) => k + 1);
    setPlayerPhase('ejecting');

    // 120ms flap open + 1300ms slow motorized eject + 250ms visible pause = 1670ms
    schedulePhaseTimer(() => {
      playerDialogRef.current?.close();
    }, 1670);
  }, [clearPhaseTimers, playerPhase, schedulePhaseTimer]);

  const handleSwitchTape = useCallback(
    (nextIdx: number) => {
      if (playerPhase === 'ejecting') return;
      clearPhaseTimers();
      stopPlayerPlayback();
      setActiveIndex(nextIdx);
      setFrontIndex(positiveMod(nextIdx, tapeCount));
      setHasNavigated(true);
      setPlayerPhase('playing');

      if (!prefersReducedMotion()) {
        setSwitchOsdVisible(true);
        schedulePhaseTimer(() => {
          setSwitchOsdVisible(false);
        }, 320);
      } else {
        setSwitchOsdVisible(false);
      }

      schedulePhaseTimer(() => {
        playerVideoRef.current?.play().catch(() => {});
      }, 40);
    },
    [clearPhaseTimers, playerPhase, schedulePhaseTimer, stopPlayerPlayback, tapeCount]
  );

  // Keyboard Prev/Next: glides carousel when dialog is closed, switches tape when VCR dialog is open
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isPlayerOpen && activeIndex !== null) {
        if (e.key === 'ArrowLeft' && activeIndex > 0) {
          e.preventDefault();
          handleSwitchTape(activeIndex - 1);
        } else if (e.key === 'ArrowRight' && activeIndex < tapeCount - 1) {
          e.preventDefault();
          handleSwitchTape(activeIndex + 1);
        }
        return;
      }

      if (tapeCount <= 1) return;
      if (document.querySelector('dialog[open]')) return;
      const activeEl = document.activeElement;
      if (
        activeEl instanceof HTMLElement &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          activeEl.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepBy(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepBy(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeIndex, handleSwitchTape, isPlayerOpen, stepBy, tapeCount]);

  // Pointer / Touch horizontal drag-to-glide (preserves vertical page scroll)
  const handleStagePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (tapeCount <= 1 || reducedMotion) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (
      e.target instanceof Element &&
      e.target.closest('[data-carousel-control="true"]')
    ) {
      return;
    }

    didDragRef.current = false;
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: e.timeStamp,
      velocityX: 0,
      locked: 'none',
    };
  };

  const handleStagePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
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
        drag.locked = 'horizontal';
        didDragRef.current = true;
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignore if capture unavailable
        }
      } else {
        return;
      }
    }

    const maxDrag = viewport.cardWidth * 0.72;
    const clampedDx = Math.max(-maxDrag, Math.min(maxDrag, dx));
    setDragOffsetPx(clampedDx);
  };

  const finishStageDrag = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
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

  // Mount center, immediate neighbors, and receded edge slots for smooth circular wrap-around
  const layeredSlots = useMemo(() => {
    if (tapeCount === 0) return [];
    return tapes
      .map((tape, tapeIndex) => ({
        tape,
        tapeIndex,
        offset: shortestCircularOffset(tapeIndex, safeFrontIndex, tapeCount),
      }))
      .filter((item) => Math.abs(item.offset) <= 2);
  }, [safeFrontIndex, tapeCount, tapes]);

  const frontTitle = frontTape?.caption?.trim() || 'Wedding Wish';
  const liveAnnouncement =
    hasNavigated && frontTape
      ? `Cassette ${safeFrontIndex + 1} of ${tapeCount}: ${frontTitle} by ${frontTape.guestName}`
      : '';

  const isIntroPhase = playerPhase === 'inserting' || playerPhase === 'blooming';
  const isEjecting = playerPhase === 'ejecting';
  const isCassetteMoving = playerPhase === 'inserting' || playerPhase === 'ejecting';
  const loadLedBlinking = isCassetteMoving;
  const playLedOn = playerPhase === 'blooming' || playerPhase === 'playing';
  const osdText =
    playerPhase === 'inserting'
      ? 'INSERTING TAPE…'
      : playerPhase === 'ejecting'
        ? 'EJECTING…'
        : playerPhase === 'blooming' || switchOsdVisible
          ? 'PLAY ▶  SP  0:00'
          : null;

  return (
    <section
      role="region"
      aria-roledescription="carousel"
      aria-label="Wedding wish cassette carousel"
      className="rounded-3xl border border-[#d9cbb8] bg-[#e8dfd3] p-4 shadow-inner sm:p-6 lg:p-8"
    >
      {/* Polite screen-reader carousel status */}
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Carousel Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:mb-6">
        <div>
          <p className="text-[11px] font-semibold tracking-[0.2em] text-[#9c563f] uppercase">
            Wedding Video Wishes
          </p>
          <h2 className="font-serif-display text-xl font-semibold text-[#1f1c1a] sm:text-2xl">
            Cassette Carousel
          </h2>
        </div>

        <button
          type="button"
          onClick={onOpenRecorder}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
        >
          <Video className="h-4 w-4 shrink-0" aria-hidden="true" />
          Record a Wish
        </button>
      </div>

      {tapeCount === 0 ? (
        <div className="relative mx-auto my-4 flex max-w-2xl flex-col items-center pt-4 pb-2">
          <div className="relative z-10 mx-auto max-w-md rounded-2xl border border-[#d8c7b0]/90 bg-[#faf6ee]/95 px-6 py-8 text-center shadow-lg">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#1e1b18] text-[#faf6ee]">
              <Video className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="font-serif-display mt-4 text-xl font-semibold text-[#1f1c1a]">
              Place the first wedding wish on the shelf
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#665e57]">
              Record a 15-second toast or message for {coupleNames} and label your
              retro cassette tape.
            </p>
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                onClick={onOpenRecorder}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
              >
                <Video className="h-4 w-4" aria-hidden="true" />
                Record a Wish
              </button>
            </div>
          </div>
          <div className="mt-5 w-full">
            <ShelfPlinth compact />
          </div>
        </div>
      ) : (
        <>
          {/* Flat Layered Circular Cassette Carousel Stage (Zero rotateY Skewing) */}
          <div className="relative mx-auto max-w-5xl">
            {/* Desktop Flanking Prev / Next Controls (>= 44x44px) */}
            {tapeCount > 1 && (
              <>
                <button
                  type="button"
                  data-carousel-control="true"
                  onClick={() => stepBy(-1)}
                  aria-label="Previous cassette"
                  className="absolute top-[44%] left-0 z-40 hidden min-h-[44px] min-w-[44px] -translate-y-1/2 cursor-pointer touch-manipulation items-center justify-center rounded-full border border-[#d6c8b6] bg-[#fffdf9]/95 text-[#1f1c1a] shadow-md backdrop-blur-xs transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:inline-flex"
                >
                  <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  data-carousel-control="true"
                  onClick={() => stepBy(1)}
                  aria-label="Next cassette"
                  className="absolute top-[44%] right-0 z-40 hidden min-h-[44px] min-w-[44px] -translate-y-1/2 cursor-pointer touch-manipulation items-center justify-center rounded-full border border-[#d6c8b6] bg-[#fffdf9]/95 text-[#1f1c1a] shadow-md backdrop-blur-xs transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:inline-flex"
                >
                  <ChevronRight className="h-5 w-5" aria-hidden="true" />
                </button>
              </>
            )}

            {/* Flat Layered Stage + Subtle Oak Shelf Plinth */}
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
                'cassette-carousel-stage relative flex flex-col items-center justify-end overflow-hidden pt-6 pb-3 select-none sm:px-14',
                tapeCount > 1 && !reducedMotion
                  ? isDragging
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : '',
              ].join(' ')}
            >
              {/* Reduced-Motion Flat Single-Cassette Fallback */}
              {reducedMotion && frontTape ? (
                <div
                  key={`rm-${frontTape.id}-${reducedFadeKey}`}
                  style={{ width: `${viewport.cardWidth}px` }}
                  className="album-reduced-fade relative z-30 mb-4"
                >
                  <button
                    type="button"
                    data-carousel-control="true"
                    onClick={(e) => {
                      e.stopPropagation();
                      onLike(frontTape.id);
                    }}
                    aria-label={`Like "${frontTitle}" by ${frontTape.guestName} (${frontTape.likes} likes)`}
                    className="absolute -top-3.5 -right-3 z-30 inline-flex min-h-[44px] min-w-[44px] cursor-pointer touch-manipulation items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                  >
                    <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-[#24180e]/85 px-2.5 py-1 text-[11px] font-semibold text-[#faf6ee] shadow-sm transition hover:bg-[#24180e]">
                      <Heart
                        className={`h-3.5 w-3.5 ${
                          frontTape.likes > 0
                            ? 'fill-[#e39a82] text-[#e39a82]'
                            : 'text-[#e9dfd3]'
                        }`}
                        aria-hidden="true"
                      />
                      {frontTape.likes > 0 && (
                        <span className="tabular-nums">{frontTape.likes}</span>
                      )}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectTape(safeFrontIndex)}
                    aria-label={`Play "${frontTitle}" by ${frontTape.guestName}, ${formatTapeDuration(frontTape.durationMs)}`}
                    className="block w-full cursor-pointer touch-manipulation rounded-[10px] text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#b86b52]"
                  >
                    <RetroCassetteTape
                      title={frontTitle}
                      guestName={frontTape.guestName}
                      durationLabel={formatTapeDuration(frontTape.durationMs)}
                      accentIndex={safeFrontIndex}
                      compact={viewport.tier === 'mobile'}
                    />
                  </button>
                </div>
              ) : (
                /* Flat Layered Stack (100% Face-Forward, Zero Perspective Skew) */
                <div
                  className="relative z-20 mb-4 flex items-center justify-center"
                  style={{
                    width: `${viewport.cardWidth}px`,
                    height: `${viewport.cardHeight}px`,
                  }}
                >
                  {layeredSlots.map(({ tape, tapeIndex, offset }) => {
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
                    const yPx = isCenter ? 0 : isNeighbor ? 8 : 14;
                    const scale = isCenter ? 1 : isNeighbor ? 0.84 : 0.72;
                    const opacity = isCenter ? 1 : isNeighbor ? 0.78 : 0;
                    const zIndex = isCenter ? 30 : isNeighbor ? 20 : 10;
                    const dimAlpha = isCenter ? 0 : isNeighbor ? 0.14 : 0.25;

                    const durationLabel = formatTapeDuration(tape.durationMs);
                    const wishTitle = tape.caption?.trim() || 'Wedding Wish';
                    const isJustSlid = isCenter && tape.id === justSlidId;

                    return (
                      <div
                        key={tape.id}
                        role="group"
                        aria-roledescription="slide"
                        aria-label={`${tapeIndex + 1} of ${tapeCount}`}
                        aria-hidden={isReceded ? true : undefined}
                        style={{
                          transform: `translate3d(calc(${shiftPct}% + ${dragShiftPx}px), ${yPx}px, 0) scale(${scale})`,
                          opacity,
                          zIndex,
                          transition: isDragging ? 'none' : FLAT_LAYER_TRANSITION,
                        }}
                        className={[
                          'cassette-carousel-slot absolute inset-0',
                          isReceded ? 'pointer-events-none' : 'pointer-events-auto',
                        ].join(' ')}
                      >
                        {/* Isolated >= 44x44px Like Button (active center cassette only) */}
                        {isCenter && (
                          <button
                            type="button"
                            data-carousel-control="true"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              onLike(tape.id);
                            }}
                            aria-label={`Like "${wishTitle}" by ${tape.guestName} (${tape.likes} likes)`}
                            className="absolute -top-3.5 -right-3 z-30 inline-flex min-h-[44px] min-w-[44px] cursor-pointer touch-manipulation items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                          >
                            <span className="inline-flex items-center gap-1 rounded-full border border-white/20 bg-[#24180e]/85 px-2.5 py-1 text-[11px] font-semibold text-[#faf6ee] shadow-sm backdrop-blur-xs transition hover:bg-[#24180e]">
                              <Heart
                                className={`h-3.5 w-3.5 ${
                                  tape.likes > 0
                                    ? 'fill-[#e39a82] text-[#e39a82]'
                                    : 'text-[#e9dfd3]'
                                }`}
                                aria-hidden="true"
                              />
                              {tape.likes > 0 && (
                                <span className="tabular-nums">{tape.likes}</span>
                              )}
                            </span>
                          </button>
                        )}

                        <button
                          type="button"
                          tabIndex={isReceded ? -1 : 0}
                          onClick={() => {
                            if (didDragRef.current) return;
                            if (isCenter) {
                              handleSelectTape(tapeIndex);
                            } else if (isNeighbor) {
                              stepBy(offset);
                            }
                          }}
                          title={`${wishTitle} — ${tape.guestName} (${durationLabel})`}
                          aria-label={
                            isCenter
                              ? `Play "${wishTitle}" by ${tape.guestName}, ${durationLabel}`
                              : `Bring ${wishTitle} by ${tape.guestName} to center`
                          }
                          className={[
                            'relative block h-full w-full cursor-pointer touch-manipulation rounded-[10px] text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#b86b52]',
                            isCenter ? 'cassette-card cassette-card-active group' : '',
                            isJustSlid ? 'cassette-slide-in' : '',
                          ].join(' ')}
                        >
                          <RetroCassetteTape
                            title={wishTitle}
                            guestName={tape.guestName}
                            durationLabel={durationLabel}
                            accentIndex={tapeIndex}
                            compact={viewport.tier === 'mobile'}
                          />

                          {/* Subtle warm depth dim overlay on side/receded cassettes */}
                          {dimAlpha > 0 && (
                            <span
                              aria-hidden="true"
                              style={{ backgroundColor: `rgba(28, 22, 16, ${dimAlpha})` }}
                              className="pointer-events-none absolute inset-0 rounded-[10px]"
                            />
                          )}

                          {/* Play affordance pill centered on lower bridge */}
                          {isCenter && (
                            <span
                              aria-hidden="true"
                              className="pointer-events-none absolute bottom-1 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/20 bg-[#1c1a18]/90 px-2.5 py-0.5 text-[10px] leading-tight font-semibold tracking-wide text-[#faf6ee] opacity-95 shadow-xs transition group-hover:bg-[#b86b52] group-hover:opacity-100"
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

              {/* Subtle Grounded Warm-Oak Shelf Plinth */}
              <div className="relative z-0 w-full">
                <ShelfPlinth />
              </div>
            </div>

            {/* Active Front Cassette Metadata & Mobile Control Strip */}
            {frontTape && (
              <div className="mt-3 flex flex-col items-center gap-3 text-center">
                <div className="max-w-md px-2">
                  <p className="font-serif-display text-base font-semibold italic text-[#1f1c1a] sm:text-lg">
                    {frontTitle}
                  </p>
                  <p className="mt-0.5 text-xs text-[#665e57]">
                    {frontTape.guestName} · {formatTapeDuration(frontTape.durationMs)} ·{' '}
                    <span className="font-medium text-[#1f1c1a] tabular-nums">
                      {safeFrontIndex + 1} of {tapeCount}
                    </span>
                  </p>
                </div>

                {/* Mobile Prev / Play / Next Controls (>= 44x44px) */}
                {tapeCount > 1 && (
                  <div className="flex items-center justify-center gap-3 sm:hidden">
                    <button
                      type="button"
                      data-carousel-control="true"
                      onClick={() => stepBy(-1)}
                      aria-label="Previous cassette"
                      className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer touch-manipulation items-center justify-center rounded-full border border-[#d6c8b6] bg-[#fffdf9] text-[#1f1c1a] shadow-xs transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                    >
                      <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectTape(safeFrontIndex)}
                      className="inline-flex min-h-[44px] cursor-pointer touch-manipulation items-center justify-center gap-1.5 rounded-full bg-[#1f1c1a] px-5 text-xs font-semibold text-[#faf6ee] shadow-xs transition hover:bg-[#332e2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                      Play Tape
                    </button>
                    <button
                      type="button"
                      data-carousel-control="true"
                      onClick={() => stepBy(1)}
                      aria-label="Next cassette"
                      className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer touch-manipulation items-center justify-center rounded-full border border-[#d6c8b6] bg-[#fffdf9] text-[#1f1c1a] shadow-xs transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                    >
                      <ChevronRight className="h-5 w-5" aria-hidden="true" />
                    </button>
                  </div>
                )}

                <p className="text-xs text-[#7a7067]">
                  {tapeCount > 1
                    ? 'Swipe or tap a side cassette to glide · Tap the center tape to insert & play'
                    : 'Tap the cassette tape to insert into the VCR and play'}
                </p>
              </div>
            )}
          </div>

          {nextCursor && (
            <div className="mt-6 text-center">
              <button
                type="button"
                onClick={onLoadMore}
                disabled={loadingMore}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#d6c8b6] bg-[#fffdf9] px-7 py-2.5 text-sm font-medium text-[#1f1c1a] shadow-xs transition hover:bg-white disabled:opacity-60"
              >
                {loadingMore ? 'Loading more cassettes…' : 'Load More Cassettes'}
              </button>
            </div>
          )}
        </>
      )}

      {/* Retro CRT TV + Stacked VCR Deck <dialog> */}
      <dialog
        ref={playerDialogRef}
        aria-labelledby={playerTitleId}
        onClose={handleClosePlayer}
        {...({ closedby: 'any' } as Record<string, string>)}
        className="vcr-dialog w-full rounded-[28px]"
      >
        {activeTape && activeIndex !== null && (
          <div className="rounded-[28px] border border-[#dfd5c8] bg-[#f5efe6] p-3 shadow-2xl sm:p-4">
            {/* Stacked Hardware Unit: Walnut-Trimmed CRT TV atop Charcoal VCR Deck */}
            <div className="rounded-2xl border-2 border-[#6e4c30] bg-[#24201d] text-[#faf6ee] shadow-xl">
              {/* 1. Retro CRT TV Cabinet */}
              <div className="overflow-hidden rounded-t-[14px] border-b-2 border-[#161311] bg-[linear-gradient(180deg,#2e2824_0%,#231f1c_100%)] p-3 sm:p-4">
                <div className="mb-2.5 flex items-center justify-between gap-2 px-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      aria-hidden="true"
                      className={`h-2.5 w-2.5 rounded-full transition-colors ${
                        playLedOn
                          ? 'bg-[#7cf29c] shadow-[0_0_8px_rgba(124,242,156,0.85)]'
                          : 'vcr-led-blink bg-[#e5a93c] shadow-[0_0_8px_rgba(229,169,60,0.85)]'
                      }`}
                    />
                    <span className="font-mono text-[11px] font-semibold tracking-wider text-[#d4c8ba] uppercase">
                      WEDSNAP CRT · {formatTapeDuration(activeTape.durationMs)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => playerDialogRef.current?.close()}
                    aria-label="Close VCR player"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full bg-white/10 text-[#faf6ee] transition hover:bg-white/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e39a82]"
                  >
                    <X className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>

                {/* Curved CRT Glass Screen */}
                <div className="relative flex min-h-[200px] items-center justify-center overflow-hidden rounded-xl border-[3px] border-[#3d3632] bg-[#0e0f0e] shadow-[inset_0_0_24px_rgba(0,0,0,0.9)] sm:min-h-[240px]">
                  <video
                    key={activeTape.id}
                    ref={playerVideoRef}
                    src={activeTape.url}
                    poster={activeTape.posterUrl}
                    controls={!isCassetteMoving}
                    playsInline
                    autoPlay={playerPhase === 'playing'}
                    className={[
                      'max-h-[40dvh] w-full bg-[#0e0f0e] object-contain transition-opacity duration-[260ms] ease-out sm:max-h-[46dvh]',
                      isCassetteMoving ? 'opacity-0' : 'opacity-100',
                    ].join(' ')}
                  />

                  {/* Phosphor-Green VCR OSD */}
                  {osdText && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute top-3 left-3.5 z-20 font-mono text-xs font-bold tracking-[0.14em] text-[#7cf29c] [text-shadow:0_0_10px_rgba(124,242,156,0.75)] sm:text-sm"
                    >
                      {osdText}
                    </div>
                  )}

                  {/* Classic CRT Horizontal-Line Power-On Bloom */}
                  {playerPhase === 'blooming' && (
                    <div
                      key={`bloom-${motionSessionKey}`}
                      aria-hidden="true"
                      className="crt-power-bloom pointer-events-none absolute inset-0 z-20"
                    />
                  )}

                  {/* Retro CRT Power-Off Collapse Flash */}
                  {isEjecting && (
                    <div
                      key={`collapse-${motionSessionKey}`}
                      aria-hidden="true"
                      className="crt-power-collapse pointer-events-none absolute inset-0 z-20"
                    />
                  )}

                  {/* Subtle CRT Scanlines & Radial Vignette */}
                  <div
                    aria-hidden="true"
                    className="crt-scanlines pointer-events-none absolute inset-0 z-10 opacity-[0.16]"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 z-10 bg-[radial-gradient(circle_at_center,transparent_62%,rgba(0,0,0,0.42)_100%)]"
                  />

                  {/* Tap-to-Skip Overlay during Insert / Bloom */}
                  {isIntroPhase && (
                    <button
                      type="button"
                      onClick={handleSkipIntro}
                      aria-label="Skip cassette insert animation and play video now"
                      className="absolute inset-0 z-30 flex cursor-pointer items-end justify-end bg-transparent p-3 text-right focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#7cf29c]"
                    >
                      <span className="rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-[#d4c8ba]/90 backdrop-blur-xs">
                        Tap to skip
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* 2. Stacked Dark-Charcoal VCR Deck with Dedicated Visible Cassette Stage */}
              <div className="relative rounded-b-[14px] bg-[linear-gradient(180deg,#1d1a18_0%,#151311_100%)] px-3 pt-2.5 pb-3.5 sm:px-4 sm:pt-3 sm:pb-4">
                {/* VCR Status LEDs & Counter Bar */}
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[9px] font-bold tracking-[0.2em] text-[#8d8277] uppercase">
                    VHS HI-FI DECK
                  </span>

                  <div className="flex items-center gap-3">
                    <div className="flex items-center gap-3 font-mono text-[10px] font-semibold tracking-wider text-[#cfc4b6] uppercase">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 rounded-full ${
                            loadLedBlinking
                              ? 'vcr-led-blink bg-[#e5a93c] shadow-[0_0_8px_rgba(229,169,60,0.95)]'
                              : 'bg-[#463f38]'
                          }`}
                        />
                        LOAD
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 rounded-full ${
                            playLedOn
                              ? 'bg-[#7cf29c] shadow-[0_0_8px_rgba(124,242,156,0.9)]'
                              : 'bg-[#463f38]'
                          }`}
                        />
                        PLAY
                      </span>
                    </div>

                    <span className="rounded border border-[#35302b] bg-[#0e0d0c] px-2 py-0.5 font-mono text-[11px] font-bold tracking-widest text-[#7cf29c] tabular-nums">
                      {playerPhase === 'inserting'
                        ? '0:00'
                        : isEjecting
                          ? 'EJECT'
                          : formatTapeDuration(activeTape.durationMs)}
                    </span>
                  </div>
                </div>

                {/* Centered VCR Tape Mouth + Generous Unclipped Cassette Insertion/Ejection Stage */}
                <div className="relative mx-auto mt-2.5 w-[240px] sm:w-[264px]">
                  <div
                    onClick={isIntroPhase ? handleSkipIntro : undefined}
                    className={`relative h-11 w-full overflow-hidden rounded-lg border bg-[#080706] transition-all duration-200 sm:h-12 ${
                      isCassetteMoving
                        ? 'border-[#e5a93c]/65 shadow-[inset_0_5px_14px_rgba(0,0,0,0.95),0_0_16px_rgba(229,169,60,0.22)]'
                        : 'border-[#3a342f] shadow-[inset_0_4px_12px_rgba(0,0,0,0.92)]'
                    } ${isIntroPhase ? 'cursor-pointer' : ''}`}
                  >
                    {/* Subtle Warm Slot Interior Guide Glow when Open */}
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-x-3 bottom-1.5 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#e5a93c]/55 to-transparent transition-opacity duration-200 ${
                        isCassetteMoving ? 'opacity-100' : 'opacity-0'
                      }`}
                    />

                    {/* Hinged VHS HI-FI Slot Door */}
                    <div
                      aria-hidden="true"
                      className={[
                        'vcr-slot-flap pointer-events-none absolute inset-x-1 top-1 bottom-1 z-20 flex items-center justify-center rounded-[5px] border border-[#3e3832] bg-[linear-gradient(180deg,#2a2623_0%,#1c1917_55%,#141210_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]',
                        isCassetteMoving ? 'vcr-slot-flap-open' : '',
                      ].join(' ')}
                    >
                      <span className="font-mono text-[9px] font-bold tracking-[0.22em] text-[#a79b8e] uppercase">
                        ════ VHS HI-FI ════
                      </span>
                    </div>

                    {/* Upper Bezel Lip so Cassette Visibly Slides Under Top Rim */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 z-40 h-1.5 bg-[linear-gradient(180deg,#2c2723_0%,#141210_100%)] shadow-[0_2px_4px_rgba(0,0,0,0.75)]"
                    />
                  </div>

                  {/* Dedicated Visible Cassette Stage: Masked ONLY at Top VCR Mouth Lip (top-[6px]) */}
                  {isCassetteMoving && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-[6px] z-30 h-[186px] overflow-hidden sm:h-[202px]"
                    >
                      <div
                        key={`cassette-${playerPhase}-${motionSessionKey}`}
                        className={[
                          'mx-auto w-[212px] drop-shadow-[0_18px_28px_rgba(12,10,8,0.7)] sm:w-[232px]',
                          playerPhase === 'inserting' ? 'vcr-tape-insert' : 'vcr-tape-eject',
                        ].join(' ')}
                      >
                        <RetroCassetteTape
                          title={activeTape.caption?.trim() || 'Wedding Wish'}
                          guestName={activeTape.guestName}
                          durationLabel={formatTapeDuration(activeTape.durationMs)}
                          accentIndex={activeIndex}
                          compact
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* 3. Cream Label Strip + Tape Navigation, Like, Save & Eject */}
            <div
              className={`mt-3 flex flex-col gap-3 transition-opacity duration-200 ${
                isCassetteMoving ? 'pointer-events-none opacity-25' : 'opacity-100'
              }`}
            >
              <div className="rounded-xl border border-[#e3d9cc] bg-[#faf6ee] px-3.5 py-2.5 text-[#1f1c1a]">
                <h3
                  id={playerTitleId}
                  className="font-serif-display text-base font-semibold italic sm:text-lg"
                >
                  {activeTape.caption?.trim() || 'Wedding Wish'}
                </h3>
                <p className="text-xs text-[#665e57]">
                  Recorded by {activeTape.guestName} · Cassette {activeIndex + 1} of {tapeCount}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={activeIndex <= 0 || isEjecting}
                    onClick={() => handleSwitchTape(activeIndex - 1)}
                    aria-label="Previous cassette"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#d6c8b6] bg-white text-[#1f1c1a] transition hover:bg-[#faf6ee] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={activeIndex >= tapes.length - 1 || isEjecting}
                    onClick={() => handleSwitchTape(activeIndex + 1)}
                    aria-label="Next cassette"
                    className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#d6c8b6] bg-white text-[#1f1c1a] transition hover:bg-[#faf6ee] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onLike(activeTape.id)}
                    aria-label={`Like video wish by ${activeTape.guestName} (${activeTape.likes} likes)`}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[#d6c8b6] bg-white px-4 text-xs font-semibold text-[#1f1c1a] transition hover:bg-[#faf6ee] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                  >
                    <Heart
                      className={`h-4 w-4 ${
                        activeTape.likes > 0
                          ? 'fill-[#b86b52] text-[#b86b52]'
                          : 'text-[#b86b52]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="tabular-nums">{activeTape.likes}</span>
                  </button>

                  <a
                    href={activeTape.url}
                    download
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[#b86b52] px-4 text-xs font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Save
                  </a>

                  <button
                    type="button"
                    disabled={isEjecting}
                    onClick={handleEjectTape}
                    className="inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-full border border-[#24201d]/25 bg-[#24201d] px-4 text-xs font-semibold text-[#faf6ee] transition hover:bg-[#3a342f] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                  >
                    Eject
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
