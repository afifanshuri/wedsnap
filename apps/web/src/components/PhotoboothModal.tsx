'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import {
  Camera,
  Check,
  Pin,
  RotateCcw,
  Sparkles,
  SwitchCamera,
  Upload,
  X,
} from 'lucide-react';
import {
  resolveEventTheme,
  type EventThemeConfig,
  type PhotoboothThemeConfig,
  type WeddingPhoto,
} from '@wedsnap/shared';
import { uploadPhotoDirect } from '@/lib/api';
import { useDialogLightDismissFallback } from '@/lib/dialog';
import { isDarkHex } from '@/lib/theme';

interface PhotoboothModalProps {
  open: boolean;
  onClose: () => void;
  slug: string;
  coupleNames: string;
  eventDate: string;
  themeConfig?: EventThemeConfig;
  onUploaded: (photo: WeddingPhoto) => void;
}

type FacingMode = 'user' | 'environment';
type FallbackReason = 'denied' | 'unavailable';
type BoothPhase =
  | 'initializing'
  | 'ready'
  | 'shooting'
  | 'ejecting'
  | 'review'
  | 'uploading'
  | 'fallback';

interface CapturedShot {
  dataUrl: string;
}

const TOTAL_SHOTS = 4;
const COUNTDOWN_SECONDS = 3;
const COUNTDOWN_BEAT_MS = 950;
const INTERSTITIAL_MS = 900;
const STRIP_EJECT_DURATION_MS = 3200;

const POSE_PROMPTS = [
  'Big smile for frame 1!',
  'Silly face or toast!',
  'Heart hands together!',
  'Final grand celebration pose!',
] as const;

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
    if (
      name === 'NotAllowedError' ||
      name === 'PermissionDeniedError' ||
      name === 'SecurityError'
    ) {
      return 'denied';
    }
  }
  return 'unavailable';
}

function captureVideoFrameDataUrl(
  video: HTMLVideoElement,
  mirror: boolean
): string {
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

  const outW = 720;
  const outH = 540;
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize frame capture.');
  }

  if (mirror) {
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, sx, sy, sw, sh, 0, 0, outW, outH);
  return canvas.toDataURL('image/jpeg', 0.9);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected photo.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read selected photo.'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string, crossOrigin?: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) {
      img.crossOrigin = crossOrigin;
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode captured image.'));
    img.src = src;
  });
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  if (radius <= 0) {
    ctx.rect(x, y, width, height);
    return;
  }
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, width, height, radius);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Composites 4 captured frames into a single vertical 4-cut wedding photo strip
 * styled with the couple's live photobooth theme configuration.
 */
