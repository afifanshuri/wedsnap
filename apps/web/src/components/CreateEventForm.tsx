'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Sparkles, ArrowRight } from 'lucide-react';
import type { WeddingEvent } from '@wedsnap/shared';
import { createEvent } from '@/lib/api';

interface CreateEventFormProps {
  onCreated?: (event: WeddingEvent) => void;
  embedded?: boolean;
}

export function CreateEventForm({ onCreated, embedded = false }: CreateEventFormProps) {
  const router = useRouter();
  const [coupleNames, setCoupleNames] = useState('');
  const [title, setTitle] = useState('');
  const [eventDate, setEventDate] = useState('2027-06-12');
  const [location, setLocation] = useState('');
  const [welcomeMessage, setWelcomeMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const created = await createEvent({
        coupleNames,
        title: title.trim() || `${coupleNames.trim()} Wedding`,
        eventDate,
        location,
        welcomeMessage:
          welcomeMessage.trim() ||
          'Capture and share your favorite candid moments from our celebration!',
      });
      if (onCreated) {
        onCreated(created);
      } else {
        router.push(`/e/${created.slug}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create wedding gallery');
      setSubmitting(false);
    }
  }

  return (
    <form
      id="create-gallery"
      onSubmit={onSubmit}
      className={
        embedded
          ? 'space-y-4'
          : 'rounded-3xl border border-[#e9e2d8] bg-white p-6 shadow-sm sm:p-8'
      }
    >
      {!embedded && (
        <div className="mb-6 flex items-center gap-2 text-xs font-medium tracking-widest text-[#b86b52] uppercase">
          <Sparkles className="h-4 w-4" aria-hidden="true" />
          Create your live wedding gallery
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="coupleNames" className="mb-1.5 block text-sm font-medium text-[#1f1c1a]">
            Couple names *
          </label>
          <input
            id="coupleNames"
            type="text"
            required
            placeholder="e.g. Sofia & Daniel"
            value={coupleNames}
            onChange={(e) => setCoupleNames(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white focus:ring-2 focus:ring-[#b86b52]/20"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="eventTitle" className="mb-1.5 block text-sm font-medium text-[#1f1c1a]">
            Gallery title
          </label>
          <input
            id="eventTitle"
            type="text"
            placeholder="Sofia & Daniel's Wedding"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white focus:ring-2 focus:ring-[#b86b52]/20"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="eventDate" className="mb-1.5 block text-sm font-medium text-[#1f1c1a]">
            Wedding date *
          </label>
          <input
            id="eventDate"
            type="date"
            required
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white focus:ring-2 focus:ring-[#b86b52]/20"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="location" className="mb-1.5 block text-sm font-medium text-[#1f1c1a]">
            Venue / City
          </label>
          <input
            id="location"
            type="text"
            placeholder="Villa Balbianello, Lake Como"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white focus:ring-2 focus:ring-[#b86b52]/20"
          />
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="welcomeMessage" className="mb-1.5 block text-sm font-medium text-[#1f1c1a]">
            Guest welcome note
          </label>
          <textarea
            id="welcomeMessage"
            rows={2}
            placeholder="Scan, snap, and share your favorite moments from tonight!"
            value={welcomeMessage}
            onChange={(e) => setWelcomeMessage(e.target.value)}
            className="min-h-[44px] w-full rounded-xl border border-[#e3dacd] bg-[#faf8f5] px-4 py-2.5 text-sm text-[#1f1c1a] outline-none transition focus:border-[#b86b52] focus:bg-white focus:ring-2 focus:ring-[#b86b52]/20"
          />
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700">
          {error}
        </p>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="mt-6 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 py-3 text-sm font-medium text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-60"
      >
        {submitting ? 'Creating gallery…' : 'Launch Wedding Gallery'}
        <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </button>
    </form>
  );
}
