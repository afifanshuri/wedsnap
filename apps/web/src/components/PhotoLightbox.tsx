'use client';

import { useEffect, useId, useRef } from 'react';
import { ChevronLeft, ChevronRight, Download, Heart, X } from 'lucide-react';
import type { WeddingPhoto } from '@wedsnap/shared';
import { useDialogLightDismissFallback } from '@/lib/dialog';

interface PhotoLightboxProps {
  photo: WeddingPhoto | null;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  hasPrev: boolean;
  hasNext: boolean;
  onLike: (photoId: string) => void;
}

export function PhotoLightbox({
  photo,
  onClose,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
  onLike,
}: PhotoLightboxProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const isOpen = photo !== null;

  useDialogLightDismissFallback(dialogRef, isOpen);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' && hasPrev) onPrev();
      if (e.key === 'ArrowRight' && hasNext) onNext();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, hasPrev, hasNext, onPrev, onNext]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="lightbox-dialog w-full rounded-3xl"
    >
      {photo && (
        <div className="overflow-hidden rounded-3xl bg-[#161311] text-white shadow-2xl">
          <div className="relative flex max-h-[75dvh] items-center justify-center bg-black">
            <img
              src={photo.url}
              alt={photo.caption || `Wedding photo shared by ${photo.guestName}`}
              fetchPriority="low"
              className="max-h-[75dvh] w-auto object-contain"
            />

            <button
              type="button"
              autoFocus
              onClick={() => dialogRef.current?.close()}
              aria-label="Close photo viewer"
              className="absolute top-4 right-4 rounded-full bg-black/55 p-2.5 text-white transition hover:bg-black/80"
            >
              <X className="h-5 w-5" />
            </button>

            {hasPrev && (
              <button
                type="button"
                onClick={onPrev}
                aria-label="Previous photo"
                className="absolute left-3 rounded-full bg-black/55 p-2.5 text-white transition hover:bg-black/80"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}

            {hasNext && (
              <button
                type="button"
                onClick={onNext}
                aria-label="Next photo"
                className="absolute right-3 rounded-full bg-black/55 p-2.5 text-white transition hover:bg-black/80"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
            <div>
              <h1 id={titleId} className="text-sm font-semibold text-white">
                {photo.guestName}
              </h1>
              {photo.caption && (
                <p className="mt-0.5 text-sm text-stone-300">{photo.caption}</p>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onLike(photo.id)}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-medium text-white transition hover:bg-white/20"
              >
                <Heart className="h-4 w-4 text-[#e88a6d]" aria-hidden="true" />
                {photo.likes}
              </button>
              <a
                href={photo.url}
                download
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-[#b86b52] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#9e533b]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Save
              </a>
            </div>
          </div>
        </div>
      )}
    </dialog>
  );
}
