'use client';

import { useEffect, useId, useRef } from 'react';
import { Sparkles, X } from 'lucide-react';
import type { WeddingEvent } from '@wedsnap/shared';
import { useDialogLightDismissFallback } from '@/lib/dialog';
import { CreateEventForm } from './CreateEventForm';

interface CreateGalleryModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (event: WeddingEvent) => void;
}

export function CreateGalleryModal({ open, onClose, onCreated }: CreateGalleryModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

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

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="w-[calc(100%-2rem)] max-w-lg rounded-3xl"
    >
      <div className="rounded-3xl border border-[#e9e2d8] bg-white p-6 shadow-2xl sm:p-8">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-widest text-[#9e533b] uppercase">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              New Celebration
            </p>
            <h2
              id={titleId}
              className="font-serif-display mt-1 text-2xl font-semibold text-[#1f1c1a]"
            >
              Create Wedding Gallery
            </h2>
          </div>

          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close create wedding gallery dialog"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[#665e57] transition hover:bg-[#faf8f5] hover:text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <CreateEventForm
          embedded
          onCreated={(created) => {
            dialogRef.current?.close();
            onCreated(created);
          }}
        />
      </div>
    </dialog>
  );
}
