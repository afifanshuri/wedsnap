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
  BookOpen,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  resolveEventTheme,
  type WeddingEvent,
  type WeddingPhoto,
} from '@wedsnap/shared';
import { AlbumCoverCard } from './AlbumCoverCard';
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
  onOpenPolaroid: () => void;
  onPageChange?: (spreadIndex: number) => void;
}

interface TurnState {
  id: number;
  phase: 'dragging' | 'animating';
  direction: 'forward' | 'backward';
  targetSpread: number;
  source: 'click' | 'drag';
  startDeg: number;
  targetDeg: number;
  startOffsetPct: number;
  targetOffsetPct: number;
  initialProgress: number;
  targetProgress: 0 | 1;
  initialVelocity: number; // progress / sec
  commit: boolean;
}

interface DragTracker {
  pointerId: number;
  turnId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastTime: number;
  velocityX: number;
  locked: 'none' | 'horizontal' | 'vertical' | 'rubber';
  direction: 'forward' | 'backward' | null;
  targetSpread: number;
  pageWidth: number;
  startDeg: number;
  targetDeg: number;
  currentDeg: number;
  startOffsetPct: number;
  targetOffsetPct: number;
  progress: number;
  rubberPx: number;
}

const SPRING_STIFFNESS = 210;
const SPRING_DAMPING = 22;
const SPRING_MASS = 1;
const RUBBER_STIFFNESS = 320;
const RUBBER_DAMPING = 24;
const MAX_RUBBER_PX = 18;
const MAX_OVERSHOOT_PROGRESS = 0.03;
const MAX_SPRING_VELOCITY = 5.5;
const CLICK_INITIAL_VELOCITY = 2.2;
const DESKTOP_PAGE_CAPACITIES = [3, 4, 4, 3, 3, 3, 4, 4] as const;
const SSR_DEFAULT_LAYOUT = { isDesktop: true, photosPerSpread: 7 };

interface DesktopSpread {
  spreadIndex: number;
  leftFolio: number;
  rightFolio: number;
  leftStart: number;
  leftCount: number;
  rightStart: number;
  rightCount: number;
  startPhotoIndex: number;
  endPhotoIndex: number;
}

interface ScrapbookSlotStyle {
  tiltDeg: number;
  wrapperClass: string;
}

function getDesktopPageCapacity(folio: number): 3 | 4 {
  return DESKTOP_PAGE_CAPACITIES[(Math.max(1, folio) - 1) % DESKTOP_PAGE_CAPACITIES.length];
}

function buildDesktopSpreads(photoCount: number): DesktopSpread[] {
  if (photoCount <= 0) {
    return [
      {
        spreadIndex: 1,
        leftFolio: 1,
        rightFolio: 2,
        leftStart: 0,
        leftCount: 0,
        rightStart: 0,
        rightCount: 0,
        startPhotoIndex: 0,
        endPhotoIndex: 0,
      },
    ];
  }

  const spreads: DesktopSpread[] = [];
  let cursor = 0;
  let spreadIndex = 1;

  while (cursor < photoCount) {
    const leftFolio = spreadIndex * 2 - 1;
    const rightFolio = spreadIndex * 2;
    const leftStart = cursor;
    const leftCount = Math.min(getDesktopPageCapacity(leftFolio), photoCount - cursor);
    cursor += leftCount;
    const rightStart = cursor;
    const rightCount = Math.min(getDesktopPageCapacity(rightFolio), photoCount - cursor);
    cursor += rightCount;

    spreads.push({
      spreadIndex,
      leftFolio,
      rightFolio,
      leftStart,
      leftCount,
      rightStart,
      rightCount,
      startPhotoIndex: leftStart,
      endPhotoIndex: cursor,
    });
    spreadIndex += 1;
  }

  return spreads;
}

function getScrapbookSlotStyle(
  count: number,
  folio: number,
  slot: number
): ScrapbookSlotStyle {
  const isOddFolio = folio % 2 === 1;

  if (count === 3) {
    if (isOddFolio) {
      // Variant 3A (2 + 1)
      const slots: ScrapbookSlotStyle[] = [
        { tiltDeg: -2.1, wrapperClass: 'max-w-[216px] xl:max-w-[236px] -translate-y-1.5' },
        { tiltDeg: 1.8, wrapperClass: 'max-w-[216px] xl:max-w-[236px] translate-y-1' },
        {
          tiltDeg: -1.1,
          wrapperClass: 'col-span-2 justify-self-center max-w-[228px] xl:max-w-[248px] translate-x-2',
        },
      ];
      return slots[slot] ?? slots[0];
    }
    // Variant 3B (1 + 2)
    const slots: ScrapbookSlotStyle[] = [
      {
        tiltDeg: 1.3,
        wrapperClass: 'col-span-2 justify-self-center max-w-[228px] xl:max-w-[248px] -translate-x-2',
      },
      { tiltDeg: -1.8, wrapperClass: 'max-w-[216px] xl:max-w-[236px] translate-y-1' },
      { tiltDeg: 2.0, wrapperClass: 'max-w-[216px] xl:max-w-[236px] -translate-y-1' },
    ];
    return slots[slot] ?? slots[0];
  }

  if (count >= 4) {
    // 4-Up (2x2 Balanced Scrapbook)
    const slots: ScrapbookSlotStyle[] = isOddFolio
      ? [
          { tiltDeg: -1.9, wrapperClass: 'max-w-[214px] xl:max-w-[234px] -translate-y-1.5' },
          { tiltDeg: 1.6, wrapperClass: 'max-w-[214px] xl:max-w-[234px] translate-y-1' },
          { tiltDeg: 1.3, wrapperClass: 'max-w-[214px] xl:max-w-[234px] -translate-y-0.5' },
          { tiltDeg: -1.7, wrapperClass: 'max-w-[214px] xl:max-w-[234px] translate-y-1.5' },
        ]
      : [
          { tiltDeg: 1.7, wrapperClass: 'max-w-[214px] xl:max-w-[234px] translate-y-1' },
          { tiltDeg: -1.5, wrapperClass: 'max-w-[214px] xl:max-w-[234px] -translate-y-1.5' },
          { tiltDeg: -1.4, wrapperClass: 'max-w-[214px] xl:max-w-[234px] translate-y-1' },
          { tiltDeg: 1.8, wrapperClass: 'max-w-[214px] xl:max-w-[234px] -translate-y-0.5' },
        ];
    return slots[slot] ?? slots[0];
  }

  if (count === 2) {
    return slot === 0
      ? { tiltDeg: isOddFolio ? -1.6 : 1.5, wrapperClass: 'max-w-[244px] -translate-y-1.5' }
      : { tiltDeg: isOddFolio ? 1.5 : -1.6, wrapperClass: 'max-w-[244px] translate-y-1.5' };
  }

  return {
    tiltDeg: isOddFolio ? -1.4 : 1.4,
    wrapperClass: 'max-w-[268px]',
  };
}

