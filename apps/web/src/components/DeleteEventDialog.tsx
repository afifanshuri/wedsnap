'use client';

import { useEffect, useId, useRef } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import type { AdminEventItem } from '@wedsnap/shared';
import { useDialogLightDismissFallback } from '@/lib/dialog';

interface DeleteEventDialogProps {
  event: AdminEventItem | null;
  deleting: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function DeleteEventDialog({
  event,
  deleting,
  onCancel,
  onConfirm,
}: DeleteEventDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const open = event !== null;

  useDialogLightDismissFallback(dialogRef, open && !deleting);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const mediaCount = event
    ? event.polaroidCount + event.photoboothCount + event.videoCount
    : 0;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={() => {
        if (!deleting) onCancel();
      }}
      {...({ closedby: deleting ? 'none' : 'any' } as Record<string, string>)}
      className="w-[calc(100%-2rem)] max-w-md rounded-3xl"
    >
      <div className="rounded-3xl border border-[#e9e2d8] bg-white p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-red-50 text-red-700">
            <Trash2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <h2 id={titleId} className="font-serif-display text-2xl font-semibold text-[#1f1c1a]">
            Delete wedding gallery?
          </h2>
        </div>

        {event && (
          <p className="mt-4 text-sm leading-relaxed text-[#665e57]">
            Permanently delete{' '}
            <span className="font-semibold text-[#1f1c1a]">{event.coupleNames}</span> (
            <span className="font-mono text-xs text-[#1f1c1a]">/e/{event.slug}</span>) and all{' '}
            <span className="font-semibold text-[#1f1c1a] tabular-nums">{mediaCount}</span>{' '}
            uploaded {mediaCount === 1 ? 'memory' : 'memories'}? This cannot be undone.
          </p>
        )}

        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            autoFocus
            disabled={deleting}
            onClick={() => dialogRef.current?.close()}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white px-5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={onConfirm}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-red-700 px-5 text-sm font-semibold text-white transition hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
          >
            {deleting && (
              <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
            )}
            {deleting ? 'Deleting…' : 'Delete Permanently'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
