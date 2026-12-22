'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  Camera,
  Download,
  ImagePlus,
  RefreshCw,
  RotateCcw,
  Sparkles,
  SwitchCamera,
  Timer,
  Upload,
  X,
} from 'lucide-react';
import type { WeddingPhoto } from '@wedsnap/shared';
import { uploadPhotoDirect } from '@/lib/api';
import { useDialogLightDismissFallback } from '@/lib/dialog';
import { applyPolaroidFilmLook } from '@/lib/polaroidEffect';

interface PolaroidCameraModalProps {
  open: boolean;
  onClose: () => void;
  slug: string;
  onUploaded: (photo: WeddingPhoto) => void;
  onOpenUploadModal: () => void;
}

type FacingMode = 'environment' | 'user';
type FallbackReason = 'denied' | 'unavailable';
type SelfTimerSeconds = 0 | 3 | 5;
type CameraPhase =
  | 'initializing'
  | 'viewfinder'
  | 'countdown'
  | 'capturing'
  | 'ejecting'
  | 'developing'
  | 'review'
  | 'uploading'
  | 'fallback';

const EJECT_START_OFFSET_MS = 160; // Eject starts as shutter flash fades
const DEVELOP_START_OFFSET_MS = 1400; // Developing begins smoothly mid-eject
const EJECT_DURATION_MS = 2800; // Lush motorized 2.8s slide-out
const DEVELOP_DURATION_MS = 1800; // Full reveal completes shortly after eject

const WISH_INK_COLORS = [
  { id: 'espresso', label: 'Espresso Ink', hex: '#1f1c1a' },
  { id: 'sepia', label: 'Warm Sepia', hex: '#5c4033' },
  { id: 'terracotta', label: 'Terracotta', hex: '#9e533b' },
  { id: 'sage', label: 'Sage Olive', hex: '#3d5a45' },
  { id: 'navy', label: 'Navy Ink', hex: '#1e3a5f' },
  { id: 'plum', label: 'Dusty Plum', hex: '#6b3a5b' },
] as const;

const WEDDING_POSE_PROMPTS = [
  'Toast with your table!',
  'Candid laugh!',
  'Heart hands for the couple',
  'Blow a kiss to the newlyweds',
  'Show off your outfit!',
  'Table group hug!',
  'Strike a champagne-pop pose!',
  'Best dance-floor move!',
] as const;

const TIMER_CYCLE: readonly SelfTimerSeconds[] = [0, 3, 5];

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  stream.getTracks().forEach((track) => track.stop());
}

function classifyCameraError(err: unknown): FallbackReason {
  if (err && typeof err === 'object' && 'name' in err) {
    const name = String((err as { name: unknown }).name);
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return 'denied';
    }
  }
  return 'unavailable';
}

/**
 * Captures the live <video> frame at native resolution cropped to 4:3,
 * mirroring horizontally only for front ('user') camera shots.
 * Never burns Polaroid borders or text onto the image pixels.
 */
async function captureVideoFrameAsFile(
  video: HTMLVideoElement,
  mirror: boolean
): Promise<File> {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) {
    throw new Error('Camera feed is not ready yet.');
  }

  const targetAspect = 4 / 3;
  const sourceAspect = vw / vh;

  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;

  if (sourceAspect > targetAspect) {
    sw = Math.round(vh * targetAspect);
    sx = Math.round((vw - sw) / 2);
  } else if (sourceAspect < targetAspect) {
    sh = Math.round(vw / targetAspect);
    sy = Math.round((vh - sh) / 2);
  }

  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image capture.');
  }

  if (mirror) {
    ctx.translate(sw, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);
  applyPolaroidFilmLook(ctx, sw, sh);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.92)
  );
  if (!blob) {
    throw new Error('Could not encode captured photo.');
  }

  return new File([blob], `polaroid-${Date.now()}.jpg`, { type: 'image/jpeg' });
}