function getTurnAngles(direction: 'forward' | 'backward', isDesktop: boolean) {
  if (direction === 'forward') {
    return { startDeg: 0, targetDeg: -180 };
  }
  return isDesktop
    ? { startDeg: 0, targetDeg: 180 }
    : { startDeg: -180, targetDeg: 0 };
}

function getBookOffsetPct(spread: number, isDesktop: boolean): number {
  return isDesktop && spread === 0 ? -25 : 0;
}

function getViewportLayout() {
  if (typeof window === 'undefined') {
    return SSR_DEFAULT_LAYOUT;
  }
  const width = window.innerWidth;
  if (width >= 1024) return { isDesktop: true, photosPerSpread: 7 };
  return { isDesktop: false, photosPerSpread: 4 };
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
  const bookRef = useRef<HTMLDivElement | null>(null);
  const leafRef = useRef<HTMLDivElement | null>(null);
  const frontCurlRef = useRef<HTMLDivElement | null>(null);
  const backCurlRef = useRef<HTMLDivElement | null>(null);
  const underShadowRef = useRef<HTMLDivElement | null>(null);
  const openShadowRef = useRef<HTMLDivElement | null>(null);
  const closedShadowRef = useRef<HTMLDivElement | null>(null);
  const leftEdgeRef = useRef<HTMLDivElement | null>(null);
  const rightEdgeRef = useRef<HTMLDivElement | null>(null);
  const spineCreaseRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragTracker | null>(null);
  const didDragRef = useRef(false);
  const prevLayoutRef = useRef(SSR_DEFAULT_LAYOUT);
  const rafIdRef = useRef<number | null>(null);
  const rubberRafIdRef = useRef<number | null>(null);
  const turnSeqRef = useRef(0);
  const activeTurnIdRef = useRef<number | null>(null);
  const lastHandledStickVersionRef = useRef(0);

  const desktopSpreads = useMemo(() => buildDesktopSpreads(photos.length), [photos.length]);
  const totalSpreads = layout.isDesktop
    ? Math.max(1, desktopSpreads.length)
    : Math.max(1, Math.ceil(photos.length / layout.photosPerSpread));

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
    const prevLayout = prevLayoutRef.current;
    if (
      prevLayout.isDesktop !== layout.isDesktop ||
      prevLayout.photosPerSpread !== layout.photosPerSpread
    ) {
      prevLayoutRef.current = layout;
      setCurrentSpread((prev) => {
        if (prev === 0) return 0;
        const anchorPhotoIndex = prevLayout.isDesktop
          ? desktopSpreads[Math.min(prev - 1, desktopSpreads.length - 1)]?.startPhotoIndex ?? 0
          : (prev - 1) * prevLayout.photosPerSpread;

        if (layout.isDesktop) {
          const matched = desktopSpreads.find(
            (s) =>
              anchorPhotoIndex >= s.startPhotoIndex &&
              anchorPhotoIndex < Math.max(s.endPhotoIndex, s.startPhotoIndex + 1)
          );
          return matched ? matched.spreadIndex : desktopSpreads.length;
        }
        return Math.max(1, Math.floor(anchorPhotoIndex / layout.photosPerSpread) + 1);
      });
      setTurn(null);
    }
  }, [desktopSpreads, layout]);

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

  const clearTurnTimers = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    if (rubberRafIdRef.current !== null) {
      window.cancelAnimationFrame(rubberRafIdRef.current);
      rubberRafIdRef.current = null;
    }
  }, []);

  // Clear pending animation timers on unmount
  useEffect(() => clearTurnTimers, [clearTurnTimers]);

  // Jump cleanly to Page 1 whenever a guest posts a new Polaroid to stick into the album
  useEffect(() => {
    if (stickRequestVersion <= 0 || stickRequestVersion === lastHandledStickVersionRef.current) {
      return;
    }
    lastHandledStickVersionRef.current = stickRequestVersion;
    clearTurnTimers();
    activeTurnIdRef.current = null;
    setTurn(null);
    setCurrentSpread(1);
    setStickAnnouncement('Your Polaroid has been placed on Page 1 of the wedding album.');
    if (prefersReducedMotion) {
      setReducedFadeKey((k) => k + 1);
    }
  }, [clearTurnTimers, prefersReducedMotion, stickRequestVersion]);

  useEffect(() => {
    if (!justStuckPhotoId) {
      setStickAnnouncement('');
    }
  }, [justStuckPhotoId]);

  const applyTurnVisuals = useCallback(
    (
      progress: number,
      velocityProgressPerSec: number,
      direction: 'forward' | 'backward',
      startDeg: number,
      targetDeg: number,
      startOffsetPct: number,
      targetOffsetPct: number
    ) => {
      const clampedProgress = Math.max(0, Math.min(1, progress));
      const overshoot = progress - clampedProgress;
      const deg = startDeg + (targetDeg - startDeg) * clampedProgress;
      const bookOffsetPct =
        startOffsetPct + (targetOffsetPct - startOffsetPct) * clampedProgress;
      const arc = Math.sin(clampedProgress * Math.PI);

      // Subtle 3D paper lift peaking mid-turn (progress = 0.5)
      const liftPx = arc * 14;
      const liftScale = arc * 0.018;

      if (leafRef.current) {
        leafRef.current.style.transform = `rotateY(${deg.toFixed(3)}deg) translateZ(${liftPx.toFixed(2)}px) scale(${(1 + liftScale).toFixed(4)})`;
      }

      // Weighted hardcover book recoil peaking gently mid-turn + whole-book overshoot settle
      const velocityBoost = Math.min(1.4, 1 + Math.abs(velocityProgressPerSec) * 0.12);
      const recoilSign = direction === 'forward' ? -1 : 1;
      const maxRecoilDeg = layout.isDesktop ? 1.8 : 1.1;
      const overshootRecoilDeg = overshoot * recoilSign * (layout.isDesktop ? 28 : 18);
      const recoilDeg =
        recoilSign * Math.min(2.5, maxRecoilDeg * velocityBoost) * arc + overshootRecoilDeg;
      const bookScale = 1 - Math.abs(overshoot) * 0.25;

      if (bookRef.current) {
        if (arc === 0 && overshoot === 0) {
          bookRef.current.style.transform = layout.isDesktop
            ? `translateX(${bookOffsetPct}%)`
            : '';
        } else {
          const scalePart = overshoot !== 0 ? ` scale(${bookScale.toFixed(4)})` : '';
          bookRef.current.style.transform = layout.isDesktop
            ? `translateX(${bookOffsetPct.toFixed(3)}%) rotateY(${recoilDeg.toFixed(3)}deg)${scalePart}`
            : `rotateY(${recoilDeg.toFixed(3)}deg)${scalePart}`;
        }
      }

      const openChrome = Math.max(0, Math.min(1, 1 + bookOffsetPct / 25));
      const openChromeStr = String(openChrome);
      const closedChromeStr = String(1 - openChrome);
      if (openShadowRef.current) {
        openShadowRef.current.style.opacity = openChromeStr;
      }
      if (closedShadowRef.current) {
        closedShadowRef.current.style.opacity = closedChromeStr;
      }
      if (leftEdgeRef.current) {
        leftEdgeRef.current.style.opacity = openChromeStr;
      }
      if (rightEdgeRef.current) {
        rightEdgeRef.current.style.opacity = openChromeStr;
      }
      if (spineCreaseRef.current) {
        spineCreaseRef.current.style.opacity = openChromeStr;
      }

      // Dynamic curl & under-shadow opacities driven by progress + velocity
      const velocityFactor = Math.min(0.22, Math.abs(velocityProgressPerSec) * 0.04);
      const curl = Math.min(0.95, arc * (0.78 + velocityFactor));
      const under = Math.max(0, (1 - clampedProgress) * (0.24 + velocityFactor * 0.25));
      if (frontCurlRef.current) {
        frontCurlRef.current.style.opacity = curl.toFixed(3);
      }
      if (backCurlRef.current) {
        backCurlRef.current.style.opacity = curl.toFixed(3);
      }
      if (underShadowRef.current) {
        underShadowRef.current.style.opacity = under.toFixed(3);
      }
    },
    [layout.isDesktop]
  );

  const launchRubberSpringBack = useCallback(
    (initialRubberPx: number) => {
      if (rubberRafIdRef.current !== null) {
        window.cancelAnimationFrame(rubberRafIdRef.current);
        rubberRafIdRef.current = null;
      }

      const baseOffsetPct = getBookOffsetPct(currentSpread, layout.isDesktop);
      let x = initialRubberPx;
      let v = 0;
      let lastTime = performance.now();

      const step = (now: number) => {
        const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000));
        lastTime = now;

        const force = -RUBBER_STIFFNESS * x - RUBBER_DAMPING * v;
        v += (force / SPRING_MASS) * dt;
        x += v * dt;

        if (Math.abs(x) < 0.1 && Math.abs(v) < 0.5) {
          if (bookRef.current) {
            bookRef.current.style.transform = layout.isDesktop
              ? `translateX(${baseOffsetPct}%)`
              : '';
          }
          rubberRafIdRef.current = null;
          return;
        }

        if (bookRef.current) {
          bookRef.current.style.transform = layout.isDesktop
            ? `translateX(calc(${baseOffsetPct}% + ${x.toFixed(2)}px))`
            : `translateX(${x.toFixed(2)}px)`;
        }
        rubberRafIdRef.current = window.requestAnimationFrame(step);
      };

      rubberRafIdRef.current = window.requestAnimationFrame(step);
    },
    [currentSpread, layout.isDesktop]
  );

  const finalizeTurn = useCallback(
    (turnId: number, commit: boolean, targetSpread: number) => {
      if (activeTurnIdRef.current !== turnId) return;
      activeTurnIdRef.current = null;
      clearTurnTimers();
      if (commit) {
        setCurrentSpread(targetSpread);
      }
      setTurn(null);
    },
    [clearTurnTimers]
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
      const { startDeg, targetDeg } = getTurnAngles(direction, layout.isDesktop);
      const startOffsetPct = getBookOffsetPct(currentSpread, layout.isDesktop);
      const targetOffsetPct = getBookOffsetPct(clamped, layout.isDesktop);
      const turnId = ++turnSeqRef.current;
      activeTurnIdRef.current = turnId;
      clearTurnTimers();

      setTurn({
        id: turnId,
        phase: 'animating',
        direction,
        targetSpread: clamped,
        source: 'click',
        startDeg,
        targetDeg,
        startOffsetPct,
        targetOffsetPct,
        initialProgress: 0,
        targetProgress: 1,
        initialVelocity: CLICK_INITIAL_VELOCITY,
        commit: true,
      });
    },
    [
      clearTurnTimers,
      currentSpread,
      layout.isDesktop,
      onClearJustStuck,
      prefersReducedMotion,
      totalSpreads,
      turn,
    ]
  );

  // Damped harmonic spring loop driving page-turn & snap-back physics at 60/120fps
  useEffect(() => {
    if (!turn || turn.phase !== 'animating' || prefersReducedMotion) return;

    const {
      id: turnId,
      direction,
      targetSpread,
      startDeg,
      targetDeg,
      startOffsetPct,
      targetOffsetPct,
      initialProgress,
      targetProgress,
      initialVelocity,
      commit,
    } = turn;

    let x = initialProgress;
    let v = initialVelocity;
    let lastTime = performance.now();
    const startTime = lastTime;

    applyTurnVisuals(x, v, direction, startDeg, targetDeg, startOffsetPct, targetOffsetPct);

    const step = (now: number) => {
      if (activeTurnIdRef.current !== turnId) return;

      const dt = Math.min(0.032, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      const displacement = x - targetProgress;
      const acceleration = (-SPRING_STIFFNESS * displacement - SPRING_DAMPING * v) / SPRING_MASS;
      v += acceleration * dt;
      x += v * dt;

      // Clamp overshoot cleanly so rotateY never glitches past physical paper settle
      if (x > 1 + MAX_OVERSHOOT_PROGRESS) {
        x = 1 + MAX_OVERSHOOT_PROGRESS;
        if (v > 0) v *= -0.25;
      } else if (x < -MAX_OVERSHOOT_PROGRESS) {
        x = -MAX_OVERSHOOT_PROGRESS;
        if (v < 0) v *= -0.25;
      }

      applyTurnVisuals(x, v, direction, startDeg, targetDeg, startOffsetPct, targetOffsetPct);

      const settled =
        (Math.abs(x - targetProgress) < 0.003 && Math.abs(v) < 0.03) ||
        now - startTime > 1200;

      if (settled) {
        applyTurnVisuals(
          targetProgress,
          0,
          direction,
          startDeg,
          targetDeg,
          startOffsetPct,
          targetOffsetPct
        );
        finalizeTurn(turnId, commit, targetSpread);
        return;
      }

      rafIdRef.current = window.requestAnimationFrame(step);
    };

    rafIdRef.current = window.requestAnimationFrame(step);

    return () => {
      if (rafIdRef.current !== null) {
        window.cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [applyTurnVisuals, finalizeTurn, prefersReducedMotion, turn?.id, turn?.phase]);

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

    if (rubberRafIdRef.current !== null) {
      window.cancelAnimationFrame(rubberRafIdRef.current);
      rubberRafIdRef.current = null;
    }

    const rect = stageRef.current?.getBoundingClientRect();
    const pageWidth = rect ? (layout.isDesktop ? rect.width / 2 : rect.width) : 360;

    didDragRef.current = false;
    dragRef.current = {
      pointerId: e.pointerId,
      turnId: 0,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastTime: e.timeStamp,
      velocityX: 0,
      locked: 'none',
      direction: null,
      targetSpread: currentSpread,
      pageWidth: Math.max(180, pageWidth),
      startDeg: 0,
      targetDeg: 0,
      currentDeg: 0,
      startOffsetPct: 0,
      targetOffsetPct: 0,
      progress: 0,
      rubberPx: 0,
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    const dt = Math.max(1, e.timeStamp - drag.lastTime);
    const instantVelocity = (e.clientX - drag.lastX) / dt;
    drag.velocityX = drag.velocityX * 0.3 + instantVelocity * 0.7;
    drag.lastX = e.clientX;
    drag.lastTime = e.timeStamp;

    if (drag.locked === 'vertical') return;

    let justLocked = false;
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
          if (prefersReducedMotion) {
            drag.locked = 'vertical';
            return;
          }
          drag.locked = 'rubber';
          didDragRef.current = true;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore if capture unavailable
          }
        } else {
          const { startDeg, targetDeg } = getTurnAngles(direction, layout.isDesktop);
          drag.locked = 'horizontal';
          drag.direction = direction;
          drag.targetSpread = targetSpread;
          drag.startDeg = startDeg;
          drag.targetDeg = targetDeg;
          drag.startOffsetPct = getBookOffsetPct(currentSpread, layout.isDesktop);
          drag.targetOffsetPct = getBookOffsetPct(targetSpread, layout.isDesktop);
          didDragRef.current = true;
          justLocked = true;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore if capture unavailable
          }
        }
      } else {
        return;
      }
    }

    if (drag.locked === 'rubber') {
      const overscrollDx =
        currentSpread === 0 ? Math.max(0, dx) : Math.min(0, dx);
      const sign = overscrollDx >= 0 ? 1 : -1;
      const rubberPx = sign * MAX_RUBBER_PX * (1 - Math.exp(-Math.abs(overscrollDx) / 90));
      drag.rubberPx = rubberPx;
      const baseOffsetPct = getBookOffsetPct(currentSpread, layout.isDesktop);
      if (bookRef.current) {
        bookRef.current.style.transform = layout.isDesktop
          ? `translateX(calc(${baseOffsetPct}% + ${rubberPx.toFixed(2)}px))`
          : `translateX(${rubberPx.toFixed(2)}px)`;
      }
      return;
    }

    if (!drag.direction) return;
    const signedDelta = drag.direction === 'forward' ? -dx : dx;
    const progress = Math.max(0, Math.min(1, signedDelta / drag.pageWidth));
    const currentDeg = drag.startDeg + (drag.targetDeg - drag.startDeg) * progress;
    drag.progress = progress;
    drag.currentDeg = currentDeg;

    if (prefersReducedMotion) return;

    const signedVelocityPxPerMs = drag.direction === 'forward' ? -drag.velocityX : drag.velocityX;
    const velocityProgressPerSec = Math.max(
      -MAX_SPRING_VELOCITY,
      Math.min(MAX_SPRING_VELOCITY, (signedVelocityPxPerMs * 1000) / drag.pageWidth)
    );

    if (justLocked) {
      const turnId = ++turnSeqRef.current;
      drag.turnId = turnId;
      activeTurnIdRef.current = turnId;
      const clampedInitialProgress = Math.min(0.99, Math.max(0.01, progress));
      setTurn({
        id: turnId,
        phase: 'dragging',
        direction: drag.direction,
        targetSpread: drag.targetSpread,
        source: 'drag',
        startDeg: drag.startDeg,
        targetDeg: drag.targetDeg,
        startOffsetPct: drag.startOffsetPct,
        targetOffsetPct: drag.targetOffsetPct,
        initialProgress: clampedInitialProgress,
        targetProgress: 0,
        initialVelocity: 0,
        commit: false,
      });
    } else {
      // Direct GPU DOM mutation: 0 React re-renders during drag
      applyTurnVisuals(
        progress,
        velocityProgressPerSec,
        drag.direction,
        drag.startDeg,
        drag.targetDeg,
        drag.startOffsetPct,
        drag.targetOffsetPct
      );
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

    if (drag.locked === 'rubber') {
      window.setTimeout(() => {
        didDragRef.current = false;
      }, 50);
      launchRubberSpringBack(drag.rubberPx);
      return;
    }

    if (drag.locked !== 'horizontal' || !drag.direction) return;

    const dx = e.clientX - drag.startX;
    const signedDelta = drag.direction === 'forward' ? -dx : dx;
    const progress = Math.max(0, Math.min(1, signedDelta / drag.pageWidth));
    const currentDeg = drag.startDeg + (drag.targetDeg - drag.startDeg) * progress;
    const releaseIdleMs = Math.max(0, e.timeStamp - drag.lastTime);
    const effectiveVelocityX = releaseIdleMs > 60 ? 0 : drag.velocityX;
    const signedVelocity = drag.direction === 'forward' ? -effectiveVelocityX : effectiveVelocityX;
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

    const finalDeg = shouldCommit ? drag.targetDeg : drag.startDeg;
    const remainingDeg = Math.abs(finalDeg - currentDeg);

    if (remainingDeg < 0.5 && Math.abs(signedVelocity) < 0.15) {
      finalizeTurn(drag.turnId, shouldCommit, drag.targetSpread);
      return;
    }

    const injectedVelocity = Math.max(
      -MAX_SPRING_VELOCITY,
      Math.min(MAX_SPRING_VELOCITY, (signedVelocity * 1000) / drag.pageWidth)
    );

    clearTurnTimers();
    setTurn({
      id: drag.turnId,
      phase: 'animating',
      direction: drag.direction,
      targetSpread: drag.targetSpread,
      source: 'drag',
      startDeg: drag.startDeg,
      targetDeg: drag.targetDeg,
      startOffsetPct: drag.startOffsetPct,
      targetOffsetPct: drag.targetOffsetPct,
      initialProgress: progress,
      targetProgress: shouldCommit ? 1 : 0,
      initialVelocity: injectedVelocity,
      commit: shouldCommit,
    });
  };

  const handleSelectPhotoSafe = useCallback(
    (photoIndex: number) => {
      if (didDragRef.current) return;
      onSelectPhoto(photoIndex);
    },
    [onSelectPhoto]
  );

  const handleJumpClick = () => {
    clearTurnTimers();
    activeTurnIdRef.current = null;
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

  const resolvedAlbumTheme = useMemo(
    () => resolveEventTheme(event.themeConfig).album,
    [event.themeConfig]
  );

  // Render Embossed Wedding Book Cover (shared WYSIWYG component)
  const renderCover = (interactive: boolean) => (
    <AlbumCoverCard
      coupleNames={event.coupleNames}
      eventDate={event.eventDate}
      location={event.location}
      welcomeMessage={event.welcomeMessage}
      totalCount={totalCount}
      theme={resolvedAlbumTheme}
      interactive={interactive}
      onOpenAlbum={
        interactive
          ? () => {
              if (!didDragRef.current) goToSpread(1);
            }
          : undefined
      }
    />
  );

  // Render Load More card for the final page when additional pages exist
  const renderEndCard = (compact: boolean) => {
    if (!nextCursor) return null;

    return (
      <div
        className={[
          'rounded-xl border border-dashed border-[#d8cbb9] bg-[#faf6ef]/90',
          compact
            ? 'flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 text-left'
            : 'flex flex-col items-center justify-center px-5 py-7 text-center',
        ].join(' ')}
      >
        <div className={compact ? 'flex items-center gap-2' : 'flex flex-col items-center'}>
          <BookOpen className="h-4 w-4 shrink-0 text-[#b86b52]" aria-hidden="true" />
          <p className="font-serif-display text-sm font-medium text-[#1f1c1a]">
            More wedding memories await
          </p>
        </div>
        <button
          type="button"
          data-no-flip="true"
          disabled={loadingMore}
          onClick={(e) => {
            e.stopPropagation();
            onLoadMore();
          }}
          className={[
            'inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-full bg-[#b86b52] px-5 py-2 text-xs font-semibold text-white transition hover:bg-[#9e533b] disabled:opacity-60',
            compact ? '' : 'mt-3',
          ].join(' ')}
        >
          {loadingMore ? 'Opening more pages…' : 'Load More Pages'}
        </button>
      </div>
    );
  };

  // Render one half of a Desktop spread ('left' or 'right') with organic 3-up / 4-up scrapbook collage
  const renderDesktopHalf = (
    spreadIndex: number,
    side: 'left' | 'right',
    interactive: boolean,
    eagerSync = false
  ) => {
    const spread = desktopSpreads[Math.max(0, spreadIndex - 1)];
    const start = spread
      ? side === 'left'
        ? spread.leftStart
        : spread.rightStart
      : 0;
    const count = spread
      ? side === 'left'
        ? spread.leftCount
        : spread.rightCount
      : 0;
    const halfItems = photos.slice(start, start + count).map((photo, offset) => ({
      photo,
      globalIndex: start + offset,
    }));
    const folio = side === 'left' ? spreadIndex * 2 - 1 : spreadIndex * 2;
    const isFinalRightPage = side === 'right' && spreadIndex === totalSpreads;
    const isScrapbookGrid = halfItems.length >= 3;
    const isTwoCol = isScrapbookGrid || halfItems.length === 2;

    return (
      <div
        className={[
          'relative flex h-full w-full flex-col justify-between overflow-hidden bg-[var(--album-page-bg)] px-5 pt-4 pb-3 xl:px-7 xl:pt-5 xl:pb-3.5',
          side === 'left'
            ? 'rounded-l-2xl border border-[#e2d8ca] border-r-[#ece4d8]/80'
            : 'rounded-r-2xl border border-l-0 border-[#e2d8ca]',
        ].join(' ')}
      >
        <div
          className={[
            'grid flex-1 items-center content-center',
            isTwoCol
              ? 'grid-cols-2 gap-x-3.5 gap-y-3 xl:gap-x-5 xl:gap-y-3.5'
              : 'grid-cols-1 gap-3.5',
          ].join(' ')}
        >
          {halfItems.map(({ photo, globalIndex }, slot) => {
            const slotStyle = getScrapbookSlotStyle(halfItems.length, folio, slot);

            return (
              <div
                key={photo.id}
                className={`mx-auto w-full ${slotStyle.wrapperClass}`}
              >
                <PolaroidCard
                  photo={photo}
                  variant="album"
                  density={isScrapbookGrid ? 'scrapbook' : 'compact'}
                  tiltDeg={slotStyle.tiltDeg}
                  priority={spreadIndex === 1 && globalIndex < 2}
                  eagerSync={eagerSync}
                  isJustStuck={Boolean(
                    interactive && justStuckPhotoId && photo.id === justStuckPhotoId && spreadIndex === 1
                  )}
                  onSelect={() => {
                    if (interactive) handleSelectPhotoSafe(globalIndex);
                  }}
                />
              </div>
            );
          })}

          {isFinalRightPage && nextCursor && halfItems.length <= 2 && (
            <div
              className={
                halfItems.length === 0
                  ? 'mx-auto w-full max-w-[300px]'
                  : isTwoCol
                    ? 'col-span-2 mx-auto w-full'
                    : 'mx-auto w-full max-w-[280px]'
              }
            >
              {renderEndCard(halfItems.length > 0)}
            </div>
          )}
        </div>

        {isFinalRightPage && nextCursor && halfItems.length >= 3 && (
          <div className="mt-2.5 w-full">{renderEndCard(true)}</div>
        )}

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

  // Render a single Mobile/Tablet page (2x2 Polaroid grid: 3-4 Polaroids per page)
  const renderMobilePage = (
    spreadIndex: number,
    interactive: boolean,
    eagerSync = false
  ) => {
    const items = getSpreadPhotos(spreadIndex);
    const isFinalPage = spreadIndex === totalSpreads;

    return (
      <div className="relative flex h-full w-full min-w-0 flex-col justify-between overflow-hidden rounded-l-md rounded-r-2xl border border-[#e5dccf] bg-[var(--album-page-bg)] px-3 py-3 pl-4 sm:px-5 sm:py-4 sm:pl-6">
        {/* Subtle left spine crease */}
        <div
          aria-hidden="true"
          className="album-mobile-spine pointer-events-none absolute inset-y-0 left-0 w-3.5"
        />

        <div className="my-auto grid min-w-0 grid-cols-2 items-start gap-2.5 sm:gap-3">
          {items.map(({ photo, globalIndex }, slot) => (
            <div
              key={photo.id}
              className={[
                'mx-auto w-full min-w-0',
                slot % 2 === 0 ? '-translate-y-0.5' : 'translate-y-0.5',
              ].join(' ')}
            >
              <PolaroidCard
                photo={photo}
                variant="album"
                density="scrapbook"
                tiltDeg={(spreadIndex + slot) % 2 === 1 ? -1.1 : 1.1}
                priority={spreadIndex === 1 && globalIndex < 4}
                eagerSync={eagerSync}
                isJustStuck={Boolean(
                  interactive && justStuckPhotoId && photo.id === justStuckPhotoId && spreadIndex === 1
                )}
                onSelect={() => {
                  if (interactive) handleSelectPhotoSafe(globalIndex);
                }}
              />
            </div>
          ))}

          {isFinalPage && nextCursor && (
            <div className="col-span-2 mx-auto w-full">
              {renderEndCard(true)}
            </div>
          )}
        </div>

        <div className="mt-1.5 flex min-w-0 shrink-0 items-center justify-between gap-2 text-[#8a8076] sm:mt-2">
          <span className="font-serif-display shrink-0 text-xs">{spreadIndex}</span>
          <span className="truncate text-[11px] text-[#8a8076]">Swipe left to browse album</span>
        </div>

        {/* Right stacked paper edge */}
        <div
          aria-hidden="true"
          className="album-paper-edge-right pointer-events-none absolute inset-y-0 right-0 w-1.5 border-l border-[#e7dfd3]"
        />
      </div>
    );
  };

  const isDesktopClosedIdle = layout.isDesktop && currentSpread === 0 && !turn;
  const isDesktopOpeningFromCover = Boolean(
    layout.isDesktop && turn && currentSpread === 0 && turn.direction === 'forward'
  );
  const isDesktopClosingToCover = Boolean(
    layout.isDesktop && turn && turn.direction === 'backward' && turn.targetSpread === 0
  );
  const isLeftBaseTransparent =
    isDesktopClosedIdle || isDesktopOpeningFromCover || isDesktopClosingToCover;
  const initialTurnProgress = turn ? turn.initialProgress : 0;
  const initialLeafDeg = turn
    ? turn.startDeg + (turn.targetDeg - turn.startDeg) * initialTurnProgress
    : 0;
  const desktopBookOffsetPct = turn
    ? turn.startOffsetPct + (turn.targetOffsetPct - turn.startOffsetPct) * initialTurnProgress
    : getBookOffsetPct(currentSpread, layout.isDesktop);
  const openChromeOpacity = Math.max(0, Math.min(1, 1 + desktopBookOffsetPct / 25));
  const initialCurlOpacity = Math.sin(initialTurnProgress * Math.PI) * 0.78;
  const initialUnderOpacity = (1 - initialTurnProgress) * 0.24;

  return (
    <section
      role="region"
      aria-label="Wedding photo album"
      className="mx-auto flex w-full max-w-6xl flex-col items-center overflow-x-clip"
    >
      {/* Screen-reader polite page & album-stick announcement */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {stickAnnouncement || pageStatus.announcement}
      </div>

      {/* Non-jarring Live SSE pill when viewing inner pages */}
      {pendingNewCount > 0 && (
        <div className="mb-3 flex justify-center" aria-live="polite">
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
        </div>
      )}

      {/* 3D Book Stage (constant geometry across Cover & Open Spreads) */}
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishDrag(e, false)}
        onPointerCancel={(e) => finishDrag(e, true)}
        style={{ touchAction: 'pan-y' }}
        className={[
          'relative w-full select-none',
          layout.isDesktop
            ? 'max-w-6xl'
            : 'max-w-[440px] sm:max-w-[540px]',
        ].join(' ')}
      >
        {/* DESKTOP VIEW (>= 1024px) — Static 3D perspective stage wrapping GPU sliding book */}
        {layout.isDesktop ? (
          <div className="album-stage w-full">
            <div
              ref={bookRef}
              key={prefersReducedMotion ? `spread-${currentSpread}-${reducedFadeKey}` : 'desktop-book'}
              style={{
                transform: `translateX(${desktopBookOffsetPct}%)`,
              }}
              className={[
                'album-book-slide relative grid h-[410px] sm:h-[480px] lg:h-[580px] xl:h-[610px] w-full grid-cols-2',
                prefersReducedMotion ? 'album-reduced-fade' : '',
              ].join(' ')}
            >
              {/* Book Drop Shadows (always mounted; crossfade smoothly to prevent 1-frame snap) */}
              <div
                ref={closedShadowRef}
                aria-hidden="true"
                style={{
                  opacity: 1 - openChromeOpacity,
                }}
                className="album-book-shadow pointer-events-none absolute inset-y-0 left-1/2 right-0 z-0 rounded-l-md rounded-r-2xl"
              />
              <div
                ref={openShadowRef}
                aria-hidden="true"
                style={{
                  opacity: openChromeOpacity,
                }}
                className="album-book-shadow pointer-events-none absolute inset-0 z-0 rounded-2xl"
              />

              {/* Outer left & right stacked paper edges (smooth opacity fade) */}
              <div
                ref={leftEdgeRef}
                aria-hidden="true"
                style={{
                  opacity: openChromeOpacity,
                }}
                className="album-paper-edge-left pointer-events-none absolute inset-y-2 -left-1.5 z-0 w-1.5 rounded-l-md border border-r-0 border-[#dfd5c8]"
              />
              <div
                ref={rightEdgeRef}
                aria-hidden="true"
                style={{
                  opacity: openChromeOpacity,
                }}
                className="album-paper-edge-right pointer-events-none absolute inset-y-2 -right-1.5 z-0 w-1.5 rounded-r-md border border-l-0 border-[#dfd5c8]"
              />

              {/* Layer 1: Static Left Base Page (100% transparent when on/turning to/from Cover) */}
              {isLeftBaseTransparent ? (
                <div aria-hidden="true" className="pointer-events-none relative z-10 h-full overflow-hidden" />
              ) : (
                <div className="relative z-10 h-full overflow-hidden rounded-l-2xl">
                  {turn ? (
                    turn.direction === 'forward' ? (
                      renderDesktopHalf(currentSpread, 'left', false, true)
                    ) : (
                      renderDesktopHalf(turn.targetSpread, 'left', false, true)
                    )
                  ) : (
                    renderDesktopHalf(currentSpread, 'left', true)
                  )}

                  {/* Cast shadow on revealed left base page during backward turn between open spreads */}
                  {turn && turn.direction === 'backward' && turn.targetSpread > 0 && !prefersReducedMotion && (
                    <div
                      ref={underShadowRef}
                      aria-hidden="true"
                      style={{
                        opacity: initialUnderOpacity,
                      }}
                      className="pointer-events-none absolute inset-0 z-20 rounded-l-2xl bg-[#1f1c1a]"
                    />
                  )}
                </div>
              )}

              {/* Layer 2: Static Right Base Page (Closed Cover when idle on 0, Page 2+ otherwise) */}
              <div className="relative z-10 h-full overflow-hidden rounded-r-2xl">
                {isDesktopClosedIdle ? (
                  renderCover(true)
                ) : turn ? (
                  turn.direction === 'forward' ? (
                    renderDesktopHalf(turn.targetSpread, 'right', false, true)
                  ) : (
                    renderDesktopHalf(currentSpread, 'right', false, true)
                  )
                ) : (
                  renderDesktopHalf(currentSpread, 'right', true)
                )}

                {/* Cast shadow on revealed right base page during forward turn */}
                {turn && turn.direction === 'forward' && !prefersReducedMotion && (
                  <div
                    ref={underShadowRef}
                    aria-hidden="true"
                    style={{
                      opacity: initialUnderOpacity,
                    }}
                    className="pointer-events-none absolute inset-0 z-20 rounded-r-2xl bg-[#1f1c1a]"
                  />
                )}
              </div>

              {/* Center Spine Crease (always mounted; fades smoothly with open spread) */}
              <div
                ref={spineCreaseRef}
                aria-hidden="true"
                style={{
                  opacity: openChromeOpacity,
                }}
                className="album-spine-crease pointer-events-none absolute inset-y-0 left-1/2 z-20 w-12 -translate-x-1/2"
              />

              {/* Outer Edge Click Hotzones (when open and idle) */}
              {!turn && currentSpread > 0 && (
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

              {/* Layer 3 & 4: Double-Sided 3D Turning Leaf + Dynamic Curl Shadows */}
              {turn && !prefersReducedMotion && (
                <div
                  key={turn.id}
                  ref={leafRef}
                  style={{
                    transform: `rotateY(${initialLeafDeg}deg)`,
                  }}
                  className={[
                    'album-leaf pointer-events-none absolute inset-y-0 z-30 w-1/2',
                    turn.direction === 'forward'
                      ? 'album-leaf-origin-left right-0'
                      : 'album-leaf-origin-right left-0',
                  ].join(' ')}
                >
                  {/* Front face (leaving page: visible 0deg -> +-90deg) */}
                  <div
                    className={[
                      'album-leaf-face absolute inset-0 h-full overflow-hidden',
                      turn.direction === 'forward'
                        ? currentSpread === 0
                          ? 'rounded-l-md rounded-r-2xl'
                          : 'rounded-r-2xl'
                        : 'rounded-l-2xl',
                    ].join(' ')}
                  >
                    {turn.direction === 'forward'
                      ? currentSpread === 0
                        ? renderCover(false)
                        : renderDesktopHalf(currentSpread, 'right', false, true)
                      : renderDesktopHalf(currentSpread, 'left', false, true)}
                    <div
                      ref={frontCurlRef}
                      aria-hidden="true"
                      style={{
                        opacity: initialCurlOpacity,
                      }}
                      className={[
                        'pointer-events-none absolute inset-0',
                        turn.direction === 'forward'
                          ? 'album-curl-shade'
                          : 'album-curl-shade-reverse',
                      ].join(' ')}
                    />
                  </div>

                  {/* Back face (arriving opposite page: visible +-90deg -> +-180deg) */}
                  <div
                    className={[
                      'album-leaf-face album-leaf-back absolute inset-0 h-full overflow-hidden',
                      turn.direction === 'forward'
                        ? 'rounded-l-2xl'
                        : turn.targetSpread === 0
                          ? 'rounded-l-md rounded-r-2xl'
                          : 'rounded-r-2xl',
                    ].join(' ')}
                  >
                    {turn.direction === 'forward'
                      ? renderDesktopHalf(turn.targetSpread, 'left', false, true)
                      : turn.targetSpread === 0
                        ? renderCover(false)
                        : renderDesktopHalf(turn.targetSpread, 'right', false, true)}
                    <div
                      ref={backCurlRef}
                      aria-hidden="true"
                      style={{
                        opacity: initialCurlOpacity,
                      }}
                      className={[
                        'pointer-events-none absolute inset-0',
                        turn.direction === 'forward'
                          ? 'album-curl-shade-reverse'
                          : 'album-curl-shade',
                      ].join(' ')}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* MOBILE / TABLET SINGLE-PAGE VIEW (< 1024px) — Constant single-page geometry */
          <div
            ref={bookRef}
            key={prefersReducedMotion ? `mobile-${currentSpread}-${reducedFadeKey}` : 'mobile'}
            className={[
              'album-stage album-book-shadow relative h-[410px] sm:h-[480px] w-full rounded-l-md rounded-r-2xl',
              prefersReducedMotion ? 'album-reduced-fade' : '',
            ].join(' ')}
          >
            {/* Base Page (already rendered underneath for zero white flash) */}
            <div className="relative z-10 h-full w-full overflow-hidden rounded-l-md rounded-r-2xl">
              {turn ? (
                turn.direction === 'forward' ? (
                  renderMobilePage(turn.targetSpread, false, true)
                ) : (
                  renderMobilePage(currentSpread, false, true)
                )
              ) : currentSpread === 0 ? (
                renderCover(true)
              ) : (
                renderMobilePage(currentSpread, true)
              )}

              {turn && !prefersReducedMotion && (
                <div
                  ref={underShadowRef}
                  aria-hidden="true"
                  style={{
                    opacity: initialUnderOpacity,
                  }}
                  className="pointer-events-none absolute inset-0 z-20 rounded-r-2xl bg-[#1f1c1a]"
                />
              )}
            </div>

            {/* Single-Leaf 3D Turning Page from Left Spine */}
            {turn && !prefersReducedMotion && (
              <div
                key={turn.id}
                ref={leafRef}
                style={{
                  transform: `rotateY(${initialLeafDeg}deg)`,
                }}
                className="album-leaf album-leaf-origin-left pointer-events-none absolute inset-0 z-30"
              >
                {/* Front face */}
                <div className="album-leaf-face absolute inset-0 h-full overflow-hidden rounded-l-md rounded-r-2xl">
                  {turn.direction === 'forward'
                    ? currentSpread === 0
                      ? renderCover(false)
                      : renderMobilePage(currentSpread, false, true)
                    : turn.targetSpread === 0
                      ? renderCover(false)
                      : renderMobilePage(turn.targetSpread, false, true)}
                  <div
                    ref={frontCurlRef}
                    aria-hidden="true"
                    style={{
                      opacity: initialCurlOpacity,
                    }}
                    className="album-curl-shade pointer-events-none absolute inset-0"
                  />
                </div>

                {/* Back face (warm archival paper underside) */}
                <div className="album-leaf-face album-leaf-back absolute inset-0 h-full overflow-hidden rounded-l-2xl border border-[#e5dccf] bg-[#f4eee4]">
                  <div
                    ref={backCurlRef}
                    aria-hidden="true"
                    style={{
                      opacity: initialCurlOpacity,
                    }}
                    className="album-curl-shade-reverse pointer-events-none absolute inset-0"
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Album Navigation Bar (Desktop only) */}
      <nav
        aria-label="Album page navigation"
        className="mt-6 hidden flex-wrap items-center justify-center gap-3 lg:flex"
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

        {currentSpread > 0 && (
          <button
            type="button"
            data-no-flip="true"
            onClick={handleNext}
            disabled={currentSpread >= totalSpreads || turn !== null}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-4 py-2 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#f5efe6] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <span>Next</span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </nav>
    </section>
  );
}
