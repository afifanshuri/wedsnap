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
  Disc3,
  Download,
  Mic,
  RotateCcw,
  Square,
  Upload,
  X,
} from 'lucide-react';
import {
  ALLOWED_AUDIO_MIME_TYPES,
  MAX_AUDIO_DURATION_MS,
  MAX_AUDIO_SIZE_BYTES,
  type WeddingPhoto,
} from '@wedsnap/shared';
import { uploadPhotoDirect } from '@/lib/api';
import { useDialogLightDismissFallback } from '@/lib/dialog';
import { LogoLoader } from './LogoLoader';
import { formatTapeDuration } from './VhsTapeRackView';
import { VinylDisc } from './VinylDisc';

interface VoiceRecorderModalProps {
  open: boolean;
  onClose: () => void;
  slug: string;
  coupleNames: string;
  onUploaded: (photo: WeddingPhoto) => void;
}

type FallbackReason = 'denied' | 'unavailable';
type RecorderPhase =
  | 'initializing'
  | 'standby'
  | 'recording'
  | 'review'
  | 'uploading'
  | 'fallback';

const MAX_RECORD_MS = MAX_AUDIO_DURATION_MS; // 60_000ms
const WAVEFORM_BAR_COUNT = 30;
const IDLE_BARS = Array.from({ length: WAVEFORM_BAR_COUNT }, (_, i) =>
  14 + ((i * 7) % 12)
);

const AUDIO_CODEC_CANDIDATES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
] as const;

function pickSupportedAudioMimeType(): {
  recorderMimeType: string;
  containerMime: string;
  ext: string;
} {
  if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
    for (const candidate of AUDIO_CODEC_CANDIDATES) {
      if (MediaRecorder.isTypeSupported(candidate)) {
        if (candidate.startsWith('audio/mp4')) {
          return { recorderMimeType: candidate, containerMime: 'audio/mp4', ext: 'm4a' };
        }
        if (candidate.startsWith('audio/ogg')) {
          return { recorderMimeType: candidate, containerMime: 'audio/ogg', ext: 'ogg' };
        }
        return { recorderMimeType: candidate, containerMime: 'audio/webm', ext: 'webm' };
      }
    }
  }
  return { recorderMimeType: '', containerMime: 'audio/webm', ext: 'webm' };
}

function stopMediaStream(stream: MediaStream | null): void {
  if (!stream) return;
  stream.getTracks().forEach((track) => track.stop());
}

function classifyAudioError(err: unknown): FallbackReason {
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

function inferAudioMimeFromName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.endsWith('.mp3')) return 'audio/mpeg';
  if (lower.endsWith('.m4a')) return 'audio/mp4';
  if (lower.endsWith('.wav')) return 'audio/wav';
  if (lower.endsWith('.ogg')) return 'audio/ogg';
  if (lower.endsWith('.webm')) return 'audio/webm';
  return 'audio/mpeg';
}

function inferDownloadExt(file: File | null): string {
  if (!file) return 'webm';
  const parts = file.name.split('.');
  if (parts.length > 1) {
    const ext = parts[parts.length - 1]?.toLowerCase();
    if (ext) return ext;
  }
  if (file.type.includes('mp4') || file.type.includes('m4a')) return 'm4a';
  if (file.type.includes('ogg')) return 'ogg';
  if (file.type.includes('wav')) return 'wav';
  if (file.type.includes('mpeg')) return 'mp3';
  return 'webm';
}