async function composeFourCutStrip(
  shots: CapturedShot[],
  coupleNames: string,
  eventDate: string,
  theme: PhotoboothThemeConfig
): Promise<File> {
  const stripWidth = 720;
  const paddingX = 36;
  const paddingTop = 36;
  const frameWidth = stripWidth - paddingX * 2; // 648
  const frameHeight = Math.round((frameWidth * 3) / 4); // 486 (4:3)
  const gutter = 18;
  const hasMonogram = Boolean(theme.overlayImageUrl);
  const footerHeight = hasMonogram ? 196 : 148;
  const stripHeight =
    paddingTop +
    TOTAL_SHOTS * frameHeight +
    (TOTAL_SHOTS - 1) * gutter +
    footerHeight;

  const canvas = document.createElement('canvas');
  canvas.width = stripWidth;
  canvas.height = stripHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize strip composer.');
  }

  const darkBg = isDarkHex(theme.stripBgColor);
  const frameRadius = theme.frameCorners === 'rounded' ? 16 : 0;

  // Strip cardstock background
  ctx.fillStyle = theme.stripBgColor;
  ctx.fillRect(0, 0, stripWidth, stripHeight);

  // Subtle archival inner border
  ctx.strokeStyle = darkBg ? 'rgba(255, 253, 249, 0.16)' : 'rgba(31, 28, 26, 0.12)';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, stripWidth - 4, stripHeight - 4);

  const images = await Promise.all(shots.slice(0, TOTAL_SHOTS).map((s) => loadImage(s.dataUrl)));

  images.forEach((img, idx) => {
    const y = paddingTop + idx * (frameHeight + gutter);
    const targetAspect = frameWidth / frameHeight;
    const srcAspect = img.naturalWidth / img.naturalHeight;

    let sx = 0;
    let sy = 0;
    let sw = img.naturalWidth;
    let sh = img.naturalHeight;

    if (srcAspect > targetAspect) {
      sw = Math.round(img.naturalHeight * targetAspect);
      sx = Math.round((img.naturalWidth - sw) / 2);
    } else if (srcAspect < targetAspect) {
      sh = Math.round(img.naturalWidth / targetAspect);
      sy = Math.round((img.naturalHeight - sh) / 2);
    }

    ctx.save();
    ctx.beginPath();
    traceRoundedRect(ctx, paddingX, y, frameWidth, frameHeight, frameRadius);
    ctx.clip();
    ctx.drawImage(img, sx, sy, sw, sh, paddingX, y, frameWidth, frameHeight);
    ctx.restore();

    // Crisp hairline around each frame
    ctx.beginPath();
    traceRoundedRect(ctx, paddingX, y, frameWidth, frameHeight, frameRadius);
    ctx.strokeStyle = darkBg ? 'rgba(255, 253, 249, 0.16)' : 'rgba(31, 28, 26, 0.08)';
    ctx.lineWidth = 2;
    ctx.stroke();
  });

  // Editorial wedding footer
  const footerTop =
    paddingTop + TOTAL_SHOTS * frameHeight + (TOTAL_SHOTS - 1) * gutter;
  const centerX = stripWidth / 2;

  let textBaseY = footerTop + 56;
  if (theme.overlayImageUrl) {
    try {
      const monogram = await loadImage(theme.overlayImageUrl, 'anonymous');
      const maxW = 180;
      const maxH = 48;
      const scale = Math.min(maxW / monogram.naturalWidth, maxH / monogram.naturalHeight, 1);
      const drawW = Math.round(monogram.naturalWidth * scale);
      const drawH = Math.round(monogram.naturalHeight * scale);
      ctx.drawImage(monogram, centerX - drawW / 2, footerTop + 20, drawW, drawH);
      textBaseY = footerTop + 98;
    } catch {
      // Gracefully skip monogram if image fails to load or CORS blocks canvas export
    }
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = theme.textColor;
  ctx.font = '600 32px Georgia, "Times New Roman", serif';
  const rawFooter = theme.footerText?.trim() || coupleNames;
  const displayFooter = rawFooter.length > 36 ? `${rawFooter.slice(0, 35)}…` : rawFooter;
  ctx.fillText(displayFooter, centerX, textBaseY);

  let nextY = textBaseY + 38;
  if (theme.showDate) {
    ctx.save();
    ctx.globalAlpha = 0.78;
    ctx.fillStyle = theme.textColor;
    ctx.font = '500 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(eventDate.toUpperCase(), centerX, nextY);
    ctx.restore();
    nextY += 30;
  }

  ctx.save();
  ctx.globalAlpha = 0.6;
  ctx.fillStyle = theme.textColor;
  ctx.font = '600 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('W E D S N A P   4 - C U T', centerX, nextY);
  ctx.restore();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.9)
  );
  if (!blob) {
    throw new Error('Could not encode 4-cut strip.');
  }

  return new File([blob], `photobooth-strip-${Date.now()}.jpg`, {
    type: 'image/jpeg',
  });
}