export function PolaroidCameraModal({
  open,
  onClose,
  slug,
  onUploaded,
  onOpenUploadModal,
}: PolaroidCameraModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const streamRequestIdRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const previewUrlRef = useRef<string | null>(null);

  const shutterBtnRef = useRef<HTMLButtonElement>(null);
  const reviewFormRef = useRef<HTMLFormElement>(null);
  const guestNameInputRef = useRef<HTMLInputElement>(null);
  const deviceUploadInputRef = useRef<HTMLInputElement>(null);
  const fallbackInputRef = useRef<HTMLInputElement>(null);
  const fallbackCtaRef = useRef<HTMLButtonElement>(null);
  const hasFocusedReviewRef = useRef(false);

  const titleId = useId();
  const guestNameId = useId();
  const captionId = useId();
  const inkLabelId = useId();
  const fallbackFileId = useId();

  const [phase, setPhase] = useState<CameraPhase>('initializing');
  const [facingMode, setFacingMode] = useState<FacingMode>('environment');
  const [canFlip, setCanFlip] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<FallbackReason>('unavailable');
  const [developActive, setDevelopActive] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState<SelfTimerSeconds>(0);
  const [countdownValue, setCountdownValue] = useState<number | null>(null);
  const [poseIndex, setPoseIndex] = useState(0);
  const [poseCoachOpen, setPoseCoachOpen] = useState(false);

  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [guestName, setGuestName] = useState('');
  const [caption, setCaption] = useState('');
  const [wishColor, setWishColor] = useState<string>(WISH_INK_COLORS[0].hex);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  const isUploading = phase === 'uploading';
  const isCountingDown = phase === 'countdown';
  const isCameraView =
    phase === 'initializing' ||
    phase === 'viewfinder' ||
    phase === 'countdown' ||
    phase === 'capturing';
  const isCardView =
    phase === 'ejecting' || phase === 'developing' || phase === 'review' || phase === 'uploading';

  useDialogLightDismissFallback(dialogRef, open && !isUploading);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  }, []);

  const releasePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
  }, []);

  const stopCamera = useCallback(() => {
    streamRequestIdRef.current += 1;
    stopMediaStream(streamRef.current);
    streamRef.current = null;
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(
    async (mode: FacingMode) => {
      stopCamera();
      setPhase('initializing');
      setError(null);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setFallbackReason('unavailable');
        setPhase('fallback');
        return;
      }

      const requestId = ++streamRequestIdRef.current;

      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1920 },
              height: { ideal: 1440 },
              aspectRatio: { ideal: 4 / 3 },
            },
            audio: false,
          });
        } catch (err) {
          if (
            err &&
            typeof err === 'object' &&
            'name' in err &&
            String((err as { name: unknown }).name) === 'OverconstrainedError'
          ) {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { facingMode: mode },
              audio: false,
            });
          } else {
            throw err;
          }
        }

        // Discard stale stream if modal closed or camera switched while awaiting permission
        if (requestId !== streamRequestIdRef.current) {
          stopMediaStream(stream);
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {
            // Autoplay promise may reject transiently on some mobile browsers
          });
        }

        if (navigator.mediaDevices.enumerateDevices) {
          navigator.mediaDevices
            .enumerateDevices()
            .then((devices) => {
              if (requestId !== streamRequestIdRef.current) return;
              const videoInputs = devices.filter((d) => d.kind === 'videoinput');
              setCanFlip(videoInputs.length > 1);
            })
            .catch(() => {
              setCanFlip(false);
            });
        }

        setPhase('viewfinder');
      } catch (err) {
        if (requestId !== streamRequestIdRef.current) return;
        setFallbackReason(classifyCameraError(err));
        setPhase('fallback');
      }
    },
    [stopCamera]
  );

  // Sync <dialog> open/close state and camera stream lifecycle
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      setFacingMode('environment');
      setGuestName('');
      setCaption('');
      setWishColor(WISH_INK_COLORS[0].hex);
      setError(null);
      setStatusMessage('');
      setCapturedFile(null);
      setDevelopActive(false);
      setCountdownValue(null);
      hasFocusedReviewRef.current = false;
      releasePreviewUrl();
      void startCamera('environment');
    } else {
      clearTimers();
      stopCamera();
      releasePreviewUrl();
      setCountdownValue(null);
      if (dialog.open) {
        dialog.close();
      }
    }
  }, [open, startCamera, stopCamera, clearTimers, releasePreviewUrl]);

  // Stop camera immediately if tab is backgrounded; resume when visible in viewfinder
  useEffect(() => {
    if (!open) return;

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearTimers();
        setCountdownValue(null);
        stopCamera();
      } else if (phase === 'viewfinder' || phase === 'initializing' || phase === 'countdown') {
        void startCamera(facingMode);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [open, phase, facingMode, clearTimers, stopCamera, startCamera]);

  // Guarantee cleanup on unmount
  useEffect(() => {
    return () => {
      clearTimers();
      stopCamera();
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, [clearTimers, stopCamera]);

  // Focus management on key phase transitions (BUG-4: never steal focus on developing -> review)
  useEffect(() => {
    if (!open) return;
    if (phase === 'viewfinder') {
      shutterBtnRef.current?.focus();
    } else if (phase === 'fallback') {
      fallbackCtaRef.current?.focus();
    } else if (phase === 'developing' || phase === 'review') {
      if (!hasFocusedReviewRef.current) {
        hasFocusedReviewRef.current = true;
        const active = document.activeElement;
        const alreadyInForm = Boolean(
          reviewFormRef.current &&
            active instanceof Node &&
            reviewFormRef.current.contains(active)
        );
        if (!alreadyInForm) {
          guestNameInputRef.current?.focus();
        }
      }
    }
  }, [open, phase]);

  const enterPolaroidReview = useCallback(
    (file: File, withFlashAndEject: boolean) => {
      clearTimers();
      releasePreviewUrl();
      setCountdownValue(null);
      hasFocusedReviewRef.current = false;

      const nextUrl = URL.createObjectURL(file);
      previewUrlRef.current = nextUrl;
      setCapturedFile(file);
      setPreviewUrl(nextUrl);
      setError(null);

      if (prefersReducedMotion()) {
        setDevelopActive(false);
        setPhase('review');
        setStatusMessage('Photo ready');
        return;
      }

      if (withFlashAndEject) {
        setPhase('capturing');
        setDevelopActive(false);
        setStatusMessage('Photo captured, developing');

        scheduleTimer(() => {
          setPhase('ejecting');
        }, EJECT_START_OFFSET_MS);

        scheduleTimer(() => {
          setDevelopActive(true);
        }, EJECT_START_OFFSET_MS + DEVELOP_START_OFFSET_MS);

        scheduleTimer(() => {
          setPhase('developing');
        }, EJECT_START_OFFSET_MS + EJECT_DURATION_MS);

        scheduleTimer(() => {
          setDevelopActive(false);
          setPhase('review');
          setStatusMessage('Photo ready');
        }, EJECT_START_OFFSET_MS + DEVELOP_START_OFFSET_MS + DEVELOP_DURATION_MS);
      } else {
        // Fallback file input: run develop reveal directly on the Polaroid card
        setDevelopActive(true);
        setPhase('developing');
        setStatusMessage('Photo captured, developing');

        scheduleTimer(() => {
          setDevelopActive(false);
          setPhase('review');
          setStatusMessage('Photo ready');
        }, DEVELOP_DURATION_MS);
      }
    },
    [clearTimers, releasePreviewUrl, scheduleTimer]
  );

  const captureCurrentFrame = useCallback(async () => {
    if (!videoRef.current) return;
    try {
      const file = await captureVideoFrameAsFile(videoRef.current, facingMode === 'user');
      stopCamera();
      enterPolaroidReview(file, true);
    } catch (err) {
      setCountdownValue(null);
      setPhase('viewfinder');
      setError(err instanceof Error ? err.message : 'Could not capture photo. Please try again.');
    }
  }, [enterPolaroidReview, facingMode, stopCamera]);

  const cancelCountdown = useCallback(() => {
    clearTimers();
    setCountdownValue(null);
    setPhase('viewfinder');
    setStatusMessage('Countdown canceled');
  }, [clearTimers]);

  function handleShutter() {
    if (isCountingDown) {
      cancelCountdown();
      return;
    }
    if (phase !== 'viewfinder' || !videoRef.current) return;

    if (timerSeconds === 0) {
      void captureCurrentFrame();
      return;
    }

    clearTimers();
    setError(null);
    setPhase('countdown');
    setCountdownValue(timerSeconds);
    setStatusMessage(`Taking photo in ${timerSeconds} seconds`);

    for (let elapsed = 1; elapsed < timerSeconds; elapsed += 1) {
      const remaining = timerSeconds - elapsed;
      scheduleTimer(() => {
        setCountdownValue(remaining);
      }, elapsed * 1000);
    }

    scheduleTimer(() => {
      setCountdownValue(null);
      void captureCurrentFrame();
    }, timerSeconds * 1000);
  }

  function handleCycleTimer() {
    if (phase !== 'viewfinder') return;
    const nextIdx = (TIMER_CYCLE.indexOf(timerSeconds) + 1) % TIMER_CYCLE.length;
    const nextVal = TIMER_CYCLE[nextIdx];
    setTimerSeconds(nextVal);
    setStatusMessage(nextVal === 0 ? 'Self-timer off' : `Self-timer set to ${nextVal} seconds`);
  }

  function handleShufflePose() {
    setPoseIndex((prev) => (prev + 1) % WEDDING_POSE_PROMPTS.length);
  }

  function handleDeviceUploadChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    clearTimers();
    setCountdownValue(null);
    stopCamera();
    enterPolaroidReview(file, true);
  }

  function handleFlipCamera() {
    if (phase !== 'viewfinder' || !canFlip) return;
    const nextMode: FacingMode = facingMode === 'environment' ? 'user' : 'environment';
    setFacingMode(nextMode);
    void startCamera(nextMode);
  }

  function handleSkipDevelop() {
    if (phase !== 'ejecting' && phase !== 'developing' && !developActive) return;
    clearTimers();
    setDevelopActive(false);
    setPhase('review');
    setStatusMessage('Photo ready');
  }

  function handlePhotoKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleSkipDevelop();
    }
  }

  function handleRetake() {
    if (isUploading) return;
    clearTimers();
    releasePreviewUrl();
    setCapturedFile(null);
    setDevelopActive(false);
    setCountdownValue(null);
    setWishColor(WISH_INK_COLORS[0].hex);
    hasFocusedReviewRef.current = false;
    setError(null);
    setStatusMessage('');
    if (fallbackInputRef.current) fallbackInputRef.current.value = '';
    if (deviceUploadInputRef.current) deviceUploadInputRef.current.value = '';
    void startCamera(facingMode);
  }

  function handleFallbackFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    enterPolaroidReview(file, false);
  }

  async function handlePost(e: FormEvent) {
    e.preventDefault();
    if (!capturedFile || isUploading) return;

    clearTimers();
    setDevelopActive(false);
    setPhase('uploading');
    setError(null);
    setStatusMessage('Posting photo…');

    try {
      const photo = await uploadPhotoDirect({
        slug,
        file: capturedFile,
        guestName: guestName.trim() || 'Wedding Guest',
        caption: caption.trim(),
        wishColor,
      });
      onUploaded(photo);
      setCapturedFile(null);
      setCaption('');
      setWishColor(WISH_INK_COLORS[0].hex);
      releasePreviewUrl();
      dialogRef.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
      setPhase('review');
      setStatusMessage('');
    }
  }

  function handleDialogClose() {
    clearTimers();
    stopCamera();
    releasePreviewUrl();
    onClose();
  }

  function handleSwitchToUploadModal() {
    dialogRef.current?.close();
    onOpenUploadModal();
  }

  const isDevelopingBadgeVisible =
    phase === 'ejecting' || phase === 'developing' || developActive;
  const nextTimerLabel =
    timerSeconds === 0 ? '3 seconds' : timerSeconds === 3 ? '5 seconds' : 'off';
  const timerAriaLabel =
    timerSeconds === 0
      ? `Self-timer: Off. Tap to set ${nextTimerLabel}`
      : `Self-timer: ${timerSeconds} seconds. Tap to set ${nextTimerLabel}`;
  const shutterAriaLabel = isCountingDown
    ? 'Cancel countdown'
    : timerSeconds === 0
      ? 'Take Polaroid photo'
      : `Start ${timerSeconds}-second photo timer`;
  const currentPosePrompt = WEDDING_POSE_PROMPTS[poseIndex];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={handleDialogClose}
      onCancel={(e) => {
        if (isUploading) {
          e.preventDefault();
          return;
        }
        if (isCountingDown) {
          e.preventDefault();
          cancelCountdown();
        }
      }}
      {...({ closedby: isUploading ? 'none' : 'any' } as Record<string, string>)}
      className="polaroid-dialog m-0 h-[100dvh] w-screen max-w-none rounded-none sm:m-auto sm:h-auto sm:w-full sm:max-w-lg sm:rounded-[28px]"
    >
      <div className="h-full sm:h-auto sm:pb-[env(safe-area-inset-bottom)]">
        {/* Polite live region for screen reader state announcements */}
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {statusMessage}
        </p>

        {/* Hidden native file input for symmetrical "Upload from device" button */}
        <input
          ref={deviceUploadInputRef}
          type="file"
          accept="image/*"
          onChange={handleDeviceUploadChange}
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
        />

        {/* Warm Analog Studio Camera (Viewfinder, Countdown & Capturing states) */}
        {isCameraView && (
          <div className="studio-cardstock flex h-full flex-col justify-between overflow-hidden rounded-none border-0 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] shadow-2xl sm:block sm:h-auto sm:rounded-[28px] sm:border sm:border-[#e9e2d8] sm:p-6">
            {/* Airy cream studio header */}
            <div className="mb-2 flex shrink-0 items-center justify-between gap-2 sm:mb-3.5">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e9e2d8] bg-white/80 px-2.5 py-1 text-xs font-medium text-[#665e57]">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full transition-colors ${
                    phase === 'initializing' ? 'bg-[#c48b3b]' : 'bg-[#6c7c6b]'
                  }`}
                />
                {phase === 'initializing' ? 'Starting' : 'Studio Live'}
              </span>

              <h2
                id={titleId}
                className="font-serif-display text-base font-semibold text-[#1f1c1a] sm:text-lg"
              >
                WedSnap Instant
              </h2>

              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                aria-label="Close Polaroid studio"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#e9e2d8] bg-white/85 text-[#1f1c1a] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Dominant white-sleeved viewfinder (fills mobile viewport, 4:3 on sm+) */}
            <div className="relative my-1.5 min-h-0 w-full flex-1 overflow-hidden rounded-2xl border-4 border-white bg-[#24201d] shadow-xl ring-1 ring-[#e9e2d8]/80 sm:my-0 sm:aspect-[4/3] sm:flex-none">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${
                  facingMode === 'user' ? 'scale-x-[-1]' : ''
                }`}
              />

              {/* Hairline 3x3 rule-of-thirds grid */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 transition-opacity duration-150 ${
                  phase === 'capturing' ? 'opacity-0' : 'opacity-100'
                }`}
              >
                <span className="absolute inset-y-0 left-1/3 w-px bg-white/30 shadow-[0_0_1px_rgba(31,28,26,0.35)]" />
                <span className="absolute inset-y-0 left-2/3 w-px bg-white/30 shadow-[0_0_1px_rgba(31,28,26,0.35)]" />
                <span className="absolute inset-x-0 top-1/3 h-px bg-white/30 shadow-[0_0_1px_rgba(31,28,26,0.35)]" />
                <span className="absolute inset-x-0 top-2/3 h-px bg-white/30 shadow-[0_0_1px_rgba(31,28,26,0.35)]" />
              </div>

              {/* Top-left translucent Self-Timer pill (Off -> 3s -> 5s) */}
              {phase !== 'capturing' && (
                <button
                  type="button"
                  onClick={handleCycleTimer}
                  disabled={phase !== 'viewfinder'}
                  aria-label={timerAriaLabel}
                  className="absolute top-2.5 left-2.5 z-20 inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-full border border-white/15 bg-black/65 px-3.5 text-xs font-semibold tracking-wide text-white backdrop-blur-md transition hover:bg-black/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:opacity-85"
                >
                  <Timer
                    className={`h-[15px] w-[15px] ${
                      timerSeconds > 0 ? 'text-[#e39a82]' : 'text-white'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-white">{timerSeconds === 0 ? 'Off' : `${timerSeconds}s`}</span>
                </button>
              )}

              {/* Top-right collapsible Pose Idea chip (collapsed by default; expands to non-blocking bottom strip) */}
              {phase !== 'capturing' &&
                (poseCoachOpen ? (
                  <div
                    className={`absolute right-2.5 bottom-2.5 left-2.5 z-20 flex h-11 items-center justify-between gap-1.5 rounded-full border border-[#e9e2d8] bg-[#faf8f5]/95 pr-1 pl-3 text-[#1f1c1a] shadow-lg backdrop-blur-md transition-opacity duration-150 ${
                      isCountingDown ? 'pointer-events-none opacity-0' : 'opacity-100'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#b86b52]" aria-hidden="true" />
                      <p className="font-serif-display truncate text-xs italic text-[#1f1c1a] sm:text-sm">
                        “{currentPosePrompt}”
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center">
                      <button
                        type="button"
                        onClick={handleShufflePose}
                        aria-label="Next wedding pose prompt"
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[#665e57] transition hover:bg-[#f5efe6] hover:text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                      >
                        <RefreshCw className="h-[15px] w-[15px]" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPoseCoachOpen(false)}
                        aria-label="Hide pose coach"
                        className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[#665e57] transition hover:bg-[#f5efe6] hover:text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                      >
                        <X className="h-[15px] w-[15px]" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPoseCoachOpen(true)}
                    aria-label="Show wedding pose coach"
                    className={`absolute top-2.5 right-2.5 z-20 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-white/15 bg-[#1f1c1a]/65 px-3.5 text-xs font-semibold tracking-wide text-[#faf8f5] shadow-md backdrop-blur-md transition hover:bg-[#1f1c1a]/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                      isCountingDown ? 'pointer-events-none opacity-0' : 'opacity-100'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-[#e39a82]" aria-hidden="true" />
                    <span>Pose Idea</span>
                  </button>
                ))}

              {/* Active self-timer countdown numeral & cancel pill */}
              {isCountingDown && countdownValue !== null && (
                <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#1f1c1a]/25">
                  <span
                    key={countdownValue}
                    aria-hidden="true"
                    className="font-serif-display animate-studio-countdown pointer-events-none text-7xl font-semibold text-white/90 tabular-nums drop-shadow-[0_8px_24px_rgba(31,28,26,0.55)] sm:text-8xl"
                  >
                    {countdownValue}
                  </span>
                  <button
                    type="button"
                    onClick={cancelCountdown}
                    className="absolute bottom-3 inline-flex min-h-[44px] items-center justify-center rounded-full border border-white/15 bg-[#1f1c1a]/75 px-4 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-[#1f1c1a]/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                  >
                    Cancel
                  </button>
                </div>
              )}

              {/* Initializing indicator */}
              {phase === 'initializing' && (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/50">
                  <p className="rounded-full bg-black/60 px-4 py-1.5 text-xs font-medium text-[#faf8f5]">
                    Starting camera…
                  </p>
                </div>
              )}

              {/* Warm shutter flash overlay */}
              {phase === 'capturing' && (
                <div
                  aria-hidden="true"
                  className="animate-polaroid-flash pointer-events-none absolute inset-0 z-30 bg-[var(--polaroid-flash)]"
                />
              )}
            </div>

            {error && (
              <p
                role="alert"
                className="mt-3 rounded-xl bg-red-50 px-3.5 py-2 text-center text-xs font-medium text-red-700"
              >
                {error}
              </p>
            )}

            {/* Symmetrical tactile shutter cluster (48px Upload | 72px Shutter | 48px Flip) */}
            <div className="mt-2.5 flex shrink-0 items-start justify-center gap-6 sm:mt-5 sm:gap-9">
              <div className="flex flex-col items-center">
                <button
                  type="button"
                  onClick={() => deviceUploadInputRef.current?.click()}
                  disabled={phase === 'capturing' || isCountingDown}
                  aria-label="Upload photo from device"
                  className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#1f1c1a] shadow-xs transition hover:bg-[#f5efe6] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ImagePlus className="h-5 w-5" aria-hidden="true" />
                </button>
                <span className="mt-1 text-[11px] font-medium text-[#665e57]">Upload</span>
              </div>

              <div className="flex flex-col items-center">
                <button
                  ref={shutterBtnRef}
                  type="button"
                  onClick={handleShutter}
                  disabled={phase !== 'viewfinder' && !isCountingDown}
                  aria-label={shutterAriaLabel}
                  className="relative inline-flex h-[72px] w-[72px] items-center justify-center rounded-full bg-[#b86b52] shadow-lg transition-transform duration-100 hover:bg-[#9e533b] active:scale-[0.92] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#b86b52] disabled:opacity-50"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-[5px] rounded-full border-[3px] border-white/95"
                  />
                  {isCountingDown && <X className="h-6 w-6 text-white" aria-hidden="true" />}
                </button>
              </div>

              <div className="flex flex-col items-center">
                <button
                  type="button"
                  onClick={handleFlipCamera}
                  disabled={phase !== 'viewfinder' || !canFlip}
                  aria-label="Switch front or rear camera"
                  className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#1f1c1a] shadow-xs transition hover:bg-[#f5efe6] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <SwitchCamera className="h-5 w-5" aria-hidden="true" />
                </button>
                <span className="mt-1 text-[11px] font-medium text-[#665e57]">Flip</span>
              </div>
            </div>

            {/* Recessed print ejection slot lip */}
            <div
              aria-hidden="true"
              className="mx-auto mt-3 hidden h-[10px] w-[84%] rounded-full border-b border-white/70 bg-[var(--studio-slot)] shadow-inner sm:mt-5 sm:block"
            />
          </div>
        )}

        {/* Post-Capture Polaroid Card (Ejecting, Developing, Review, Uploading) */}
        {isCardView && previewUrl && (
          <div className="studio-cardstock rounded-[28px] border border-[#e9e2d8] p-4 shadow-2xl sm:p-6">
            {/* Compact header bar with ejection slot lip */}
            <div className="mb-3 flex items-center justify-between">
              <h2
                id={titleId}
                className="font-serif-display text-lg font-semibold text-[#1f1c1a]"
              >
                Your Polaroid
              </h2>
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                disabled={isUploading}
                aria-label="Close Polaroid studio"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#e9e2d8] bg-white/85 text-[#1f1c1a] transition hover:bg-white disabled:opacity-40"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Slot lip above ejected card */}
            <div
              aria-hidden="true"
              className="mx-auto mb-2 h-[8px] w-[84%] rounded-full border-b border-white/70 bg-[var(--studio-slot)] shadow-inner"
            />

            {/* Clip overflow only while sliding out of slot so shadow shows cleanly after */}
            <div className={phase === 'ejecting' ? 'overflow-hidden pt-1' : 'pt-1'}>
              <form ref={reviewFormRef} onSubmit={handlePost}>
                <div
                  className={`polaroid-paper-frame polaroid-paper-frame-modal rounded-[3px] p-3 pb-6 sm:p-3.5 sm:pb-7 ${
                    phase === 'ejecting' ? 'animate-polaroid-eject' : ''
                  }`}
                >
                  {/* Captured photo frame with tap-to-skip developing */}
                  <div
                    role={isDevelopingBadgeVisible ? 'button' : undefined}
                    tabIndex={isDevelopingBadgeVisible ? 0 : undefined}
                    onClick={isDevelopingBadgeVisible ? handleSkipDevelop : undefined}
                    onKeyDown={isDevelopingBadgeVisible ? handlePhotoKeyDown : undefined}
                    aria-label={
                      isDevelopingBadgeVisible ? 'Skip developing animation and reveal photo' : undefined
                    }
                    className={`polaroid-photo-window relative aspect-[4/3] w-full overflow-hidden rounded-[1px] bg-[#1f1c1a] ${
                      isDevelopingBadgeVisible ? 'cursor-pointer' : ''
                    }`}
                  >
                    <img
                      src={previewUrl}
                      alt="Captured Polaroid preview"
                      className={`h-full w-full object-cover ${
                        developActive
                          ? 'animate-polaroid-develop'
                          : phase === 'ejecting'
                            ? 'opacity-88 brightness-[0.28] contrast-[0.75] saturate-[0.15] sepia-[0.35] blur-[8px]'
                            : ''
                      }`}
                    />

                    {isDevelopingBadgeVisible && (
                      <span className="pointer-events-none absolute right-2.5 bottom-2.5 rounded-full bg-[#1f1c1a]/80 px-3 py-1 text-xs font-medium text-[#faf8f5] backdrop-blur-xs">
                        {phase === 'ejecting' && !developActive
                          ? 'Ejecting… tap to reveal'
                          : 'Developing… tap to reveal'}
                      </span>
                    )}
                  </div>

                  {/* Polaroid bottom chin: editorial inputs ready immediately after eject */}
                  <div className="mt-4 space-y-3 px-1">
                    <div>
                      <label
                        htmlFor={guestNameId}
                        className="mb-1 block text-xs font-medium text-[#665e57]"
                      >
                        Your name
                      </label>
                      <input
                        ref={guestNameInputRef}
                        id={guestNameId}
                        type="text"
                        maxLength={80}
                        placeholder="e.g. Aunt Clara"
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        disabled={isUploading}
                        className="w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-3.5 py-2 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor={captionId}
                        className="mb-1 block text-xs font-medium text-[#665e57]"
                      >
                        Caption or wish for the couple
                      </label>
                      <input
                        id={captionId}
                        type="text"
                        maxLength={280}
                        placeholder="Cheers to forever!"
                        value={caption}
                        onChange={(e) => setCaption(e.target.value)}
                        disabled={isUploading}
                        style={{ color: wishColor }}
                        className="font-serif-display w-full border-b border-[#e3dacd] bg-transparent px-1 py-2 text-base italic placeholder:text-[#665e57]/70 outline-none transition focus:border-[#b86b52] disabled:opacity-60"
                      />
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <span id={inkLabelId} className="text-[11px] font-medium text-[#665e57]">
                          Ink color
                        </span>
                        <div
                          role="group"
                          aria-labelledby={inkLabelId}
                          className="flex items-center gap-1.5"
                        >
                          {WISH_INK_COLORS.map((swatch) => {
                            const isSelected = wishColor === swatch.hex;
                            return (
                              <button
                                key={swatch.id}
                                type="button"
                                onClick={() => setWishColor(swatch.hex)}
                                aria-pressed={isSelected}
                                aria-label={`Select ${swatch.label} ink`}
                                disabled={isUploading}
                                className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full p-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-50"
                              >
                                <span
                                  className={`h-5 w-5 rounded-full border border-black/10 transition-transform ${
                                    isSelected ? 'scale-110 ring-2 ring-[#1f1c1a] ring-offset-2' : ''
                                  }`}
                                  style={{ backgroundColor: swatch.hex }}
                                />
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {error && (
                  <p
                    role="alert"
                    className="mt-3 rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700"
                  >
                    {error}
                  </p>
                )}

                <div className="mt-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                  <div className="order-2 grid grid-cols-2 gap-2.5 sm:order-1 sm:flex sm:items-center">
                    <button
                      type="button"
                      onClick={handleRetake}
                      disabled={isUploading}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-5 py-2.5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-50"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      Retake
                    </button>

                    {previewUrl && (
                      <a
                        href={previewUrl}
                        download={capturedFile?.name || 'wedsnap-polaroid.jpg'}
                        aria-label="Save Polaroid photo to device"
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-5 py-2.5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                      >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        Save
                      </a>
                    )}
                  </div>

                  <button
                    type="submit"
                    disabled={isUploading}
                    className="order-1 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60 sm:order-2 sm:flex-1"
                  >
                    {isUploading ? (
                      <>
                        <Upload className="h-4 w-4" aria-hidden="true" />
                        Posting…
                      </>
                    ) : (
                      <>
                        <Camera className="h-4 w-4" aria-hidden="true" />
                        Post to Gallery
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Friendly Camera-Denied / No-Camera Fallback */}
        {phase === 'fallback' && (
          <div className="studio-cardstock rounded-[28px] border border-[#e9e2d8] p-6 shadow-2xl sm:p-7">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                aria-label="Close Polaroid studio"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#e9e2d8] bg-white/85 text-[#1f1c1a] transition hover:bg-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="px-2 pb-2 text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-white shadow-xs ring-1 ring-[#e9e2d8]">
                <Camera className="h-7 w-7 text-[#b86b52]" aria-hidden="true" />
              </div>

              <h2
                id={titleId}
                className="font-serif-display text-2xl font-semibold text-[#1f1c1a]"
              >
                {fallbackReason === 'denied'
                  ? 'Camera access is turned off'
                  : 'Use your device camera or photos'}
              </h2>

              <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-[#665e57]">
                {fallbackReason === 'denied'
                  ? "No worries—you can still snap a Polaroid using your phone's built-in camera or pick a photo."
                  : 'Snap a photo or choose one from your library to frame and share.'}
              </p>

              <input
                ref={fallbackInputRef}
                id={fallbackFileId}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={handleFallbackFileChange}
                className="sr-only"
              />

              <div className="mt-6 flex flex-col items-center gap-2">
                <button
                  ref={fallbackCtaRef}
                  type="button"
                  onClick={() => fallbackInputRef.current?.click()}
                  className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 py-3 text-sm font-semibold text-white transition hover:bg-[#9e533b]"
                >
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  Take or Choose Photo
                </button>

                <button
                  type="button"
                  onClick={handleSwitchToUploadModal}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full px-4 text-sm font-medium text-[#665e57] underline decoration-[#dfd5c8] underline-offset-4 transition hover:text-[#1f1c1a]"
                >
                  Or upload multiple photos
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}
