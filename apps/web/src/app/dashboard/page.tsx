'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus, Sparkles } from 'lucide-react';
import type { HostUser } from '@wedsnap/shared';
import { CreateGalleryModal } from '@/components/CreateGalleryModal';
import { DashboardTopBar } from '@/components/DashboardTopBar';
import { LoadingPage } from '@/components/LoadingPage';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { getHostEvents } from '@/lib/api';

function DashboardOverviewContent({ host }: { host: HostUser }) {
  const router = useRouter();
  const [hasNoGalleries, setHasNoGalleries] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [emptyCreateOpen, setEmptyCreateOpen] = useState(false);

  const loadDashboard = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const list = await getHostEvents();
      if (list.length >= 1) {
        router.replace(`/dashboard/${list[0].slug}`);
        return;
      }
      setHasNoGalleries(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load your wedding gallery.');
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (loading || (!error && !hasNoGalleries)) {
    return <LoadingPage label="Loading your wedding gallery…" />;
  }

  return (
    <div className="min-h-screen bg-[#faf8f5]">
      <DashboardTopBar host={host} />

      <main className="mx-auto flex max-w-2xl flex-col justify-center px-4 py-12 sm:px-6 sm:py-16">
        {error ? (
          <div
            role="alert"
            className="rounded-3xl border border-red-200 bg-white p-8 text-center shadow-xs"
          >
            <p className="text-base font-semibold text-[#1f1c1a]">
              Couldn&apos;t load your gallery
            </p>
            <p className="mt-1 text-sm text-red-700">{error}</p>
            <button
              type="button"
              onClick={() => void loadDashboard()}
              className="mt-5 inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1f1c1a] px-6 text-sm font-medium text-[#faf8f5] transition hover:bg-[#332e2b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
            >
              Try Again
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setEmptyCreateOpen(true)}
            className="w-full cursor-pointer rounded-3xl border-2 border-dashed border-[#dfd5c8] bg-white px-6 py-14 text-center transition hover:border-[#b86b52] hover:bg-[#fffdf9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
          >
            <Sparkles className="mx-auto h-10 w-10 text-[#b86b52]" aria-hidden="true" />
            <h1 className="font-serif-display mt-4 text-2xl font-semibold text-[#1f1c1a] sm:text-3xl">
              Click to start your wedding gallery
            </h1>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#665e57]">
              Set up your live Polaroid album, Photobooth wall, and VHS cassette guestbook in under
              two minutes.
            </p>
            <span className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 text-sm font-semibold text-white shadow-xs">
              <Plus className="h-4 w-4" aria-hidden="true" />
              Start Wedding Gallery
            </span>
          </button>
        )}
      </main>

      <CreateGalleryModal
        open={emptyCreateOpen}
        onClose={() => setEmptyCreateOpen(false)}
        onCreated={(created) => router.replace(`/dashboard/${created.slug}`)}
      />
    </div>
  );
}

export default function DashboardOverviewPage() {
  return (
    <ProtectedRoute loadingLabel="Loading your wedding gallery…">
      {(user) => <DashboardOverviewContent host={user} />}
    </ProtectedRoute>
  );
}
