'use client';

import { ErrorFallback } from '@/components/ErrorFallback';

export default function DashboardErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorFallback
      variant="error"
      title="Couldn’t Load Your Dashboard"
      description="We ran into a brief issue loading your wedding galleries. Please try again in a moment."
      onRetry={reset}
      primaryHref="/"
      primaryLabel="Back to Home"
    />
  );
}
