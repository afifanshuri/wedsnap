'use client';

import { useEffect, useId, useRef } from 'react';
import { Trash2, X } from 'lucide-react';
import type { MediaKind, WeddingPhoto } from '@wedsnap/shared';
import { useDialogLightDismissFallback } from '@/lib/dialog';
import { formatTapeDuration } from './VhsTapeRackView';
import { VinylDisc } from './VinylDisc';

const KIND_LABELS: Record<MediaKind, string> = {
  polaroid: 'Polaroid',
  photobooth: 'Photobooth Strip',
  video: 'Cassette Wish',
  audio: 'Vinyl Voice Wish',
};

function formatPreviewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

interface MediaPreviewDialogProps {
  photo: WeddingPhoto | null;
  onClose: () => void;
  onRequestDelete: (photo: WeddingPhoto) => void;
}

export function MediaPreviewDialog({
  photo,
  onClose,
  onRequestDelete,
}: MediaPreviewDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const open = photo !== null;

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

  const kind: MediaKind = photo?.mediaKind ?? 'polaroid';
  const guest = photo?.guestName || 'Wedding Guest';
  const formattedDate = photo ? formatPreviewDate(photo.createdAt) : '';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="w-[calc(100%-1.5rem)] max-w-lg rounded-3xl"
    >
      {photo && (
        <div className="rounded-3xl border border-[#e9e2d8] bg-white p-4 shadow-2xl sm:p-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2
                id={titleId}
                className="font-serif-display truncate text-xl font-semibold text-[#1f1c1a] sm:text-2xl"
              >
                {guest}
              </h2>
              <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#665e57]">
                <span className="rounded-full bg-[#efe8de] px-2.5 py-0.5 font-medium text-[#1f1c1a]">
                  {KIND_LABELS[kind]}
                </span>
                {formattedDate && <span>{formattedDate}</span>}
              </div>
            </div>

            <button
              type="button"
              autoFocus
              onClick={() => dialogRef.current?.close()}
              aria-label="Close preview"
              className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-4 overflow-hidden rounded-2xl border border-[#e9e2d8] bg-[#faf8f5]">
            {kind === 'video' ? (
              <video
                src={photo.url}
                poster={photo.posterUrl}
                controls
                playsInline
                preload="metadata"
                className="max-h-[60vh] w-full bg-[#1f1c1a] object-contain"
              />
            ) : kind === 'audio' ? (
              <div className="flex flex-col items-center gap-4 p-5 sm:p-6">
                <div className="w-40 sm:w-44">
                  <VinylDisc
                    guestName={guest}
                    caption={photo.caption}
                    durationLabel={formatTapeDuration(photo.durationMs)}
                    compact
                  />
                </div>
                <audio
                  src={photo.url}
                  controls
                  preload="metadata"
                  className="w-full"
                />
              </div>
            ) : (
              <img
                src={photo.url}
                alt={photo.caption || `${KIND_LABELS[kind]} by ${guest}`}
                className={`max-h-[60vh] w-full object-contain ${
                  kind === 'photobooth' ? 'bg-[#faf8f5] p-2' : 'bg-[#f3ede4]'
                }`}
              />
            )}
          </div>

          {photo.caption && (
            <p className="mt-3 text-sm leading-relaxed text-[#665e57]">{photo.caption}</p>
          )}

          <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#f3ede4] pt-4">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white px-5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
            >
              Close
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onRequestDelete(photo);
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-red-700 px-5 text-sm font-semibold text-white transition hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Delete
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
