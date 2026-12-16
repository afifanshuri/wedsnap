'use client';

import { ErrorFallback } from '@/components/ErrorFallback';

export default function RootErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorFallback
      variant="error"
      onRetry={reset}
      primaryHref="/"
      primaryLabel="Back to Home"
    />
  );
}
