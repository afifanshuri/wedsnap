import { cache } from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { PaginatedPhotosResponse, WeddingEvent } from '@wedsnap/shared';
import { getEvent, getPhotos } from '@/lib/api';
import { ErrorFallback } from '@/components/ErrorFallback';
import { GalleryView } from '@/components/GalleryView';

export const dynamic = 'force-dynamic';

const getCachedEvent = cache((slug: string) => getEvent(slug));

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;

  let event: WeddingEvent | null = null;
  try {
    event = await getCachedEvent(slug);
  } catch {
    return {
      title: 'WedSnap — Wedding Gallery',
    };
  }

  if (!event) {
    notFound();
  }

  return {
    title: `${event.title} — WedSnap`,
    description: event.welcomeMessage || 'View and share candid wedding moments on WedSnap.',
  };
}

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
    event = await getCachedEvent(slug);
    if (event) {
      initialPhotos = await getPhotos(slug, undefined, 24);
    }
  } catch {
    return (
      <ErrorFallback
        variant="error"
        eyebrow="Connection Issue"
        title="Unable to connect right now"
        description="Reception Wi-Fi or the gallery server may be momentarily busy. Please refresh or return home."
        primaryHref="/"
        primaryLabel="Back to Home"
      />
    );
  }

  if (!event) {
    notFound();
  }

  return <GalleryView event={event} initialPhotos={initialPhotos} />;
}
