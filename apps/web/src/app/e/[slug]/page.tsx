import Link from 'next/link';
import type { PaginatedPhotosResponse, WeddingEvent } from '@wedsnap/shared';
import { getEvent, getPhotos } from '@/lib/api';
import { GalleryView } from '@/components/GalleryView';

export const dynamic = 'force-dynamic';

export default async function WeddingEventPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  let event: WeddingEvent | null = null;
  let initialPhotos: PaginatedPhotosResponse = {
    items: [],
    nextCursor: null,
    totalCount: 0,
  };

  try {
    event = await getEvent(slug);
    if (event) {
      initialPhotos = await getPhotos(slug, undefined, 24);
    }
  } catch {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-6 text-center">
        <h1 className="font-serif-display text-3xl font-semibold text-[#1f1c1a]">
          Unable to reach WedSnap API
        </h1>
        <p className="mt-3 text-sm text-[#665e57]">
          Make sure the backend server is running with <code className="rounded bg-[#efe8de] px-1.5 py-0.5">npm run dev</code>.
        </p>
        <Link
          href="/"
          className="mt-6 rounded-full bg-[#b86b52] px-6 py-2.5 text-sm font-medium text-white"
        >
          Back to Home
        </Link>
      </main>
    );
  }

  if (!event) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg flex-col items-center justify-center px-6 text-center">
        <h1 className="font-serif-display text-3xl font-semibold text-[#1f1c1a]">
          Wedding Gallery Not Found
        </h1>
        <p className="mt-3 text-sm text-[#665e57]">
          We couldn&apos;t find a celebration at <code className="rounded bg-[#efe8de] px-1.5 py-0.5">/e/{slug}</code>.
        </p>
        <Link
          href="/"
          className="mt-6 rounded-full bg-[#b86b52] px-6 py-2.5 text-sm font-medium text-white"
        >
          Create a Gallery
        </Link>
      </main>
    );
  }

  return <GalleryView event={event} initialPhotos={initialPhotos} />;
}
