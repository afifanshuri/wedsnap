'use client';

import { ErrorFallback } from '@/components/ErrorFallback';

export default function GalleryErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorFallback
      variant="error"
      title="Gallery Taking a Breather"
      description="Reception Wi-Fi can be spotty! Please tap Try Again in a moment—your photos and videos are safe."
      onRetry={reset}
      primaryHref="/"
      primaryLabel="Back to Home"
    />
  );
}
