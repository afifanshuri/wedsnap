'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { WeddingPhoto } from '@wedsnap/shared';
import { uploadPhotoDirect } from '@/lib/api';
import { useDialogLightDismissFallback } from '@/lib/dialog';

const MAX_BATCH_FILES = 10;
const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/heic',
  'image/heif',
]);
const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp|avif|heic|heif)$/i;

type QueueStatus = 'pending' | 'uploading' | 'saved' | 'failed';

export interface UploadQueueItem {
  id: string;
  file: File;
  previewUrl: string;
  status: QueueStatus;
  error?: string;
  retryable: boolean;
}

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  slug: string;
  onUploaded: (photo: WeddingPhoto) => void;
}

function normalizeMime(rawType: string): string {
  return rawType.split(';')[0]?.trim().toLowerCase() ?? '';
}

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function validateFile(file: File): string | null {
  const mime = normalizeMime(file.type);
  const validMime = mime ? ALLOWED_MIME_TYPES.has(mime) : ALLOWED_EXTENSIONS.test(file.name);
  if (!validMime) {
    return 'Unsupported format. Use JPG, PNG, WebP, AVIF, HEIC, or HEIF.';
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `Exceeds 15 MB limit (${formatMb(file.size)}).`;
  }
  return null;
}

const STATUS_BADGE: Record<
  QueueStatus,
  { label: string; className: string }
> = {
  pending: {
    label: 'Ready',
    className: 'bg-[#f3ede4] text-[#665e57]',
  },
  uploading: {
    label: 'Uploading…',
    className: 'bg-[#b86b52]/15 text-[#9e533b]',
  },
  saved: {
    label: 'Saved',
    className: 'bg-[#6c7c6b]/15 text-[#4e5d4d]',
  },
  failed: {
    label: 'Failed',
    className: 'bg-red-50 text-red-700',
  },
};

