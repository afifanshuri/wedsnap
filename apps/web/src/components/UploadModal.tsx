'use client';

import { useEffect, useId, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, CheckCircle2, ImagePlus, Upload, X } from 'lucide-react';
import type { WeddingPhoto } from '@wedsnap/shared';
import { uploadPhotoDirect } from '@/lib/api';
import { useDialogLightDismissFallback } from '@/lib/dialog';

interface UploadModalProps {
  open: boolean;
  onClose: () => void;
  slug: string;
  onUploaded: (photo: WeddingPhoto) => void;
}

export function UploadModal({ open, onClose, slug, onUploaded }: UploadModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();

  const [files, setFiles] = useState<File[]>([]);
  const [guestName, setGuestName] = useState('');
  const [caption, setCaption] = useState('');
  const [uploading, setUploading] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [error, setError] = useState<string | null>(null);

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

  function onFileChange(e: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    if (selected.length > 0) {
      setFiles(selected.slice(0, 10));
      setError(null);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (files.length === 0) {
      setError('Please pick at least one photo to share.');
      return;
    }

    setUploading(true);
    setError(null);

    try {
      const name = guestName.trim() || 'Wedding Guest';
      for (let i = 0; i < files.length; i++) {
        setProgressText(`Uploading ${i + 1} of ${files.length}…`);
        const photo = await uploadPhotoDirect({
          slug,
          file: files[i],
          guestName: name,
          caption: caption.trim(),
        });
        onUploaded(photo);
      }

      setFiles([]);
      setCaption('');
      setProgressText('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      dialogRef.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="w-full max-w-lg rounded-3xl"
    >
      <div className="rounded-3xl bg-white p-6 shadow-2xl sm:p-8">
        <div className="mb-5 flex items-start justify-between">
          <div>
            <h1 id={titleId} className="font-serif-display text-2xl font-semibold text-[#1f1c1a]">
              Share Wedding Moments
            </h1>
            <p className="mt-1 text-sm text-[#665e57]">
              Photos upload directly to high-speed storage and appear live for everyone.
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close upload dialog"
            className="rounded-full p-2 text-[#665e57] transition hover:bg-[#faf8f5] hover:text-[#1f1c1a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <input
              ref={fileInputRef}
              id="photo-files"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif,image/heic"
              multiple
              onChange={onFileChange}
              className="sr-only"
            />
            <label
              htmlFor="photo-files"
              className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#dfd5c8] bg-[#faf8f5] px-6 py-8 text-center transition hover:border-[#b86b52] hover:bg-[#f6f1ea]"
            >
              {files.length > 0 ? (
                <>
                  <CheckCircle2 className="mb-2 h-8 w-8 text-[#6c7c6b]" aria-hidden="true" />
                  <span className="text-sm font-medium text-[#1f1c1a]">
                    {files.length} {files.length === 1 ? 'photo' : 'photos'} selected
                  </span>
                  <span className="mt-1 text-xs text-[#665e57]">
                    Click to change selection (up to 10 at once)
                  </span>
                </>
              ) : (
                <>
                  <ImagePlus className="mb-2 h-8 w-8 text-[#b86b52]" aria-hidden="true" />
                  <span className="text-sm font-medium text-[#1f1c1a]">
                    Tap to choose photos or take a snap
                  </span>
                  <span className="mt-1 text-xs text-[#665e57]">
                    JPG, PNG, WebP, AVIF, HEIC · up to 15 MB each
                  </span>
                </>
              )}
            </label>
          </div>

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
              className="w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white"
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
              className="w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white"
            />
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded-full px-5 py-2.5 text-sm font-medium text-[#665e57] transition hover:bg-[#faf8f5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading || files.length === 0}
              className="inline-flex items-center gap-2 rounded-full bg-[#b86b52] px-6 py-2.5 text-sm font-medium text-white transition hover:bg-[#9e533b] disabled:opacity-60"
            >
              {uploading ? (
                <>
                  <Upload className="h-4 w-4 animate-bounce" aria-hidden="true" />
                  {progressText || 'Uploading…'}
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
    </dialog>
  );
}