export function PhotoboothModal({
  open,
  onClose,
  slug,
  coupleNames,
  eventDate,
  themeConfig,
  onUploaded,
}: PhotoboothModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const streamRequestIdRef = useRef(0);
  const timersRef = useRef<number[]>([]);
  const sessionTokenRef = useRef(0);
  const stripPreviewUrlRef = useRef<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const guestNameInputRef = useRef<HTMLInputElement>(null);

  const titleId = useId();
  const guestNameId = useId();
  const captionId = useId();

  const [phase, setPhase] = useState<BoothPhase>('initializing');
  const [facingMode, setFacingMode] = useState<FacingMode>('user');
  const [canFlip, setCanFlip] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<FallbackReason>('unavailable');

  const [shots, setShots] = useState<CapturedShot[]>([]);
  const [activeShotIndex, setActiveShotIndex] = useState(0);
  const [countdownValue, setCountdownValue] = useState<number | null>(null);
  const [interstitialText, setInterstitialText] = useState<string | null>(null);
  const [flashKey, setFlashKey] = useState(0);
  const [showFlash, setShowFlash] = useState(false);

  const [stripFile, setStripFile] = useState<File | null>(null);
  const [stripPreviewUrl, setStripPreviewUrl] = useState<string | null>(null);
  const [guestName, setGuestName] = useState('');
  const [caption, setCaption] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  const resolvedBoothTheme = useMemo(
    () => resolveEventTheme(themeConfig).photobooth,
    [themeConfig]
  );

  const isUploading = phase === 'uploading';
  const isShooting = phase === 'shooting';
  const isEjecting = phase === 'ejecting';

  useDialogLightDismissFallback(dialogRef, open && !isUploading);

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  const scheduleTimer = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timersRef.current.push(id);
  }, []);

  const releaseStripPreview = useCallback(() => {
    if (stripPreviewUrlRef.current) {
      URL.revokeObjectURL(stripPreviewUrlRef.current);
      stripPreviewUrlRef.current = null;
    }
    setStripPreviewUrl(null);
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
              width: { ideal: 1280 },
              height: { ideal: 960 },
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

        if (requestId !== streamRequestIdRef.current) {
          stopMediaStream(stream);
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {
            // Autoplay promise may reject transiently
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
            .catch(() => setCanFlip(false));
        }

        setPhase('ready');
      } catch (err) {
        if (requestId !== streamRequestIdRef.current) return;
        setFallbackReason(classifyCameraError(err));
        setPhase('fallback');
      }
    },
    [stopCamera]
  );

  // Sync <dialog> lifecycle
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      sessionTokenRef.current += 1;
      setFacingMode('user');
      setShots([]);
      setActiveShotIndex(0);
      setCountdownValue(null);
      setInterstitialText(null);
      setShowFlash(false);
      setStripFile(null);
      setGuestName('');
      setCaption('');
      setError(null);
      setStatusMessage('');
      releaseStripPreview();
      void startCamera('user');
    } else {
      sessionTokenRef.current += 1;
      clearTimers();
      stopCamera();
      releaseStripPreview();
      setCountdownValue(null);
      setInterstitialText(null);
      if (dialog.open) {
        dialog.close();
      }
    }
  }, [open, startCamera, stopCamera, clearTimers, releaseStripPreview]);

  // Stop camera if tab is backgrounded
  useEffect(() => {
    if (!open) return;
    const handleVisibilityChange = () => {
      if (document.hidden) {
        sessionTokenRef.current += 1;
        clearTimers();
        setCountdownValue(null);
        setInterstitialText(null);
        stopCamera();
      } else if (phase === 'ready' || phase === 'initializing' || phase === 'shooting') {
        setShots([]);
        setActiveShotIndex(0);
        void startCamera(facingMode);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [open, phase, facingMode, clearTimers, stopCamera, startCamera]);

  // Unmount cleanup
  useEffect(() => {
    return () => {
      clearTimers();
      stopCamera();
      if (stripPreviewUrlRef.current) {
        URL.revokeObjectURL(stripPreviewUrlRef.current);
      }
    };
  }, [clearTimers, stopCamera]);

  // Focus guest name input once when entering review
  useEffect(() => {
    if (open && phase === 'review') {
      guestNameInputRef.current?.focus();
    }
  }, [open, phase]);

  const assembleAndEnterReview = useCallback(
    async (completedShots: CapturedShot[]) => {
      try {
        stopCamera();
        setStatusMessage('Printing your 4-cut wedding strip…');
        const file = await composeFourCutStrip(
          completedShots,
          coupleNames,
          eventDate,
          resolvedBoothTheme
        );
        releaseStripPreview();
        const url = URL.createObjectURL(file);
        stripPreviewUrlRef.current = url;
        setStripFile(file);
        setStripPreviewUrl(url);
        setCountdownValue(null);
        setInterstitialText(null);

        if (prefersReducedMotion()) {
          setPhase('review');
          setStatusMessage('4-cut strip ready to pin');
          return;
        }

        setPhase('ejecting');
        setStatusMessage('Dispensing your 4-cut strip…');
        scheduleTimer(() => {
          setPhase('review');
          setStatusMessage('4-cut strip ready to pin');
        }, STRIP_EJECT_DURATION_MS);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not assemble photo strip.');
        setShots([]);
        setActiveShotIndex(0);
        void startCamera(facingMode);
      }
    },
    [
      coupleNames,
      eventDate,
      facingMode,
      releaseStripPreview,
      resolvedBoothTheme,
      scheduleTimer,
      startCamera,
      stopCamera,
    ]
  );

  function handleSkipEject() {
    if (phase !== 'ejecting') return;
    clearTimers();
    setPhase('review');
    setStatusMessage('4-cut strip ready to pin');
  }

  function handleStripKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleSkipEject();
    }
  }

  const cancelSession = useCallback(() => {
    sessionTokenRef.current += 1;
    clearTimers();
    setShots([]);
    setActiveShotIndex(0);
    setCountdownValue(null);
    setInterstitialText(null);
    setShowFlash(false);
    setPhase('ready');
    setStatusMessage('4-cut session canceled');
  }, [clearTimers]);

  const runShotSequence = useCallback(
    (shotIdx: number, collected: CapturedShot[], token: number) => {
      if (token !== sessionTokenRef.current) return;

      setActiveShotIndex(shotIdx);
      setInterstitialText(null);
      setCountdownValue(COUNTDOWN_SECONDS);
      setStatusMessage(`Pose ${shotIdx + 1} of ${TOTAL_SHOTS}: 3 seconds`);

      for (let step = 1; step < COUNTDOWN_SECONDS; step += 1) {
        const remaining = COUNTDOWN_SECONDS - step;
        scheduleTimer(() => {
          if (token !== sessionTokenRef.current) return;
          setCountdownValue(remaining);
        }, step * COUNTDOWN_BEAT_MS);
      }

      scheduleTimer(() => {
        if (token !== sessionTokenRef.current || !videoRef.current) return;
        setCountdownValue(null);

        try {
          const dataUrl = captureVideoFrameDataUrl(
            videoRef.current,
            facingMode === 'user'
          );
          const nextShots = [...collected, { dataUrl }];
          setShots(nextShots);

          if (!prefersReducedMotion()) {
            setFlashKey((k) => k + 1);
            setShowFlash(true);
            scheduleTimer(() => setShowFlash(false), 200);
          }

          if (nextShots.length >= TOTAL_SHOTS) {
            setInterstitialText('Strip complete!');
            setStatusMessage('All 4 poses captured');
            scheduleTimer(() => {
              if (token !== sessionTokenRef.current) return;
              void assembleAndEnterReview(nextShots);
            }, 450);
          } else {
            const nextPoseNumber = nextShots.length + 1;
            setInterstitialText(`Nice! Next pose (${nextPoseNumber}/${TOTAL_SHOTS})`);
            setStatusMessage(`Shot ${nextShots.length} of ${TOTAL_SHOTS} captured`);
            scheduleTimer(() => {
              runShotSequence(nextShots.length, nextShots, token);
            }, INTERSTITIAL_MS);
          }
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not capture frame.');
          cancelSession();
        }
      }, COUNTDOWN_SECONDS * COUNTDOWN_BEAT_MS);
    },
    [assembleAndEnterReview, cancelSession, facingMode, scheduleTimer]
  );

  function handleStartOrCancel() {
    if (isShooting) {
      cancelSession();
      return;
    }
    if (phase !== 'ready' || !videoRef.current) return;

    clearTimers();
    setError(null);
    setShots([]);
    setActiveShotIndex(0);
    setPhase('shooting');

    const token = ++sessionTokenRef.current;
    runShotSequence(0, [], token);
  }

  function handleFlipCamera() {
    if (phase !== 'ready' || !canFlip) return;
    const nextMode: FacingMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    void startCamera(nextMode);
  }

  async function handleUploadFilesChange(e: ChangeEvent<HTMLInputElement>) {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList).slice(0, TOTAL_SHOTS);
    e.target.value = '';
    clearTimers();
    sessionTokenRef.current += 1;
    setError(null);

    try {
      const urls = await Promise.all(files.map(readFileAsDataUrl));
      const nextShots = [...shots, ...urls.map((dataUrl) => ({ dataUrl }))].slice(
        0,
        TOTAL_SHOTS
      );
      setShots(nextShots);

      if (nextShots.length >= TOTAL_SHOTS) {
        await assembleAndEnterReview(nextShots);
      } else {
        setStatusMessage(
          `Added ${nextShots.length} of ${TOTAL_SHOTS} photos. Select ${TOTAL_SHOTS - nextShots.length} more to finish your strip.`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read selected images.');
    }
  }

  function handleRetake() {
    if (isUploading) return;
    sessionTokenRef.current += 1;
    clearTimers();
    releaseStripPreview();
    setStripFile(null);
    setShots([]);
    setActiveShotIndex(0);
    setCountdownValue(null);
    setInterstitialText(null);
    setError(null);
    setStatusMessage('');
    void startCamera(facingMode);
  }

  async function handlePinStrip(e: FormEvent) {
    e.preventDefault();
    if (!stripFile || isUploading) return;

    setPhase('uploading');
    setError(null);
    setStatusMessage('Pinning 4-cut strip to Photobooth Wall…');

    try {
      const created = await uploadPhotoDirect({
        slug,
        file: stripFile,
        guestName: guestName.trim() || 'Wedding Guest',
        caption: caption.trim(),
        mediaKind: 'photobooth',
      });
      onUploaded(created);
      setStripFile(null);
      releaseStripPreview();
      dialogRef.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
      setPhase('review');
      setStatusMessage('');
    }
  }

  function handleDialogClose() {
    sessionTokenRef.current += 1;
    clearTimers();
    stopCamera();
    releaseStripPreview();
    onClose();
  }

  const isCameraStage =
    phase === 'initializing' || phase === 'ready' || phase === 'shooting';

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
        if (isShooting) {
          e.preventDefault();
          cancelSession();
        }
      }}
      {...({ closedby: isUploading ? 'none' : 'any' } as Record<string, string>)}
      className="photobooth-dialog w-full rounded-[28px]"
    >
      <div className="studio-cardstock overflow-hidden rounded-[28px] border border-[#e9e2d8] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl sm:p-6">
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {statusMessage}
        </p>

        <input
          ref={uploadInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleUploadFilesChange}
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
        />

        {/* Header */}
        <div className="mb-4 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e9e2d8] bg-white/85 px-3 py-1 text-xs font-medium text-[#665e57]">
            <span
              aria-hidden="true"
              className={`h-2 w-2 rounded-full ${
                isShooting
                  ? 'bg-[#c84b31]'
                  : phase === 'initializing'
                    ? 'bg-[#c48b3b]'
                    : 'bg-[#6c7c6b]'
              }`}
            />
            {isShooting
              ? `Pose ${Math.min(activeShotIndex + 1, TOTAL_SHOTS)} / ${TOTAL_SHOTS}`
              : isEjecting
                ? 'Dispensing Strip'
                : phase === 'review' || phase === 'uploading'
                  ? '4-Cut Ready'
                  : '4-Cut Booth'}
          </span>

          <h2
            id={titleId}
            className="font-serif-display text-base font-semibold text-[#1f1c1a] sm:text-lg"
          >
            WedSnap Photobooth
          </h2>

          <button
            type="button"
            disabled={isUploading}
            onClick={() => dialogRef.current?.close()}
            aria-label="Close photobooth studio"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#e9e2d8] bg-white/85 text-[#1f1c1a] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-40"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Camera Capture Stage */}
        {isCameraStage && (
          <div>
            <div className="grid gap-4 md:grid-cols-[1fr_132px] md:items-stretch">
              {/* Viewfinder */}
              <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl border-4 border-white bg-[#24201d] shadow-xl ring-1 ring-[#e9e2d8]/80">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className={`h-full w-full object-cover ${
                    facingMode === 'user' ? 'scale-x-[-1]' : ''
                  }`}
                />

                {/* Top badges */}
                <div className="pointer-events-none absolute top-2.5 right-2.5 left-2.5 z-10 flex items-center justify-between gap-2">
                  <span className="rounded-full bg-[#1f1c1a]/70 px-3 py-1 text-xs font-semibold text-[#faf8f5] tabular-nums backdrop-blur-md">
                    {Math.min(shots.length + (isShooting ? 1 : 0), TOTAL_SHOTS)} / {TOTAL_SHOTS}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-[#faf8f5]/92 px-3 py-1 text-xs font-medium text-[#1f1c1a] shadow-xs backdrop-blur-md">
                    <Sparkles className="h-3.5 w-3.5 text-[#b86b52]" aria-hidden="true" />
                    {POSE_PROMPTS[Math.min(activeShotIndex, POSE_PROMPTS.length - 1)]}
                  </span>
                </div>

                {/* Countdown numeral */}
                {isShooting && countdownValue !== null && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[#1f1c1a]/25">
                    <span
                      key={`${activeShotIndex}-${countdownValue}`}
                      aria-hidden="true"
                      className="font-serif-display animate-studio-countdown pointer-events-none text-7xl font-semibold text-white/95 tabular-nums drop-shadow-[0_8px_24px_rgba(31,28,26,0.55)] sm:text-8xl"
                    >
                      {countdownValue}
                    </span>
                    <button
                      type="button"
                      onClick={cancelSession}
                      className="absolute bottom-3 inline-flex min-h-[44px] items-center justify-center rounded-full border border-white/15 bg-[#1f1c1a]/75 px-4 text-xs font-semibold text-white backdrop-blur-md transition hover:bg-[#1f1c1a]/90"
                    >
                      Cancel Session
                    </button>
                  </div>
                )}

                {/* Between-shots interstitial */}
                {isShooting && interstitialText && countdownValue === null && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#1f1c1a]/30 px-4">
                    <div className="rounded-2xl border border-[#e9e2d8] bg-[#faf8f5]/95 px-5 py-3 text-center shadow-lg">
                      <p className="font-serif-display text-base font-semibold text-[#1f1c1a]">
                        {interstitialText}
                      </p>
                    </div>
                  </div>
                )}

                {/* Warm shutter flash */}
                {showFlash && (
                  <div
                    key={flashKey}
                    aria-hidden="true"
                    className="animate-polaroid-flash pointer-events-none absolute inset-0 z-30 bg-[#fffdf9]"
                  />
                )}

                {phase === 'initializing' && (
                  <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#24201d]/80 text-sm text-[#faf8f5]">
                    Starting photobooth camera…
                  </div>
                )}
              </div>

              {/* 4-Slot Strip Queue (vertical on desktop, 4-column row on mobile) */}
              <div className="flex flex-col rounded-2xl border border-[#e9e2d8] bg-[#fffdf9]/90 p-2.5 shadow-xs">
                <p className="mb-2 text-center text-[10px] font-semibold tracking-[0.16em] text-[#665e57] uppercase">
                  Strip Queue
                </p>
                <div className="grid grid-cols-4 gap-2 md:flex-1 md:grid-cols-1">
                  {Array.from({ length: TOTAL_SHOTS }).map((_, idx) => {
                    const shot = shots[idx];
                    const isCurrent = isShooting && idx === activeShotIndex && !shot;
                    return (
                      <div
                        key={idx}
                        className={[
                          'relative aspect-[4/3] overflow-hidden rounded-lg border-2 transition-colors',
                          shot
                            ? 'border-[#6c7c6b] bg-[#f5efe6]'
                            : isCurrent
                              ? 'border-dashed border-[#b86b52] bg-[#f5efe6]'
                              : 'border-dashed border-[#dcd2c4] bg-[#faf8f5]',
                        ].join(' ')}
                      >
                        {shot ? (
                          <>
                            <img
                              src={shot.dataUrl}
                              alt={`Captured pose ${idx + 1}`}
                              className="h-full w-full object-cover"
                            />
                            <span className="absolute right-1 bottom-1 inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#6c7c6b] text-white">
                              <Check className="h-2.5 w-2.5" aria-hidden="true" />
                            </span>
                          </>
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-xs font-semibold text-[#665e57] tabular-nums">
                            {idx + 1}/4
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {error && (
              <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
                {error}
              </p>
            )}

            {/* Symmetrical Controls Cluster */}
            <div className="mt-5 flex items-center justify-center gap-6 sm:gap-10">
              <div className="flex flex-col items-center gap-1">
                <button
                  type="button"
                  disabled={isShooting}
                  onClick={() => uploadInputRef.current?.click()}
                  aria-label="Upload 4 photos from device"
                  className="inline-flex h-12 w-12 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#1f1c1a] shadow-xs transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-40"
                >
                  <Upload className="h-5 w-5" aria-hidden="true" />
                </button>
                <span className="text-[11px] font-medium text-[#665e57]">Upload 4</span>
              </div>

              <div className="flex flex-col items-center gap-1">
                <button
                  type="button"
                  disabled={phase === 'initializing'}
                  onClick={handleStartOrCancel}
                  aria-label={isShooting ? 'Cancel 4-cut session' : 'Start 4-cut photobooth countdown'}
                  className="inline-flex h-[72px] w-[72px] items-center justify-center rounded-full border-[3px] border-[#b86b52] bg-white p-1.5 shadow-lg transition hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-50"
                >
                  <span
                    className={`flex h-full w-full items-center justify-center rounded-full text-xs font-bold tracking-wider text-white uppercase transition-colors ${
                      isShooting ? 'bg-[#1f1c1a]' : 'bg-[#b86b52]'
                    }`}
                  >
                    {isShooting ? 'STOP' : '4-CUT'}
                  </span>
                </button>
                <span className="text-[11px] font-medium text-[#1f1c1a]">
                  {isShooting ? 'Tap to cancel' : '3s × 4 poses'}
                </span>
              </div>

              <div className="flex flex-col items-center gap-1">
                <button
                  type="button"
                  disabled={!canFlip || isShooting || phase !== 'ready'}
                  onClick={handleFlipCamera}
                  aria-label="Switch front and rear camera"
                  className="inline-flex h-12 w-12 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#1f1c1a] shadow-xs transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-40"
                >
                  <SwitchCamera className="h-5 w-5" aria-hidden="true" />
                </button>
                <span className="text-[11px] font-medium text-[#665e57]">Flip</span>
              </div>
            </div>
          </div>
        )}

        {/* Camera Fallback (Denied or Unavailable) */}
        {phase === 'fallback' && (
          <div className="rounded-2xl border border-[#e9e2d8] bg-white px-6 py-8 text-center shadow-xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f5efe6] text-[#b86b52]">
              <Camera className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="font-serif-display mt-4 text-xl font-semibold text-[#1f1c1a]">
              {fallbackReason === 'denied'
                ? 'Camera permission is paused'
                : 'Build a 4-cut strip from your photos'}
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#665e57]">
              {fallbackReason === 'denied'
                ? 'Allow camera access in your browser settings to use the live countdown booth, or pick 4 photos from your device below.'
                : 'Your device camera isn’t available here — choose 4 photos from your library and we’ll assemble your dated wedding strip!'}
            </p>
            {shots.length > 0 && shots.length < TOTAL_SHOTS && (
              <p className="mt-3 text-xs font-semibold text-[#b86b52]">
                {shots.length} of {TOTAL_SHOTS} photos added — pick {TOTAL_SHOTS - shots.length} more!
              </p>
            )}
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => uploadInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#9e533b]"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Choose {TOTAL_SHOTS - shots.length} Photos
              </button>
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#dfd5c8] bg-white px-5 py-2.5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5]"
              >
                Retry Camera
              </button>
            </div>
          </div>
        )}

        {/* Assembled 4-Cut Strip Dispenser Ejection, Review & Pin Form */}
        {(isEjecting || phase === 'review' || phase === 'uploading') && stripPreviewUrl && (
          <form
            onSubmit={handlePinStrip}
            className="grid gap-6 md:grid-cols-[auto_1fr] md:items-start"
          >
            <div className="flex flex-col items-center">
              {/* Recessed mechanical photobooth dispenser chute */}
              <div
                aria-hidden="true"
                className="relative z-10 mb-1.5 flex h-3.5 w-44 items-center justify-center rounded-full border border-[#dfd5c8] bg-[#e8dfd3] px-2 shadow-inner sm:w-48"
              >
                <span className="h-1.5 w-full rounded-full bg-[var(--studio-slot)] shadow-[inset_0_2px_4px_rgba(0,0,0,0.65)]" />
              </div>

              {/* Clip overflow while sliding out of dispenser chute */}
              <div
                role={isEjecting ? 'button' : undefined}
                tabIndex={isEjecting ? 0 : undefined}
                onClick={isEjecting ? handleSkipEject : undefined}
                onKeyDown={isEjecting ? handleStripKeyDown : undefined}
                aria-label={isEjecting ? 'Skip strip dispenser animation' : undefined}
                className={[
                  'relative flex justify-center pt-1',
                  isEjecting ? 'cursor-pointer overflow-hidden' : '',
                ].join(' ')}
              >
                <img
                  src={stripPreviewUrl}
                  alt="Assembled 4-cut wedding photo strip preview"
                  className={[
                    'max-h-[54dvh] w-auto rounded-sm border border-[#e9e2d8] bg-[#fffdf9] object-contain shadow-xl',
                    isEjecting ? 'animate-photobooth-eject' : '',
                  ].join(' ')}
                />

                {isEjecting && (
                  <span className="pointer-events-none absolute right-2 bottom-2 left-2 mx-auto w-fit rounded-full bg-[#1f1c1a]/82 px-3 py-1 text-[11px] font-medium text-[#faf8f5] backdrop-blur-xs">
                    Printing strip… tap to skip
                  </span>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-4">
              <div>
                <h3 className="font-serif-display text-xl font-semibold text-[#1f1c1a]">
                  Ready for the Booth Wall
                </h3>
                <p className="mt-1 text-xs text-[#665e57]">
                  Sign your strip and pin it onto {coupleNames}&apos;s live pinboard.
                </p>
              </div>

              <div>
                <label
                  htmlFor={guestNameId}
                  className="mb-1 block text-xs font-semibold text-[#1f1c1a]"
                >
                  Your name
                </label>
                <input
                  ref={guestNameInputRef}
                  id={guestNameId}
                  type="text"
                  maxLength={80}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="e.g. Aunt Clara & Uncle Sam"
                  disabled={isUploading}
                  className="min-h-[44px] w-full rounded-xl border border-[#dfd5c8] bg-white px-3.5 py-2 text-sm text-[#1f1c1a] placeholder:text-[#9b9086] focus:border-[#b86b52] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor={captionId}
                  className="mb-1 block text-xs font-semibold text-[#1f1c1a]"
                >
                  Caption or wish <span className="font-normal text-[#665e57]">(optional)</span>
                </label>
                <input
                  id={captionId}
                  type="text"
                  maxLength={180}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Best wedding photobooth ever!"
                  disabled={isUploading}
                  className="min-h-[44px] w-full rounded-xl border border-[#dfd5c8] bg-white px-3.5 py-2 text-sm text-[#1f1c1a] placeholder:text-[#9b9086] focus:border-[#b86b52] focus:outline-none"
                />
              </div>

              {error && (
                <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
                  {error}
                </p>
              )}

              <div className="mt-1 flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="submit"
                  disabled={isUploading}
                  className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full bg-[#b86b52] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
                >
                  <Pin className="h-4 w-4" aria-hidden="true" />
                  {isUploading ? 'Pinning strip…' : 'Pin to Booth Wall'}
                </button>
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={handleRetake}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#dfd5c8] bg-white px-5 py-2.5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-40"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Retake Strip
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
