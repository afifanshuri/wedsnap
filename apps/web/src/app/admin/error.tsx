'use client';

import { ErrorFallback } from '@/components/ErrorFallback';

export default function AdminErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <ErrorFallback
      variant="error"
      title="Admin View Interrupted"
      description="We hit an unexpected issue loading the admin console. Please try again or return to your dashboard."
      onRetry={reset}
      primaryHref="/dashboard"
      primaryLabel="Couple Dashboard"
      secondaryHref="/"
      secondaryLabel="Back to Home"
    />
  );
}
