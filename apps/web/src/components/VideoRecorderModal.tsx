'use client';

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  Download,
  Film,
  Mic,
  RotateCcw,
  SwitchCamera,
  Upload,
  Video,
  X,
} from 'lucide-react';
import {
  ALLOWED_VIDEO_MIME_TYPES,
  DEFAULT_VIDEO_DURATION_MS,
  MAX_VIDEO_DURATION_MS,
  MAX_VIDEO_UPLOAD_BYTES,
  type WeddingPhoto,
} from '@wedsnap/shared';
import { uploadPhotoDirect } from '@/lib/api';
import { useDialogLightDismissFallback } from '@/lib/dialog';
import { RetroCassetteTape } from './VhsTapeRackView';

interface VideoRecorderModalProps {
  open: boolean;
  onClose: () => void;
  slug: string;
  coupleNames: string;
  onUploaded: (photo: WeddingPhoto) => void;
}

type FacingMode = 'user' | 'environment';
type FallbackReason = 'denied' | 'unavailable';
type RecorderPhase =
  | 'initializing'
  | 'standby'
  | 'recording'
  | 'review'
  | 'uploading'
  | 'fallback';

const MAX_RECORD_MS = DEFAULT_VIDEO_DURATION_MS; // 15_000ms

const CODEC_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
] as const;

function pickSupportedVideoMimeType(): {
  recorderMimeType: string;
  containerMime: 'video/webm' | 'video/mp4';
  ext: 'webm' | 'mp4';
} {
  if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
    for (const candidate of CODEC_CANDIDATES) {
      if (MediaRecorder.isTypeSupported(candidate)) {
        const isMp4 = candidate.startsWith('video/mp4');
        return {
          recorderMimeType: candidate,
          containerMime: isMp4 ? 'video/mp4' : 'video/webm',
          ext: isMp4 ? 'mp4' : 'webm',
        };
      }
    }
  }
  return {
    recorderMimeType: '',
    containerMime: 'video/webm',
    ext: 'webm',
  };
}

function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  stream.getTracks().forEach((track) => track.stop());
}

