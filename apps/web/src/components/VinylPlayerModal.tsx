'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  X,
} from 'lucide-react';
import type { WeddingPhoto } from '@wedsnap/shared';
import { useDialogLightDismissFallback } from '@/lib/dialog';
import { formatTapeDuration } from './VhsTapeRackView';
import { VinylDisc } from './VinylDisc';

export type TurntablePhase = 'placing' | 'cueing' | 'playing' | 'ejecting';

interface VinylPlayerModalProps {
  tracks: WeddingPhoto[];
  activeIndex: number | null;
  onClose: () => void;
  onSelectIndex: (index: number) => void;
}

function formatSeconds(secs: number): string {
  if (!Number.isFinite(secs) || secs < 0) return '0:00';
  const whole = Math.floor(secs);
  const mins = Math.floor(whole / 60);
  const rem = whole % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function getPrefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export function VinylPlayerModal({
  tracks,
  activeIndex,
  onClose,
  onSelectIndex,
}: VinylPlayerModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const phaseTimersRef = useRef<number[]>([]);
  const ejectingCloseRef = useRef(false);
  const titleId = useId();

  const activeTrack = activeIndex !== null ? tracks[activeIndex] ?? null : null;
  const open = activeTrack !== null;

  const [reducedMotion, setReducedMotion] = useState(false);
  const [phase, setPhase] = useState<TurntablePhase>('placing');
  const [discDropped, setDiscDropped] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useDialogLightDismissFallback(dialogRef, open);

  const clearPhaseTimers = useCallback(() => {
    for (const id of phaseTimersRef.current) {
      window.clearTimeout(id);
    }
    phaseTimersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    phaseTimersRef.current.push(id);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  // Open/close native <dialog>
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      ejectingCloseRef.current = false;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Run placing -> cueing -> playing sequence whenever activeTrack changes
  useEffect(() => {
    clearPhaseTimers();
    if (!activeTrack) return;

    const fallbackDurationSecs =
      activeTrack.durationMs && activeTrack.durationMs > 0
        ? activeTrack.durationMs / 1000
        : 0;
    setCurrentTime(0);
    setDuration(fallbackDurationSecs);
    setIsPlaying(false);

    if (getPrefersReducedMotion()) {
      setDiscDropped(true);
      setPhase('playing');
      return;
    }

    setPhase('placing');
    setDiscDropped(false);

    // Trigger drop transition on next animation frame
    const rafId = window.requestAnimationFrame(() => {
      setDiscDropped(true);
    });

    scheduleTimer(() => {
      setPhase('cueing');
    }, 380);

    scheduleTimer(() => {
      setPhase('playing');
    }, 700);

    return () => {
      window.cancelAnimationFrame(rafId);
      clearPhaseTimers();
    };
  }, [activeTrack, clearPhaseTimers, scheduleTimer]);

  // Auto-play audio when entering 'playing' phase
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || phase !== 'playing' || !activeTrack) return;

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Browser blocked autoplay; user can tap Play button
        setIsPlaying(false);
      });
    }
  }, [phase, activeTrack]);

  const finishClose = useCallback(() => {
    clearPhaseTimers();
    if (audioRef.current) {
      audioRef.current.pause();
    }
    ejectingCloseRef.current = true;
    const dialog = dialogRef.current;
    if (dialog && dialog.open) {
      dialog.close();
    } else {
      onClose();
    }
  }, [clearPhaseTimers, onClose]);

  const beginEject = useCallback(() => {
    if (phase === 'ejecting') return;
    if (audioRef.current) {
      audioRef.current.pause();
    }
    setIsPlaying(false);

    if (reducedMotion || getPrefersReducedMotion()) {
      finishClose();
      return;
    }

    clearPhaseTimers();
    setPhase('ejecting');
    scheduleTimer(() => {
      finishClose();
    }, 380);
  }, [clearPhaseTimers, finishClose, phase, reducedMotion, scheduleTimer]);

  const handleTogglePlay = () => {
    const audio = audioRef.current;
    if (!audio || phase !== 'playing') return;
    if (audio.paused) {
      void audio.play().catch(() => setIsPlaying(false));
    } else {
      audio.pause();
    }
  };

  const handleSeek = (e: ChangeEvent<HTMLInputElement>) => {
    const nextTime = Number(e.target.value);
    setCurrentTime(nextTime);
    if (audioRef.current && Number.isFinite(nextTime)) {
      audioRef.current.currentTime = nextTime;
    }
  };

  const handleStep = (delta: -1 | 1) => {
    if (activeIndex === null || tracks.length <= 1 || phase === 'ejecting') return;
    if (audioRef.current) {
      audioRef.current.pause();
    }
    const next = (activeIndex + delta + tracks.length) % tracks.length;
    onSelectIndex(next);
  };

  const totalSecs =
    duration > 0
      ? duration
      : activeTrack?.durationMs && activeTrack.durationMs > 0
        ? activeTrack.durationMs / 1000
        : 0;
  const maxRange = totalSecs > 0 ? totalSecs : 1;
  const clampedTime = Math.min(currentTime, maxRange);
  const progressPct = totalSecs > 0 ? Math.min(100, (clampedTime / totalSecs) * 100) : 0;

  // Tonearm angle: parked at -28deg during placing/ejecting, swung to 6deg during cueing/playing
  const tonearmEngaged = phase === 'cueing' || phase === 'playing';
  const tonearmDeg = tonearmEngaged ? 6 : -28;

  // Disc vertical drop/eject transform
  const discTransform =
    phase === 'ejecting'
      ? 'translateY(-52px) scale(0.9)'
      : phase === 'placing' && !discDropped
        ? 'translateY(-44px) scale(0.92)'
        : 'translateY(0) scale(1)';
  const discOpacity =
    phase === 'ejecting' || (phase === 'placing' && !discDropped) ? 0 : 1;

  const isSpinning = phase === 'playing' && isPlaying;
  const isPausedSpin = phase === 'playing' && !isPlaying;

  const trackTitle = activeTrack?.caption?.trim() || 'Voice Wish';
  const trackGuest = activeTrack?.guestName?.trim() || 'Wedding Guest';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        if (!reducedMotion && phase !== 'ejecting') {
          e.preventDefault();
          beginEject();
        }
      }}
      onClose={() => {
        clearPhaseTimers();
        if (audioRef.current) {
          audioRef.current.pause();
        }
        onClose();
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="w-[calc(100%-1.5rem)] max-w-lg rounded-3xl"
    >
      {activeTrack && (
        <div className="relative overflow-hidden rounded-3xl border border-[#463b33] bg-[#2a231e] p-4 text-[#faf8f5] shadow-2xl sm:p-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold tracking-[0.2em] text-[#d89c86] uppercase">
                Turntable Deck
              </p>
              <h2
                id={titleId}
                className="font-serif-display truncate text-lg font-semibold text-[#faf8f5] sm:text-xl"
              >
                {trackTitle}
              </h2>
              <p className="truncate text-xs text-[#d6cabe]">
                by {trackGuest}
                {tracks.length > 1 && activeIndex !== null
                  ? ` · Disc ${activeIndex + 1} of ${tracks.length}`
                  : ''}
              </p>
            </div>

            <button
              type="button"
              autoFocus
              onClick={beginEject}
              aria-label="Eject vinyl and close player"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[#5a4c42] bg-[#362d27] text-[#faf8f5] transition hover:bg-[#493d35] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Brushed-Aluminum Platter + Tonearm */}
          <div className="relative mx-auto my-5 flex aspect-square w-full max-w-[260px] items-center justify-center rounded-2xl border border-[#3d332c] bg-[#211b17] p-4 shadow-inner sm:max-w-[290px]">
            {/* Brushed Aluminum Platter */}
            <div
              aria-hidden="true"
              className="absolute inset-4 rounded-full border border-[#6e6861] bg-[radial-gradient(circle_at_30%_30%,#b8b2aa_0%,#7d7770_48%,#4a4540_100%)] shadow-[inset_0_2px_8px_rgba(0,0,0,0.45),0_8px_20px_rgba(0,0,0,0.5)]"
            />

            {/* Vinyl Disc dropping onto / spinning on / ejecting from platter */}
            <div
              style={{
                transform: discTransform,
                opacity: discOpacity,
                transition: reducedMotion
                  ? 'none'
                  : 'transform 380ms cubic-bezier(0.22, 1, 0.36, 1), opacity 300ms ease',
              }}
              className="relative z-10 w-[86%]"
            >
              <VinylDisc
                guestName={trackGuest}
                caption={trackTitle}
                durationLabel={formatTapeDuration(activeTrack.durationMs)}
                accentIndex={activeIndex ?? 0}
                spinning={isSpinning}
                paused={isPausedSpin}
              />
            </div>

            {/* Tonearm Assembly (top-right pivot) */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-3 right-3 z-20 h-32 w-12 origin-[24px_18px]"
              style={{
                transform: `rotate(${tonearmDeg}deg)`,
                transition: reducedMotion
                  ? 'none'
                  : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              {/* Pivot Gimbal Base */}
              <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-full border border-[#6f665f] bg-[radial-gradient(circle_at_35%_35%,#d4cdc4,#6b635b)] shadow-md">
                <span className="h-3 w-3 rounded-full bg-[#2a231e]" />
              </div>
              {/* Tonearm Tube */}
              <div className="mx-auto -mt-1 h-20 w-1.5 rounded-full bg-gradient-to-b from-[#d8d2c9] to-[#8a8279] shadow-sm" />
              {/* Headshell & Stylus Glow */}
              <div className="mx-auto -mt-0.5 flex h-5 w-3.5 items-end justify-center rounded-b-sm border border-[#5b534c] bg-[#1f1c1a] pb-0.5 shadow">
                <span
                  className={`h-1.5 w-1.5 rounded-full transition-colors ${
                    tonearmEngaged
                      ? 'bg-[#e88a68] shadow-[0_0_8px_#e88a68]'
                      : 'bg-[#665e57]'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* Real <audio> element */}
          <audio
            ref={audioRef}
            src={activeTrack.url}
            preload="auto"
            onLoadedMetadata={() => {
              const audio = audioRef.current;
              if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
                setDuration(audio.duration);
              }
            }}
            onTimeUpdate={() => {
              const audio = audioRef.current;
              if (audio) setCurrentTime(audio.currentTime);
            }}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => {
              setIsPlaying(false);
              setCurrentTime(totalSecs);
            }}
          />

          {/* Scrubber + Timecode */}
          <div className="space-y-1">
            <label htmlFor="vinyl-scrubber" className="sr-only">
              Seek audio position
            </label>
            <input
              id="vinyl-scrubber"
              type="range"
              min={0}
              max={maxRange}
              step={0.1}
              value={clampedTime}
              onChange={handleSeek}
              style={{
                background: `linear-gradient(to right, #b86b52 ${progressPct}%, #463b33 ${progressPct}%)`,
              }}
              className="studio-range h-2 rounded-full"
            />
            <div className="flex items-center justify-between font-mono text-xs text-[#d6cabe] tabular-nums">
              <span>{formatSeconds(clampedTime)}</span>
              <span>{formatSeconds(totalSecs)}</span>
            </div>
          </div>

          {/* Transport Controls */}
          <div className="mt-4 flex items-center justify-center gap-3">
            {tracks.length > 1 && (
              <button
                type="button"
                onClick={() => handleStep(-1)}
                aria-label="Previous vinyl disc"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#5a4c42] bg-[#362d27] text-[#faf8f5] transition hover:bg-[#493d35] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
              >
                <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={phase !== 'playing'}
              aria-label={isPlaying ? 'Pause voice wish' : 'Play voice wish'}
              className="inline-flex min-h-[48px] min-w-[128px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 text-sm font-semibold text-white shadow-md transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isPlaying ? (
                <>
                  <Pause className="h-4 w-4 fill-current" aria-hidden="true" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                  Play
                </>
              )}
            </button>

            {tracks.length > 1 && (
              <button
                type="button"
                onClick={() => handleStep(1)}
                aria-label="Next vinyl disc"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#5a4c42] bg-[#362d27] text-[#faf8f5] transition hover:bg-[#493d35] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
              >
                <ChevronRight className="h-5 w-5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </dialog>
  );
}