export function VoiceRecorderModal({
  open,
  onClose,
  slug,
  coupleNames,
  onUploaded,
}: VoiceRecorderModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const previewAudioRef = useRef<HTMLAudioElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRequestIdRef = useRef(0);
  const recordStartMsRef = useRef(0);
  const tickIntervalRef = useRef<number | null>(null);
  const autoStopTimerRef = useRef<number | null>(null);
  const previewUrlRef = useRef<string | null>(null);
  const discardRecordingRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const titleId = useId();
  const guestNameId = useId();
  const wishTitleId = useId();

  const [phase, setPhase] = useState<RecorderPhase>('initializing');
  const [fallbackReason, setFallbackReason] = useState<FallbackReason>('unavailable');
  const [waveformBars, setWaveformBars] = useState<number[]>(IDLE_BARS);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [recordedFile, setRecordedFile] = useState<File | null>(null);
  const [recordedDurationMs, setRecordedDurationMs] = useState(0);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [guestName, setGuestName] = useState('');
  const [wishTitle, setWishTitle] = useState('');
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
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const closeAudioContext = useCallback(() => {
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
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
      closeAudioContext();
      streamRequestIdRef.current += 1;

      if (recorderRef.current) {
        discardRecordingRef.current = discard;
        if (recorderRef.current.state !== 'inactive') {
          try {
            recorderRef.current.stop();
          } catch {
            // Ignore stop errors
          }
        }
        recorderRef.current = null;
      }

      stopMediaStream(streamRef.current);
      streamRef.current = null;
      setWaveformBars(IDLE_BARS);
    },
    [clearRecordTimers, closeAudioContext]
  );

  const startMic = useCallback(async () => {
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

    const reqId = ++streamRequestIdRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
        },
        video: false,
      });

      if (reqId !== streamRequestIdRef.current) {
        stopMediaStream(stream);
        return;
      }

      streamRef.current = stream;
      setPhase('standby');
      setStatusMessage('Microphone ready');
    } catch (err) {
      if (reqId !== streamRequestIdRef.current) return;
      setFallbackReason(classifyAudioError(err));
      setPhase('fallback');
    }
  }, [stopRecorderAndStream]);

  // Open/close native <dialog>
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      setGuestName('');
      setWishTitle('');
      setRecordedFile(null);
      setRecordedDurationMs(0);
      releasePreviewUrl();
      dialog.showModal();
      void startMic();
    } else if (!open && dialog.open) {
      stopRecorderAndStream(true);
      releasePreviewUrl();
      dialog.close();
    }
  }, [open, releasePreviewUrl, startMic, stopRecorderAndStream]);

  useEffect(() => {
    return () => {
      stopRecorderAndStream(true);
      releasePreviewUrl();
    };
  }, [releasePreviewUrl, stopRecorderAndStream]);

  const startWaveformLoop = useCallback((stream: MediaStream) => {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);

      audioCtxRef.current = ctx;
      analyserRef.current = analyser;

      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (!analyserRef.current) return;
        analyserRef.current.getByteFrequencyData(dataArray);
        const nextBars = Array.from({ length: WAVEFORM_BAR_COUNT }, (_, idx) => {
          const binIndex = Math.min(
            dataArray.length - 1,
            Math.floor((idx / WAVEFORM_BAR_COUNT) * dataArray.length)
          );
          const val = dataArray[binIndex] ?? 0;
          return Math.max(14, Math.min(100, Math.round((val / 255) * 100)));
        });
        setWaveformBars(nextBars);
        rafRef.current = window.requestAnimationFrame(tick);
      };

      rafRef.current = window.requestAnimationFrame(tick);
    } catch {
      // Fallback to static bars if Web Audio API is unavailable
    }
  }, []);

  const stopRecording = useCallback(() => {
    clearRecordTimers();
    closeAudioContext();
    setWaveformBars(IDLE_BARS);

    const recorder = recorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // Ignore stop errors
      }
    }
  }, [clearRecordTimers, closeAudioContext]);

  const startRecording = useCallback(() => {
    const stream = streamRef.current;
    if (!stream || phase !== 'standby') return;

    setError(null);
    chunksRef.current = [];
    discardRecordingRef.current = false;

    const { recorderMimeType, containerMime, ext } = pickSupportedAudioMimeType();

    try {
      const recorder = recorderMimeType
        ? new MediaRecorder(stream, { mimeType: recorderMimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        clearRecordTimers();
        closeAudioContext();
        setWaveformBars(IDLE_BARS);
        recorderRef.current = null;

        if (discardRecordingRef.current) {
          chunksRef.current = [];
          return;
        }

        const rawDuration = Date.now() - recordStartMsRef.current;
        const durationMs = Math.max(1000, Math.min(rawDuration, MAX_RECORD_MS));
        const blob = new Blob(chunksRef.current, { type: containerMime });
        chunksRef.current = [];

        if (blob.size === 0) {
          setError('No audio was captured. Please try again.');
          setPhase('standby');
          return;
        }

        if (blob.size > MAX_AUDIO_SIZE_BYTES) {
          setError('Recording exceeds the 15 MB limit. Please record a shorter wish.');
          setPhase('standby');
          return;
        }

        const file = new File([blob], `wedsnap-voice-${Date.now()}.${ext}`, {
          type: containerMime,
        });

        stopMediaStream(streamRef.current);
        streamRef.current = null;

        releasePreviewUrl();
        const url = URL.createObjectURL(file);
        previewUrlRef.current = url;
        setRecordedFile(file);
        setRecordedDurationMs(durationMs);
        setPreviewUrl(url);
        setPhase('review');
        setStatusMessage('Voice wish recorded and ready to label');
      };

      recorderRef.current = recorder;
      recordStartMsRef.current = Date.now();
      setElapsedMs(0);
      setPhase('recording');
      setStatusMessage('Recording voice wish');
      recorder.start(250);
      startWaveformLoop(stream);

      tickIntervalRef.current = window.setInterval(() => {
        const nextElapsed = Math.min(Date.now() - recordStartMsRef.current, MAX_RECORD_MS);
        setElapsedMs(nextElapsed);
      }, 100);

      autoStopTimerRef.current = window.setTimeout(() => {
        setElapsedMs(MAX_RECORD_MS);
        setStatusMessage('Maximum 60-second recording reached');
        stopRecording();
      }, MAX_RECORD_MS);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not start audio recorder on this device.'
      );
      setPhase('fallback');
    }
  }, [
    clearRecordTimers,
    closeAudioContext,
    phase,
    releasePreviewUrl,
    startWaveformLoop,
    stopRecording,
  ]);

  function handleRecordToggle() {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  }

  function handleUploadAudioChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setError(null);

    if (file.size > MAX_AUDIO_SIZE_BYTES) {
      setError('Audio file exceeds the 15 MB limit. Please choose a shorter clip.');
      return;
    }

    const baseType = (file.type || inferAudioMimeFromName(file.name))
      .split(';')[0]
      ?.trim()
      .toLowerCase();

    const isAllowed = (ALLOWED_AUDIO_MIME_TYPES as readonly string[]).includes(baseType);
    if (!isAllowed) {
      setError('Please choose an MP3, M4A, WAV, WebM, or OGG audio file.');
      return;
    }

    stopRecorderAndStream(true);
    releasePreviewUrl();
    const url = URL.createObjectURL(file);
    previewUrlRef.current = url;
    setRecordedFile(file);
    setRecordedDurationMs(0);
    setPreviewUrl(url);
    setPhase('review');
    setStatusMessage('Audio clip loaded for preview');
  }

  function handlePreviewLoadedMetadata() {
    const audio = previewAudioRef.current;
    if (!audio) return;
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      const durationMs = Math.round(audio.duration * 1000);
      if (durationMs > MAX_AUDIO_DURATION_MS) {
        setError('Please choose an audio clip that is 60 seconds or shorter.');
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

  function handleRerecord() {
    if (isUploading) return;
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    releasePreviewUrl();
    setRecordedFile(null);
    setRecordedDurationMs(0);
    setElapsedMs(0);
    setError(null);
    setStatusMessage('');
    void startMic();
  }

  async function handlePressAndPost(e: FormEvent) {
    e.preventDefault();
    if (!recordedFile || isUploading) return;

    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }

    setPhase('uploading');
    setError(null);
    setStatusMessage('Pressing vinyl and posting…');

    const finalDurationMs =
      recordedDurationMs > 0
        ? Math.min(recordedDurationMs, MAX_AUDIO_DURATION_MS)
        : 15_000;

    try {
      const created = await uploadPhotoDirect({
        slug,
        file: recordedFile,
        guestName: guestName.trim() || 'Wedding Guest',
        caption: wishTitle.trim(),
        mediaKind: 'audio',
        durationMs: finalDurationMs,
      });
      onUploaded(created);
      setRecordedFile(null);
      releasePreviewUrl();
      dialogRef.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
      setPhase('review');
      setStatusMessage('');
    }
  }

  function handleDialogClose() {
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    stopRecorderAndStream(true);
    releasePreviewUrl();
    onClose();
  }

  const isStudioStage =
    phase === 'initializing' || phase === 'standby' || phase === 'recording';
  const downloadExt = inferDownloadExt(recordedFile);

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
      className="w-[calc(100%-1.5rem)] max-w-lg rounded-3xl"
    >
      <div className="rounded-3xl border border-[#dfd5c8] bg-[#faf8f5] p-5 shadow-2xl sm:p-6">
        <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
          {statusMessage}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".mp3,.m4a,.wav,.webm,.ogg,audio/*"
          onChange={handleUploadAudioChange}
          className="sr-only"
          aria-label="Upload audio file"
        />

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-semibold tracking-[0.18em] text-[#9c563f] uppercase">
              Voice Booth
            </p>
            <h2
              id={titleId}
              className="font-serif-display text-xl font-semibold text-[#1f1c1a] sm:text-2xl"
            >
              Record Voice Wish
            </h2>
          </div>

          <button
            type="button"
            disabled={isUploading}
            onClick={() => dialogRef.current?.close()}
            aria-label="Close voice recorder"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#1f1c1a] transition hover:bg-[#f3ede4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 sm:text-sm"
          >
            {error}
          </div>
        )}

        {/* Standby / Recording Stage */}
        {isStudioStage && (
          <div className="mt-5 space-y-5">
            <div className="rounded-2xl border border-[#e3dacd] bg-[#1f1c1a] p-5 text-[#faf8f5] shadow-inner">
              {/* Timer + REC Status */}
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-semibold tracking-wider uppercase">
                  <span
                    aria-hidden="true"
                    className={`h-2.5 w-2.5 rounded-full ${
                      isRecording ? 'vhs-rec-pulse bg-[#c84b31]' : 'bg-[#665e57]'
                    }`}
                  />
                  {isRecording ? 'REC' : phase === 'initializing' ? 'CONNECTING' : 'READY'}
                </span>

                <span className="font-mono text-xs font-semibold tabular-nums text-[#e9e2d8]">
                  {formatTimecode(elapsedMs)} / 01:00
                </span>
              </div>

              {/* Live Waveform Visualizer */}
              <div
                aria-hidden="true"
                className="my-6 flex h-24 items-center justify-center gap-1"
              >
                {waveformBars.map((pct, idx) => (
                  <span
                    key={idx}
                    style={{ height: `${pct}%` }}
                    className="w-1.5 rounded-full bg-[#b86b52] transition-[height] duration-75"
                  />
                ))}
              </div>

              <p className="text-center text-xs text-[#d6cabe]">
                {isRecording
                  ? 'Speak your toast for ' + coupleNames + '…'
                  : 'Tap the mic below to record up to 60 seconds.'}
              </p>
            </div>

            {/* Record / Stop + Upload Fallback */}
            <div className="flex flex-col items-center gap-3">
              <button
                type="button"
                disabled={phase === 'initializing'}
                onClick={handleRecordToggle}
                aria-label={isRecording ? 'Stop recording' : 'Start recording'}
                className={`inline-flex min-h-[56px] min-w-[56px] items-center justify-center rounded-full text-white shadow-lg transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-50 ${
                  isRecording
                    ? 'bg-[#c84b31] hover:bg-[#a93b24]'
                    : 'bg-[#b86b52] hover:bg-[#9e533b]'
                }`}
              >
                {isRecording ? (
                  <Square className="h-5 w-5 fill-current" aria-hidden="true" />
                ) : (
                  <Mic className="h-6 w-6" aria-hidden="true" />
                )}
              </button>

              {phase === 'standby' && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-4 text-xs font-medium text-[#665e57] transition hover:text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  Upload audio file
                </button>
              )}
            </div>
          </div>
        )}

        {/* Fallback Stage (Mic denied or unavailable) */}
        {phase === 'fallback' && (
          <div className="mt-5 rounded-2xl border border-[#dfd5c8] bg-white p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#efe8de] text-[#b86b52]">
              <Upload className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="font-serif-display mt-3 text-lg font-semibold text-[#1f1c1a]">
              {fallbackReason === 'denied'
                ? 'Microphone access was blocked'
                : 'Microphone unavailable'}
            </h3>
            <p className="mt-1.5 text-sm text-[#665e57]">
              Upload an existing voice memo (.mp3, .m4a, .wav, .webm, or .ogg, up to 60s) to
              press onto a vinyl disc.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-5 text-sm font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Upload audio file
              </button>
              <button
                type="button"
                onClick={() => void startMic()}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white px-4 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
              >
                Retry Mic
              </button>
            </div>
          </div>
        )}

        {/* Review & Label Stage */}
        {(phase === 'review' || phase === 'uploading') && previewUrl && (
          <form onSubmit={handlePressAndPost} className="mt-5 space-y-4">
            {/* Live-Updating Mini Vinyl Disc Preview */}
            <div className="flex flex-col items-center rounded-2xl border border-[#e3dacd] bg-[#f3ede4] p-4">
              <div className="w-36 sm:w-40">
                <VinylDisc
                  guestName={guestName}
                  caption={wishTitle}
                  durationLabel={formatTapeDuration(recordedDurationMs)}
                  accentIndex={1}
                  compact
                />
              </div>
              <div className="mt-4 w-full">
                <audio
                  ref={previewAudioRef}
                  src={previewUrl}
                  controls
                  preload="metadata"
                  onLoadedMetadata={handlePreviewLoadedMetadata}
                  className="w-full"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor={guestNameId}
                  className="mb-1 block text-xs font-medium text-[#1f1c1a]"
                >
                  Your name
                </label>
                <input
                  id={guestNameId}
                  type="text"
                  maxLength={60}
                  placeholder="Auntie Mei"
                  value={guestName}
                  disabled={isUploading}
                  onChange={(e) => setGuestName(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-[#dfd5c8] bg-white px-3.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52]"
                />
              </div>

              <div>
                <label
                  htmlFor={wishTitleId}
                  className="mb-1 block text-xs font-medium text-[#1f1c1a]"
                >
                  Wish title
                </label>
                <input
                  id={wishTitleId}
                  type="text"
                  maxLength={100}
                  placeholder="A toast from Table 4"
                  value={wishTitle}
                  disabled={isUploading}
                  onChange={(e) => setWishTitle(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-[#dfd5c8] bg-white px-3.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-2">
                <a
                  href={previewUrl}
                  download={`wedsnap-voice-wish.${downloadExt}`}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-4 text-xs font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Save
                </a>

                <button
                  type="button"
                  disabled={isUploading}
                  onClick={handleRerecord}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-[#dfd5c8] bg-white px-4 text-xs font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Re-record
                </button>
              </div>

              <button
                type="submit"
                disabled={isUploading}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-5 text-sm font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
              >
                {isUploading ? (
                  <LogoLoader size={16} label="Pressing vinyl" />
                ) : (
                  <Disc3 className="h-4 w-4" aria-hidden="true" />
                )}
                {isUploading ? 'Pressing…' : 'Press Vinyl & Post'}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