export function UploadModal({ open, onClose, slug, onUploaded }: UploadModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlsRef = useRef<Set<string>>(new Set());
  const titleId = useId();

  const [queue, setQueue] = useState<UploadQueueItem[]>([]);
  const [brokenPreviews, setBrokenPreviews] = useState<Record<string, boolean>>({});
  const [guestName, setGuestName] = useState('');
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [batchNotice, setBatchNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  useDialogLightDismissFallback(dialogRef, open);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const urls = previewUrlsRef.current;
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  function revokeItemUrl(url: string) {
    URL.revokeObjectURL(url);
    previewUrlsRef.current.delete(url);
  }

  function clearQueue() {
    setQueue((prev) => {
      for (const item of prev) {
        revokeItemUrl(item.previewUrl);
      }
      return [];
    });
    setBrokenPreviews({});
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    if (selected.length === 0) return;

    const remainingSlots = Math.max(0, MAX_BATCH_FILES - queue.length);
    const accepted = selected.slice(0, remainingSlots);

    if (selected.length > remainingSlots) {
      setBatchNotice(
        `Maximum ${MAX_BATCH_FILES} photos per batch. Added ${accepted.length} ${
          accepted.length === 1 ? 'photo' : 'photos'
        }.`
      );
    } else {
      setBatchNotice(null);
    }

    if (accepted.length > 0) {
      const nextItems: UploadQueueItem[] = accepted.map((file, idx) => {
        const previewUrl = URL.createObjectURL(file);
        previewUrlsRef.current.add(previewUrl);
        const validationError = validateFile(file);
        return {
          id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          previewUrl,
          status: validationError ? 'failed' : 'pending',
          error: validationError ?? undefined,
          retryable: !validationError,
        };
      });
      setQueue((prev) => [...prev, ...nextItems]);
      setFormError(null);
    }

    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function removeItem(id: string) {
    if (uploading) return;
    setQueue((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) revokeItemUrl(target.previewUrl);
      return prev.filter((item) => item.id !== id);
    });
    setBatchNotice(null);
  }

  async function uploadSingleItem(item: UploadQueueItem, name: string, note: string): Promise<boolean> {
    if (item.status === 'saved' || !item.retryable) {
      return item.status === 'saved';
    }

    setQueue((prev) =>
      prev.map((entry) =>
        entry.id === item.id ? { ...entry, status: 'uploading', error: undefined } : entry
      )
    );

    try {
      const photo = await uploadPhotoDirect({
        slug,
        file: item.file,
        guestName: name,
        caption: note,
      });
      onUploaded(photo);
      setQueue((prev) =>
        prev.map((entry) =>
          entry.id === item.id ? { ...entry, status: 'saved', error: undefined } : entry
        )
      );
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed. Please try again.';
      setQueue((prev) =>
        prev.map((entry) =>
          entry.id === item.id ? { ...entry, status: 'failed', error: message } : entry
        )
      );
      return false;
    }
  }

  async function handleRetryItem(item: UploadQueueItem) {
    if (uploading || !item.retryable || item.status === 'saved') return;
    setUploading(true);
    setFormError(null);
    try {
      const name = guestName.trim() || 'Wedding Guest';
      await uploadSingleItem(item, name, caption.trim());
    } finally {
      setUploading(false);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const targets = queue.filter(
      (item) => item.status === 'pending' || (item.status === 'failed' && item.retryable)
    );

    if (queue.length === 0) {
      setFormError('Please pick at least one photo to share.');
      return;
    }
    if (targets.length === 0) {
      setFormError('Remove invalid files or add a valid photo to upload.');
      return;
    }

    setUploading(true);
    setFormError(null);

    const name = guestName.trim() || 'Wedding Guest';
    const note = caption.trim();
    let allSucceeded = true;

    try {
      for (const item of targets) {
        const ok = await uploadSingleItem(item, name, note);
        if (!ok) allSucceeded = false;
      }

      const hasBlockingFailures = queue.some(
        (item) => item.status === 'failed' && !item.retryable
      );
      if (allSucceeded && !hasBlockingFailures) {
        clearQueue();
        setCaption('');
        setBatchNotice(null);
        dialogRef.current?.close();
      }
    } finally {
      setUploading(false);
    }
  }

  const pendingCount = queue.filter((item) => item.status === 'pending').length;
  const retryableFailedCount = queue.filter(
    (item) => item.status === 'failed' && item.retryable
  ).length;
  const savedCount = queue.filter((item) => item.status === 'saved').length;
  const canSubmit = !uploading && (pendingCount > 0 || retryableFailedCount > 0);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="m-auto max-h-[calc(100dvh-1.5rem)] w-[calc(100vw-1.5rem)] max-w-lg overflow-hidden rounded-3xl p-0 shadow-2xl"
    >
      <form
        onSubmit={onSubmit}
        className="flex max-h-[calc(100dvh-1.5rem)] flex-col bg-white"
      >
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-[#efe8de] px-5 py-4 sm:px-8 sm:py-6">
          <div>
            <h1 id={titleId} className="font-serif-display text-xl font-semibold text-[#1f1c1a] sm:text-2xl">
              Share Wedding Moments
            </h1>
            <p className="mt-1 text-xs text-[#665e57] sm:text-sm">
              Up to {MAX_BATCH_FILES} photos per batch · JPG, PNG, WebP, AVIF, HEIC/HEIF · max 15 MB each.
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close upload dialog"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full text-[#665e57] transition hover:bg-[#faf8f5] hover:text-[#1f1c1a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-8 sm:py-5">
          <div>
            <input
              ref={fileInputRef}
              id="photo-files"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif"
              multiple
              disabled={uploading || queue.length >= MAX_BATCH_FILES}
              onChange={onFileChange}
              className="sr-only"
            />
            <label
              htmlFor="photo-files"
              className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-6 text-center transition ${
                uploading || queue.length >= MAX_BATCH_FILES
                  ? 'cursor-not-allowed border-[#e9e2d8] bg-[#faf8f5]/70 opacity-60'
                  : 'cursor-pointer border-[#dfd5c8] bg-[#faf8f5] hover:border-[#b86b52] hover:bg-[#f6f1ea]'
              }`}
            >
              <ImagePlus className="mb-2 h-7 w-7 text-[#b86b52]" aria-hidden="true" />
              <span className="text-sm font-medium text-[#1f1c1a]">
                {queue.length >= MAX_BATCH_FILES
                  ? `Batch limit reached (${MAX_BATCH_FILES} photos)`
                  : queue.length > 0
                    ? `Add more photos (${queue.length}/${MAX_BATCH_FILES})`
                    : 'Tap to choose photos or take a snap'}
              </span>
              <span className="mt-1 text-xs text-[#665e57]">
                JPG, PNG, WebP, AVIF, HEIC/HEIF · up to 15 MB each
              </span>
            </label>
          </div>

          {batchNotice && (
            <p
              role="status"
              className="rounded-xl border border-[#e6dacb] bg-[#faf5ee] px-3.5 py-2.5 text-xs font-medium text-[#9e533b]"
            >
              {batchNotice}
            </p>
          )}

          {queue.length > 0 && (
            <ul aria-label="Selected photos" className="space-y-2.5">
              {queue.map((item) => {
                const badge = STATUS_BADGE[item.status];
                return (
                  <li
                    key={item.id}
                    className="flex items-start gap-3 rounded-2xl border border-[#e9e2d8] bg-[#faf8f5] p-3"
                  >
                    {brokenPreviews[item.id] ? (
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#efe8de] text-[#9e533b]">
                        <ImagePlus className="h-5 w-5" aria-hidden="true" />
                      </div>
                    ) : (
                      <img
                        src={item.previewUrl}
                        alt=""
                        width={48}
                        height={48}
                        onError={() =>
                          setBrokenPreviews((prev) => ({ ...prev, [item.id]: true }))
                        }
                        className="h-12 w-12 shrink-0 rounded-xl bg-[#efe8de] object-cover"
                      />
                    )}

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-xs font-medium text-[#1f1c1a] sm:text-sm">
                          {item.file.name}
                        </p>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                        >
                          {item.status === 'uploading' && (
                            <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                          )}
                          {item.status === 'saved' && (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          )}
                          {item.status === 'failed' && (
                            <AlertCircle className="h-3 w-3" aria-hidden="true" />
                          )}
                          {badge.label}
                        </span>
                      </div>

                      <p className="mt-0.5 text-[11px] text-[#665e57]">
                        {formatMb(item.file.size)}
                      </p>

                      {item.error && (
                        <p className="mt-1 text-xs text-red-700">{item.error}</p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {item.status === 'failed' && item.retryable && (
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => handleRetryItem(item)}
                          aria-label={`Retry ${item.file.name}`}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-[#e3dacd] bg-white px-2.5 text-xs font-semibold text-[#1f1c1a] transition hover:border-[#b86b52] disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Retry
                        </button>
                      )}
                      {item.status !== 'saved' && (
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => removeItem(item.id)}
                          aria-label={`Remove ${item.file.name}`}
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#665e57] transition hover:bg-white hover:text-red-700 disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          <div>
            <label htmlFor="guestName" className="mb-1.5 block text-sm font-medium text-[#1f1c1a]">
              Your name
            </label>
            <input
              id="guestName"
              type="text"
              autoFocus
              maxLength={80}
              placeholder="e.g. Aunt Clara"
              value={guestName}
              onChange={(e) => setGuestName(e.target.value)}
              className="w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-base text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white sm:text-sm"
            />
          </div>

          <div>
            <label htmlFor="caption" className="mb-1.5 block text-sm font-medium text-[#1f1c1a]">
              Caption or wish for the couple
            </label>
            <input
              id="caption"
              type="text"
              maxLength={280}
              placeholder="Cheers to forever!"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              className="w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-base text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white sm:text-sm"
            />
          </div>

          {formError && (
            <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700">
              {formError}
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[#efe8de] bg-white px-5 py-3.5 sm:px-8 sm:py-4">
          <p className="text-xs text-[#665e57]">
            {queue.length > 0 && savedCount > 0
              ? `${savedCount} of ${queue.length} saved`
              : `${pendingCount} ready`}
          </p>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full px-4 py-2 text-sm font-medium text-[#665e57] transition hover:bg-[#faf8f5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-5 py-2 text-sm font-medium text-white transition hover:bg-[#9e533b] disabled:opacity-60"
            >
              {uploading ? (
                <>
                  <Upload className="h-4 w-4 animate-bounce" aria-hidden="true" />
                  Uploading…
                </>
              ) : pendingCount === 0 && retryableFailedCount > 0 ? (
                <>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Retry Failed ({retryableFailedCount})
                </>
              ) : (
                <>
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  Post to Gallery
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </dialog>
  );
}