function classifyMediaError(err: unknown): FallbackReason {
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

function formatTimecode(ms: number): string {
  const clamped = Math.max(0, Math.min(ms, MAX_RECORD_MS));
  const secs = Math.floor(clamped / 1000);
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function formatShortDuration(ms: number): string {
  const secs = Math.max(1, Math.round(ms / 1000));
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

async function capturePosterFromVideo(
  video: HTMLVideoElement,
  mirror = false
): Promise<Blob | null> {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return null;

  const maxW = 720;
  const scale = vw > maxW ? maxW / vw : 1;
  const outW = Math.max(1, Math.round(vw * scale));
  const outH = Math.max(1, Math.round(vh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  if (mirror) {
    ctx.translate(outW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, outW, outH);

  return new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.82)
  );
}

export function VideoRecorderModal({
  open,
  onClose,
  slug,
  coupleNames,
  onUploaded,
}: VideoRecorderModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const liveVideoRef = useRef<HTMLVideoElement>(null);
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRequestIdRef = useRef(0);
  const recordStartMsRef = useRef(0);
  const tickIntervalRef = useRef<number | null>(null);
  const autoStopTimerRef = useRef<number | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const discardRecordingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const guestNameInputRef = useRef<HTMLInputElement>(null);

  const titleId = useId();
  const guestNameId = useId();
  const labelTitleId = useId();

  const [phase, setPhase] = useState<RecorderPhase>('initializing');
  const [facingMode, setFacingMode] = useState<FacingMode>('user');
  const [canFlip, setCanFlip] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<FallbackReason>('unavailable');
  const [hasAudio, setHasAudio] = useState(true);

  const [elapsedMs, setElapsedMs] = useState(0);
  const [recordedFile, setRecordedFile] = useState<File | null>(null);
  const [recordedDurationMs, setRecordedDurationMs] = useState<number>(0);
  const [posterBlob, setPosterBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [guestName, setGuestName] = useState('');
  const [cassetteTitle, setCassetteTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  const isUploading = phase === 'uploading';
  const isRecording = phase === 'recording';

  useDialogLightDismissFallback(dialogRef, open && !isUploading && !isRecording);

  const clearRecordTimers = useCallback(() => {
    if (tickIntervalRef.current !== null) {
      window.clearInterval(tickIntervalRef.current);
      tickIntervalRef.current = null;
    }
    if (autoStopTimerRef.current !== null) {
      window.clearTimeout(autoStopTimerRef.current);
      autoStopTimerRef.current = null;
    }
  }, []);

  const releasePreviewUrl = useCallback(() => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
    setPreviewUrl(null);
  }, []);

  const stopRecorderAndStream = useCallback(
    (discard = true) => {
      clearRecordTimers();
      streamRequestIdRef.current += 1;

      if (recorderRef.current) {
        discardRecordingRef.current = discard;
        if (recorderRef.current.state !== 'inactive') {
          try {
            recorderRef.current.stop();
          } catch {
            // Ignore stop errors if already stopping
          }
        }
        recorderRef.current = null;
      }

      stopMediaStream(streamRef.current);
      streamRef.current = null;
      if (liveVideoRef.current) {
        liveVideoRef.current.srcObject = null;
      }
    },
    [clearRecordTimers]
  );

  const startCamera = useCallback(
    async (mode: FacingMode) => {
      stopRecorderAndStream(true);
      setPhase('initializing');
      setError(null);
      setElapsedMs(0);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia ||
        typeof MediaRecorder === 'undefined'
      ) {
        setFallbackReason('unavailable');
        setPhase('fallback');
        return;
      }

      const requestId = ++streamRequestIdRef.current;

      try {
        let stream: MediaStream;
        let audioGranted = true;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: mode },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: true,
          });
        } catch (err) {
          const errName =
            err && typeof err === 'object' && 'name' in err
              ? String((err as { name: unknown }).name)
              : '';
          // If microphone isn't available, fall back to video-only stream
          if (errName === 'NotFoundError' || errName === 'OverconstrainedError') {
            audioGranted = false;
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
        setHasAudio(audioGranted && stream.getAudioTracks().length > 0);

        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = stream;
          liveVideoRef.current.play().catch(() => {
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

        setPhase('standby');
      } catch (err) {
        if (requestId !== streamRequestIdRef.current) return;
        setFallbackReason(classifyMediaError(err));
        setPhase('fallback');
      }
    },
    [stopRecorderAndStream]
  );

  // Sync <dialog> lifecycle
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      setFacingMode('user');
      setRecordedFile(null);
      setRecordedDurationMs(0);
      setPosterBlob(null);
      setGuestName('');
      setCassetteTitle('');
      setError(null);
      setStatusMessage('');
      releasePreviewUrl();
      void startCamera('user');
    } else {
      stopRecorderAndStream(true);
      releasePreviewUrl();
      if (dialog.open) {
        dialog.close();
      }
    }
  }, [open, startCamera, stopRecorderAndStream, releasePreviewUrl]);

  // Stop tracks/recorder if tab is backgrounded
  useEffect(() => {
    if (!open) return;
    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopRecorderAndStream(true);
        setElapsedMs(0);
      } else if (phase === 'standby' || phase === 'initializing' || phase === 'recording') {
        void startCamera(facingMode);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [open, phase, facingMode, stopRecorderAndStream, startCamera]);

  // Unmount cleanup
  useEffect(() => {
    return () => {
      stopRecorderAndStream(true);
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
    };
  }, [stopRecorderAndStream]);

  // Focus name input when entering review
  useEffect(() => {
    if (open && phase === 'review') {
      guestNameInputRef.current?.focus();
    }
  }, [open, phase]);

  const stopRecording = useCallback(() => {
    clearRecordTimers();
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      discardRecordingRef.current = false;
      recorder.stop();
    }
  }, [clearRecordTimers]);

  const startRecording = useCallback(() => {
    if (phase !== 'standby' || !streamRef.current) return;

    setError(null);
    chunksRef.current = [];
    discardRecordingRef.current = false;

    const { recorderMimeType, containerMime, ext } = pickSupportedVideoMimeType();

    // Capture a clean poster frame from the live camera feed
    if (liveVideoRef.current) {
      void capturePosterFromVideo(liveVideoRef.current, facingMode === 'user').then((blob) => {
        if (blob) setPosterBlob(blob);
      });
    }

    try {
      const recorder = recorderMimeType
        ? new MediaRecorder(streamRef.current, { mimeType: recorderMimeType })
        : new MediaRecorder(streamRef.current);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        clearRecordTimers();
        if (discardRecordingRef.current) {
          chunksRef.current = [];
          return;
        }

        const durationMs = Math.max(
          1000,
          Math.min(Date.now() - recordStartMsRef.current, MAX_RECORD_MS)
        );
        const blob = new Blob(chunksRef.current, { type: containerMime });
        chunksRef.current = [];

        if (blob.size === 0) {
          setError('Recording was empty. Please try again.');
          setPhase('standby');
          return;
        }

        if (blob.size > MAX_VIDEO_UPLOAD_BYTES) {
          setError('Recorded clip exceeded the 25 MB limit. Try a slightly shorter wish.');
          setPhase('standby');
          return;
        }

        const file = new File([blob], `vhs-wish-${Date.now()}.${ext}`, {
          type: containerMime,
        });

        stopMediaStream(streamRef.current);
        streamRef.current = null;
        if (liveVideoRef.current) {
          liveVideoRef.current.srcObject = null;
        }

        releasePreviewUrl();
        const url = URL.createObjectURL(file);
        previewUrlRef.current = url;
        setRecordedFile(file);
        setRecordedDurationMs(durationMs);
        setPreviewUrl(url);
        setPhase('review');
        setStatusMessage('Video recorded and ready to label');
      };

      recorderRef.current = recorder;
      recordStartMsRef.current = Date.now();
      setElapsedMs(0);
      setPhase('recording');
      setStatusMessage('Recording wedding wish');
      recorder.start(250);

      tickIntervalRef.current = window.setInterval(() => {
        const nextElapsed = Math.min(Date.now() - recordStartMsRef.current, MAX_RECORD_MS);
        setElapsedMs(nextElapsed);
      }, 100);

      autoStopTimerRef.current = window.setTimeout(() => {
        setElapsedMs(MAX_RECORD_MS);
        setStatusMessage('Maximum 15-second recording reached');
        stopRecording();
      }, MAX_RECORD_MS);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not start video recorder on this device.'
      );
      setPhase('fallback');
    }
  }, [clearRecordTimers, facingMode, phase, releasePreviewUrl, stopRecording]);

  function handleRecordToggle() {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }

  function handleFlipCamera() {
    if (phase !== 'standby' || !canFlip) return;
    const nextMode: FacingMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    void startCamera(nextMode);
  }

  function handleUploadVideoChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setError(null);

    if (file.size > MAX_VIDEO_UPLOAD_BYTES) {
      setError('Video exceeds the 25 MB limit. Please pick a shorter clip (up to 15 seconds).');
      return;
    }

    const lowerName = file.name.toLowerCase();
    const inferredType =
      file.type || (lowerName.endsWith('.mov') ? 'video/quicktime' : 'video/mp4');
    const baseType = inferredType.split(';')[0]?.trim().toLowerCase();
    const isAllowedVideoMime = (ALLOWED_VIDEO_MIME_TYPES as readonly string[]).includes(baseType);
    if (!isAllowedVideoMime) {
      if (baseType === 'video/quicktime' || lowerName.endsWith('.mov')) {
        setError(
          'MOV (QuickTime) videos are not supported yet. Please choose an MP4 or WebM clip, or record directly in the camcorder.'
        );
      } else {
        setError('Please choose an MP4 or WebM video clip.');
      }
      return;
    }

    stopRecorderAndStream(true);
    releasePreviewUrl();
    const url = URL.createObjectURL(file);
    previewUrlRef.current = url;
    setRecordedFile(file);
    setPosterBlob(null);
    setRecordedDurationMs(0);
    setPreviewUrl(url);
    setPhase('review');
    setStatusMessage('Video clip loaded for preview');
  }

  function handlePreviewLoadedMetadata() {
    const video = previewVideoRef.current;
    if (!video) return;

    if (Number.isFinite(video.duration) && video.duration > 0) {
      const durationMs = Math.round(video.duration * 1000);
      if (durationMs > MAX_VIDEO_DURATION_MS) {
        setError('Please choose a video clip that is 30 seconds or shorter.');
        setRecordedFile(null);
        releasePreviewUrl();
        setPhase('fallback');
        return;
      }
      if (recordedDurationMs === 0) {
        setRecordedDurationMs(durationMs);
      }
    }
  }

  function handlePreviewLoadedData() {
    const video = previewVideoRef.current;
    if (!video || posterBlob) return;
    void capturePosterFromVideo(video, false).then((blob) => {
      if (blob) setPosterBlob(blob);
    });
  }

  function handleRerecord() {
    if (isUploading) return;
    if (previewVideoRef.current) {
      previewVideoRef.current.pause();
    }
    releasePreviewUrl();
    setRecordedFile(null);
    setRecordedDurationMs(0);
    setPosterBlob(null);
    setElapsedMs(0);
    setError(null);
    setStatusMessage('');
    void startCamera(facingMode);
  }

  async function handleSlideOntoRack(e: FormEvent) {
    e.preventDefault();
    if (!recordedFile || isUploading) return;

    if (previewVideoRef.current) {
      previewVideoRef.current.pause();
    }

    setPhase('uploading');
    setError(null);
    setStatusMessage('Sliding cassette onto rack…');

    try {
      const created = await uploadPhotoDirect({
        slug,
        file: recordedFile,
        guestName: guestName.trim() || 'Wedding Guest',
        caption: cassetteTitle.trim(),
        mediaKind: 'video',
        durationMs: recordedDurationMs > 0 ? recordedDurationMs : undefined,
        posterBlob,
      });
      onUploaded(created);
      setRecordedFile(null);
      setPosterBlob(null);
      releasePreviewUrl();
      dialogRef.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
      setPhase('review');
      setStatusMessage('');
    }
  }

  function handleDialogClose() {
    if (previewVideoRef.current) {
      previewVideoRef.current.pause();
    }
    stopRecorderAndStream(true);
    releasePreviewUrl();
    onClose();
  }

  const isCamcorderStage =
    phase === 'initializing' || phase === 'standby' || phase === 'recording';
  const progressRatio = Math.min(1, elapsedMs / MAX_RECORD_MS);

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
        if (isRecording) {
          e.preventDefault();
          stopRecording();
        }
      }}
      {...({ closedby: isUploading || isRecording ? 'none' : 'any' } as Record<string, string>)}
      className="polaroid-dialog m-0 h-[100dvh] w-screen max-w-none rounded-none sm:m-auto sm:h-auto sm:w-full sm:max-w-[36rem] sm:rounded-[28px]"
    >
      <div className="studio-cardstock flex h-full flex-col overflow-y-auto rounded-none border-0 p-3 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl sm:block sm:h-auto sm:overflow-hidden sm:rounded-[28px] sm:border sm:border-[#e9e2d8] sm:p-6">
        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {statusMessage}
        </p>

        <input
          ref={fileInputRef}
          type="file"
          accept="video/*"
          onChange={handleUploadVideoChange}
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
        />

        {/* Header */}
        <div className="mb-2 flex shrink-0 items-center justify-between gap-2 sm:mb-3.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#e9e2d8] bg-white/85 px-2.5 py-1 text-xs font-semibold text-[#1f1c1a]">
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  isRecording
                    ? 'vhs-rec-pulse bg-[#c84b31]'
                    : phase === 'initializing'
                      ? 'bg-[#c48b3b]'
                      : 'bg-[#6c7c6b]'
                }`}
              />
              {isRecording ? 'REC' : phase === 'review' || phase === 'uploading' ? 'TAPE' : 'STBY'}
            </span>
            {isCamcorderStage && (
              <span className="font-mono text-xs font-semibold text-[#665e57] tabular-nums">
                {formatTimecode(elapsedMs)} / 00:15
              </span>
            )}
          </div>

          <h2
            id={titleId}
            className="font-serif-display text-base font-semibold text-[#1f1c1a] sm:text-lg"
          >
            WedSnap Cassette
          </h2>

          <button
            type="button"
            disabled={isUploading || isRecording}
            onClick={() => dialogRef.current?.close()}
            aria-label="Close cassette video recorder"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#e9e2d8] bg-white/85 text-[#1f1c1a] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-40"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Camcorder Viewfinder Stage */}
        {isCamcorderStage && (
          <div className="flex min-h-0 flex-1 flex-col sm:block">
            <div className="relative my-1.5 min-h-0 w-full flex-1 overflow-hidden rounded-2xl border-4 border-white bg-[#1f1c1a] shadow-xl ring-1 ring-[#e9e2d8]/80 sm:my-0 sm:aspect-[4/3] sm:flex-none">
              <video
                ref={liveVideoRef}
                autoPlay
                playsInline
                muted
                className={`h-full w-full object-cover ${
                  facingMode === 'user' ? 'scale-x-[-1]' : ''
                }`}
              />

              {/* Subtle corner framing reticles */}
              <div aria-hidden="true" className="pointer-events-none absolute inset-3">
                <span className="absolute top-0 left-0 h-4 w-4 border-t-2 border-l-2 border-white/60" />
                <span className="absolute top-0 right-0 h-4 w-4 border-t-2 border-r-2 border-white/60" />
                <span className="absolute bottom-2 left-0 h-4 w-4 border-b-2 border-l-2 border-white/60" />
                <span className="absolute right-0 bottom-2 h-4 w-4 border-r-2 border-b-2 border-white/60" />
              </div>

              {/* Camcorder HUD overlays */}
              <div className="pointer-events-none absolute top-4 right-5 left-5 flex items-center justify-between font-mono text-[11px] font-semibold tracking-wider text-white/90 drop-shadow">
                <span>SP · HI-FI</span>
                <span className="inline-flex items-center gap-1">
                  <Mic className="h-3 w-3" aria-hidden="true" />
                  {hasAudio ? 'MIC ON' : 'NO MIC'}
                </span>
              </div>

              {phase === 'initializing' && (
                <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#1f1c1a]/80 text-sm text-[#faf8f5]">
                  Warming up retro camcorder…
                </div>
              )}

              {/* 15s GPU-only scaleX progress bar */}
              <div className="absolute right-0 bottom-0 left-0 h-1.5 bg-white/20">
                <div
                  style={{
                    transform: `scaleX(${progressRatio})`,
                    transformOrigin: 'left center',
                  }}
                  className="h-full w-full bg-[#c84b31]"
                />
              </div>
            </div>

            {error && (
              <p className="mt-2 shrink-0 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700 sm:mt-3">
                {error}
              </p>
            )}

            {/* Symmetrical Controls Cluster */}
            <div className="mt-2.5 flex shrink-0 items-center justify-center gap-6 sm:mt-5 sm:gap-10">
              <div className="flex flex-col items-center gap-1">
                <button
                  type="button"
                  disabled={isRecording}
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Upload video clip from device"
                  className="inline-flex h-12 w-12 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#1f1c1a] shadow-xs transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-40"
                >
                  <Upload className="h-5 w-5" aria-hidden="true" />
                </button>
                <span className="text-[11px] font-medium text-[#665e57]">Upload Clip</span>
              </div>

              <div className="flex flex-col items-center gap-1">
                <button
                  type="button"
                  disabled={phase === 'initializing'}
                  onClick={handleRecordToggle}
                  aria-label={isRecording ? 'Stop recording' : 'Start recording wedding wish'}
                  className="inline-flex h-[72px] w-[72px] items-center justify-center rounded-full border-[3px] border-[#b86b52] bg-white p-1.5 shadow-lg transition hover:scale-[1.03] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-50"
                >
                  <span
                    className={`flex items-center justify-center bg-[#c84b31] transition-transform duration-150 ${
                      isRecording
                        ? 'h-6 w-6 rounded-sm'
                        : 'h-full w-full rounded-full'
                    }`}
                  />
                </button>
                <span className="text-[11px] font-medium text-[#1f1c1a]">
                  {isRecording ? 'Tap to stop' : 'Max 15s'}
                </span>
              </div>

              <div className="flex flex-col items-center gap-1">
                <button
                  type="button"
                  disabled={!canFlip || isRecording || phase !== 'standby'}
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

        {/* Fallback (Camera/MediaRecorder unavailable or denied) */}
        {phase === 'fallback' && (
          <div className="rounded-2xl border border-[#e9e2d8] bg-white px-6 py-8 text-center shadow-xs">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f5efe6] text-[#b86b52]">
              <Video className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className="font-serif-display mt-4 text-xl font-semibold text-[#1f1c1a]">
              {fallbackReason === 'denied'
                ? 'Camera or microphone access is paused'
                : 'Record or choose a video wish'}
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#665e57]">
              {fallbackReason === 'denied'
                ? 'Allow camera & mic permissions in your browser settings to record live, or choose a short clip from your device below.'
                : 'Live camcorder recording isn’t supported in this browser — use your device camera or library to add a wish to the Cassette Rack!'}
            </p>
            {error && (
              <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
                {error}
              </p>
            )}
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-[#9e533b]"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Choose or Record Video
              </button>
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#dfd5c8] bg-white px-5 py-2.5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5]"
              >
                Retry Camcorder
              </button>
            </div>
          </div>
        )}

        {/* Preview & Live VHS Cassette Labeling Step */}
        {(phase === 'review' || phase === 'uploading') && previewUrl && (
          <form onSubmit={handleSlideOntoRack} className="space-y-4">
            <div className="relative overflow-hidden rounded-2xl border-[3px] border-[#3d3632] bg-black shadow-lg">
              <video
                ref={previewVideoRef}
                src={previewUrl}
                controls
                playsInline
                onLoadedMetadata={handlePreviewLoadedMetadata}
                onLoadedData={handlePreviewLoadedData}
                className="aspect-[4/3] w-full bg-black object-contain"
              />
              {recordedDurationMs > 0 && (
                <span className="pointer-events-none absolute top-2.5 right-2.5 rounded bg-[#1f1c1a]/80 px-2 py-0.5 font-mono text-xs font-semibold text-[#faf8f5] tabular-nums">
                  {formatShortDuration(recordedDurationMs)}
                </span>
              )}
            </div>

            {/* Live Mini Retro Cassette Label Preview */}
            <div className="rounded-xl border border-[#d9cbb8] bg-[#e8dfd3] p-3">
              <p className="mb-2 text-[10px] font-semibold tracking-[0.15em] text-[#665e57] uppercase">
                Live Cassette Label Preview
              </p>
              <div className="mx-auto max-w-[270px]">
                <RetroCassetteTape
                  title={cassetteTitle.trim() || `Wedding Wish for ${coupleNames}`}
                  guestName={guestName.trim() || 'Wedding Guest'}
                  durationLabel={
                    recordedDurationMs > 0 ? formatShortDuration(recordedDurationMs) : '0:15'
                  }
                  accentIndex={0}
                  compact
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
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
                  placeholder="e.g. Uncle Marco"
                  disabled={isUploading}
                  className="min-h-[44px] w-full rounded-xl border border-[#dfd5c8] bg-white px-3.5 py-2 text-sm text-[#1f1c1a] placeholder:text-[#9b9086] focus:border-[#b86b52] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor={labelTitleId}
                  className="mb-1 block text-xs font-semibold text-[#1f1c1a]"
                >
                  Cassette label title
                </label>
                <input
                  id={labelTitleId}
                  type="text"
                  maxLength={60}
                  value={cassetteTitle}
                  onChange={(e) => setCassetteTitle(e.target.value)}
                  placeholder={`To ${coupleNames} forever!`}
                  disabled={isUploading}
                  className="min-h-[44px] w-full rounded-xl border border-[#dfd5c8] bg-white px-3.5 py-2 text-sm text-[#1f1c1a] placeholder:text-[#9b9086] focus:border-[#b86b52] focus:outline-none"
                />
              </div>
            </div>

            {error && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700">
                {error}
              </p>
            )}

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <button
                type="submit"
                disabled={isUploading}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#b86b52] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60 sm:flex-1"
              >
                <Film className="h-4 w-4" aria-hidden="true" />
                {isUploading ? 'Sliding cassette onto rack…' : 'Slide onto Cassette Rack'}
              </button>
              <div className="grid grid-cols-2 gap-2.5 sm:flex sm:items-center">
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={handleRerecord}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#dfd5c8] bg-white px-5 py-2.5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-40"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Re-record
                </button>
                {phase === 'review' && previewUrl && (
                  <a
                    href={previewUrl}
                    download={recordedFile?.name || 'wedsnap-video-wish.webm'}
                    aria-label="Save video wish to device"
                    className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#dfd5c8] bg-white px-5 py-2.5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Save
                  </a>
                )}
              </div>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
