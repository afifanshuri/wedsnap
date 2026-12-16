'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { Loader2, Pencil, X } from 'lucide-react';
import type { HostEventSummary, WeddingEvent } from '@wedsnap/shared';
import { updateEvent } from '@/lib/api';
import { useDialogLightDismissFallback } from '@/lib/dialog';

interface EditWeddingDetailsModalProps {
  open: boolean;
  event: Pick<
    HostEventSummary,
    'slug' | 'coupleNames' | 'eventDate' | 'location' | 'welcomeMessage'
  >;
  onClose: () => void;
  onSaved: (updated: WeddingEvent) => void;
}

export function EditWeddingDetailsModal({
  open,
  event,
  onClose,
  onSaved,
}: EditWeddingDetailsModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const coupleNamesId = useId();
  const eventDateId = useId();
  const locationId = useId();
  const welcomeMessageId = useId();

  const [coupleNames, setCoupleNames] = useState(event.coupleNames);
  const [eventDate, setEventDate] = useState(event.eventDate);
  const [location, setLocation] = useState(event.location ?? '');
  const [welcomeMessage, setWelcomeMessage] = useState(event.welcomeMessage ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useDialogLightDismissFallback(dialogRef, open && !saving);

  useEffect(() => {
    if (open) {
      setCoupleNames(event.coupleNames);
      setEventDate(event.eventDate);
      setLocation(event.location ?? '');
      setWelcomeMessage(event.welcomeMessage ?? '');
      setError(null);
    }
  }, [open, event.coupleNames, event.eventDate, event.location, event.welcomeMessage]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;

    const trimmedNames = coupleNames.trim();
    const trimmedDate = eventDate.trim();
    const trimmedLocation = location.trim();
    const trimmedWelcome = welcomeMessage.trim();

    if (trimmedNames.length < 2) {
      setError('Couple names must be at least 2 characters.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmedDate)) {
      setError('Please select a valid wedding date.');
      return;
    }

    const unchanged =
      trimmedNames === event.coupleNames &&
      trimmedDate === event.eventDate &&
      trimmedLocation === (event.location ?? '') &&
      trimmedWelcome === (event.welcomeMessage ?? '');

    if (unchanged) {
      dialogRef.current?.close();
      return;
    }

    setSaving(true);
    setError(null);

    try {
      const updated = await updateEvent(event.slug, {
        coupleNames: trimmedNames,
        eventDate: trimmedDate,
        location: trimmedLocation,
        welcomeMessage: trimmedWelcome,
      });
      onSaved(updated);
      dialogRef.current?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save wedding details.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        if (saving) e.preventDefault();
      }}
      onClose={() => {
        if (!saving) onClose();
      }}
      {...({ closedby: saving ? 'none' : 'any' } as Record<string, string>)}
      className="w-[calc(100%-2rem)] max-w-lg rounded-3xl"
    >
      <div className="rounded-3xl border border-[#e9e2d8] bg-white p-6 shadow-2xl sm:p-8">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-widest text-[#9e533b] uppercase">
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Gallery Info
            </p>
            <h2
              id={titleId}
              className="font-serif-display mt-1 text-2xl font-semibold text-[#1f1c1a]"
            >
              Edit Wedding Details
            </h2>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => dialogRef.current?.close()}
            aria-label="Close edit wedding details dialog"
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-[#665e57] transition hover:bg-[#faf8f5] hover:text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-50"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label
              htmlFor={coupleNamesId}
              className="mb-1.5 block text-sm font-medium text-[#1f1c1a]"
            >
              Couple Names *
            </label>
            <input
              id={coupleNamesId}
              type="text"
              required
              minLength={2}
              maxLength={120}
              autoFocus
              disabled={saving}
              placeholder="Maya & Liam"
              value={coupleNames}
              onChange={(e) => setCoupleNames(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#b86b52] disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor={eventDateId}
              className="mb-1.5 block text-sm font-medium text-[#1f1c1a]"
            >
              Wedding Date *
            </label>
            <input
              id={eventDateId}
              type="date"
              required
              disabled={saving}
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#b86b52] disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor={locationId}
              className="mb-1.5 block text-sm font-medium text-[#1f1c1a]"
            >
              Venue / Location
            </label>
            <input
              id={locationId}
              type="text"
              maxLength={160}
              disabled={saving}
              placeholder="Villa Balbianello, Lake Como"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#b86b52] disabled:opacity-60"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <label
                htmlFor={welcomeMessageId}
                className="block text-sm font-medium text-[#1f1c1a]"
              >
                Welcome Message
              </label>
              <span className="text-xs text-[#665e57] tabular-nums">
                {welcomeMessage.length} / 500
              </span>
            </div>
            <textarea
              id={welcomeMessageId}
              rows={3}
              maxLength={500}
              disabled={saving}
              placeholder="Add a welcome message for your guests…"
              value={welcomeMessage}
              onChange={(e) => setWelcomeMessage(e.target.value)}
              className="w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#b86b52] disabled:opacity-60"
            />
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
            >
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={saving}
              onClick={() => dialogRef.current?.close()}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white px-5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 text-sm font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
            >
              {saving && (
                <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden="true" />
              )}
              {saving ? 'Saving…' : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
